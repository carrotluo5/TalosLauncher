using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public sealed class BuiltInToolPreset
    {
        public string Id { get; init; } = "";
        public string Name { get; init; } = "";
        public string Url { get; init; } = "";
        public string IconFileName { get; init; } = "";
    }

    public static class ToolCatalogService
    {
        private static readonly IReadOnlyList<BuiltInToolPreset> ArknightsPresets = new[]
        {
            new BuiltInToolPreset { Id = "arkntools", Name = "Arkntools", Url = "https://arkntools.app", IconFileName = "Arknights_Toolbox.ico" },
            new BuiltInToolPreset { Id = "prts", Name = "PRTS Wiki", Url = "https://prts.wiki", IconFileName = "PRTS_WIKI.ico" },
            new BuiltInToolPreset { Id = "ark-yituliu", Name = "一图流", Url = "https://ark.yituliu.cn", IconFileName = "Arknights_Yituliu.ico" },
            new BuiltInToolPreset { Id = "ark-penguin-stats", Name = "企鹅物流", Url = "https://penguin-stats.cn/", IconFileName = "PenguinStats.png" },
            new BuiltInToolPreset { Id = "ark-lubiao", Name = "路标档案馆", Url = "https://www.lubiao.wiki/", IconFileName = "LubiaoWiki.ico" }
        };

        private static readonly IReadOnlyList<BuiltInToolPreset> EndfieldGlobalPresets = new[]
        {
            new BuiltInToolPreset { Id = "endfieldtools", Name = "Endfield Tools", Url = "https://endfieldtools.dev/", IconFileName = "endfieldtools.ico" }
        };

        private static readonly IReadOnlyList<BuiltInToolPreset> EndfieldDomesticPresets = new[]
        {
            new BuiltInToolPreset { Id = "ef-yituliu", Name = "终末地一图流", Url = "https://ef.yituliu.cn/", IconFileName = "End_Yituliu.ico" },
            new BuiltInToolPreset { Id = "warfarin", Name = "Warfarin Wiki", Url = "https://warfarin.wiki", IconFileName = "warfarin.ico" }
        };

        public static string ResolveCanonicalIconName(string iconName) =>
            GameChannelCatalog.Get(iconName)?.IconName ?? (iconName ?? "").Trim();

        public static GameFamily ResolveFamily(string iconName)
        {
            var canonical = ResolveCanonicalIconName(iconName);
            var ch = GameChannelCatalog.Get(canonical);
            if (ch != null) return ch.Family;
            return canonical.Contains("Endfield", StringComparison.OrdinalIgnoreCase)
                ? GameFamily.Endfield
                : GameFamily.Arknights;
        }

        public static IReadOnlyList<BuiltInToolPreset> GetBuiltInPresets(string iconName, GameFamily family)
        {
            var canonical = ResolveCanonicalIconName(iconName);
            if (family == GameFamily.Arknights)
                return ArknightsPresets;
            if (canonical is "GlobalEndfield" or "PlayEndfield" or "SteamEndfield")
                return EndfieldGlobalPresets;
            return EndfieldDomesticPresets;
        }

        public static string EnsureCustomToolId(CustomToolLink link)
        {
            if (link == null) return "";
            if (!string.IsNullOrWhiteSpace(link.Id))
                return link.Id.Trim();

            var raw = $"{link.Name ?? ""}|{link.Url ?? ""}";
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw)))[..12].ToLowerInvariant();
            return $"custom_{hash}";
        }

        public static List<ToolLinkDto> GetActiveTools(
            string iconName,
            GameFamily family,
            AppConfig cfg,
            TalosUiPreferencesData prefs)
        {
            var canonical = ResolveCanonicalIconName(iconName);
            var hidden = GetChannelStringSet(prefs?.HiddenBuiltInToolIds, canonical);

            var canonicalList = new List<ToolLinkDto>();
            foreach (var preset in GetBuiltInPresets(canonical, family))
            {
                if (hidden.Contains(preset.Id))
                    continue;

                canonicalList.Add(new ToolLinkDto
                {
                    Id = preset.Id,
                    Name = preset.Name,
                    Url = preset.Url,
                    IconUrl = GameCatalogService.BuildIconUrl(preset.IconFileName),
                    BuiltIn = true,
                    IsEnabled = true
                });
            }

            if (TryGetCustomList(cfg, canonical, out var customList))
            {
                var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var c in customList)
                {
                    if (c == null || string.IsNullOrWhiteSpace(c.Url))
                        continue;

                    var id = EnsureCustomToolId(c);
                    if (!seenIds.Add(id))
                        continue;

                    canonicalList.Add(new ToolLinkDto
                    {
                        Id = id,
                        Name = string.IsNullOrWhiteSpace(c.Name) ? "自定义工具" : c.Name.Trim(),
                        Url = c.Url.Trim(),
                        IconUrl = WebsiteIconService.BuildCustomToolIconUrl(c.IconPath),
                        BuiltIn = false,
                        IsEnabled = true
                    });
                }
            }

            var savedOrder = GetChannelStringList(prefs?.ToolOrder, canonical);
            if (savedOrder.Count == 0)
                return canonicalList;

            var rank = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < savedOrder.Count; i++)
            {
                if (!string.IsNullOrWhiteSpace(savedOrder[i]) && !rank.ContainsKey(savedOrder[i]))
                    rank[savedOrder[i]] = i;
            }

            return canonicalList
                .Select((tool, idx) => (tool, idx))
                .OrderBy(x => rank.TryGetValue(x.tool.Id, out var r) ? r : int.MaxValue)
                .ThenBy(x => x.idx)
                .Select(x => x.tool)
                .ToList();
        }

        public static ToolCatalogStateDto BuildState(string iconName, AppConfig cfg, TalosUiPreferencesData prefs)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var family = ResolveFamily(canonical);

            var active = GetActiveTools(canonical, family, cfg, prefs);
            var hidden = GetChannelStringSet(prefs?.HiddenBuiltInToolIds, canonical);

            var builtInDtos = GetBuiltInPresets(canonical, family)
                .Select(p => new ToolLinkDto
                {
                    Id = p.Id,
                    Name = p.Name,
                    Url = p.Url,
                    IconUrl = GameCatalogService.BuildIconUrl(p.IconFileName),
                    BuiltIn = true,
                    IsEnabled = !hidden.Contains(p.Id)
                })
                .ToList();

            var customDtos = new List<ToolLinkDto>();
            if (TryGetCustomList(cfg, canonical, out var customList))
            {
                var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var c in customList)
                {
                    if (c == null || string.IsNullOrWhiteSpace(c.Url))
                        continue;

                    var id = EnsureCustomToolId(c);
                    if (!seenIds.Add(id))
                        continue;

                    customDtos.Add(new ToolLinkDto
                    {
                        Id = id,
                        Name = string.IsNullOrWhiteSpace(c.Name) ? "自定义工具" : c.Name.Trim(),
                        Url = c.Url.Trim(),
                        IconUrl = WebsiteIconService.BuildCustomToolIconUrl(c.IconPath),
                        BuiltIn = false,
                        IsEnabled = true
                    });
                }
            }

            return new ToolCatalogStateDto
            {
                IconName = canonical,
                ActiveTools = active,
                BuiltInTools = builtInDtos,
                CustomTools = customDtos
            };
        }

        public static ToolCatalogStateDto GetState(string iconName) =>
            BuildState(iconName, ConfigHelper.Load(), TalosUiPreferences.Load());

        internal static void ApplyBuiltInAdd(
            string iconName,
            string toolId,
            AppConfig cfg,
            TalosUiPreferencesData prefs,
            int? insertIndex = null)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var trimmedId = (toolId ?? "").Trim();
            var family = ResolveFamily(canonical);
            var preset = GetBuiltInPresets(canonical, family)
                .FirstOrDefault(p => string.Equals(p.Id, trimmedId, StringComparison.OrdinalIgnoreCase))
                ?? throw new ArgumentException($"区服 {canonical} 不包含内置工具: {trimmedId}", nameof(toolId));

            var existingActive = GetActiveTools(canonical, family, cfg, prefs)
                .Select(t => t.Id)
                .Where(id => !string.Equals(id, preset.Id, StringComparison.OrdinalIgnoreCase))
                .ToList();

            RemoveChannelHiddenId(prefs, canonical, preset.Id);

            int slot = insertIndex.HasValue
                ? Math.Clamp(insertIndex.Value, 0, existingActive.Count)
                : existingActive.Count;
            existingActive.Insert(slot, preset.Id);
            SetChannelOrder(prefs, canonical, existingActive);
        }

        public static ToolCatalogStateDto AddBuiltInTool(string iconName, string toolId, int? insertIndex = null)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var cfg = ConfigHelper.Load();
            TalosUiPreferences.Update(prefs => ApplyBuiltInAdd(canonical, toolId, cfg, prefs, insertIndex));
            return GetState(canonical);
        }

        internal static CustomToolLink ApplyCustomAdd(
            string iconName,
            string id,
            string name,
            string normalizedUrl,
            string iconPath,
            AppConfig cfg,
            TalosUiPreferencesData prefs,
            int? insertIndex = null)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var family = ResolveFamily(canonical);

            var existingActive = GetActiveTools(canonical, family, cfg, prefs)
                .Select(t => t.Id)
                .Where(existingId => !string.Equals(existingId, id, StringComparison.OrdinalIgnoreCase))
                .ToList();

            var link = new CustomToolLink
            {
                Id = id,
                Name = (name ?? "").Trim(),
                Url = normalizedUrl,
                IconPath = iconPath ?? ""
            };
            GetOrCreateCustomList(cfg, canonical).Add(link);

            int slot = insertIndex.HasValue
                ? Math.Clamp(insertIndex.Value, 0, existingActive.Count)
                : existingActive.Count;
            existingActive.Insert(slot, id);
            SetChannelOrder(prefs, canonical, existingActive);
            return link;
        }

        public static async Task<ToolCatalogStateDto> AddCustomToolAsync(
            string iconName,
            string name,
            string url,
            string localIconPath = null,
            string preFetchedIconPath = null,
            int? insertIndex = null,
            CancellationToken ct = default)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var trimmedName = (name ?? "").Trim();
            if (string.IsNullOrWhiteSpace(trimmedName))
                throw new ArgumentException("请输入工具名称。", nameof(name));

            var normalizedUrl = WebsiteIconService.NormalizeHttpUrl(url);
            string resolvedIconPath = "";

            if (!string.IsNullOrWhiteSpace(localIconPath))
            {
                resolvedIconPath = WebsiteIconService.ImportLocalIcon(localIconPath).IconPath;
            }
            else if (!string.IsNullOrWhiteSpace(preFetchedIconPath) &&
                     WebsiteIconService.IsPathInsideCustomToolIconsDir(preFetchedIconPath) &&
                     File.Exists(preFetchedIconPath))
            {
                resolvedIconPath = Path.GetFullPath(preFetchedIconPath);
            }
            else
            {
                try
                {
                    using var probeCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    probeCts.CancelAfter(TimeSpan.FromMilliseconds(4500));
                    var probed = await WebsiteIconService.ProbeWebsiteAsync(normalizedUrl, probeCts.Token).ConfigureAwait(false);
                    if (!string.IsNullOrWhiteSpace(probed.IconPath) && File.Exists(probed.IconPath))
                        resolvedIconPath = probed.IconPath;
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested)
                {
                    throw;
                }
                catch
                {
                    // Proceed cleanly without icon; monogram fallback will render.
                }
            }

            var newId = $"custom_{Guid.NewGuid():N}"[..19];
            var family = ResolveFamily(canonical);
            List<string> orderedIds = null;

            ConfigHelper.Update(cfg =>
            {
                var current = TalosUiPreferences.Load();
                orderedIds = GetActiveTools(canonical, family, cfg, current)
                    .Select(t => t.Id)
                    .Where(id => !string.Equals(id, newId, StringComparison.OrdinalIgnoreCase))
                    .ToList();

                GetOrCreateCustomList(cfg, canonical).Add(new CustomToolLink
                {
                    Id = newId,
                    Name = trimmedName,
                    Url = normalizedUrl,
                    IconPath = resolvedIconPath
                });
            });

            TalosUiPreferences.Update(prefs =>
            {
                var ids = orderedIds ?? new List<string>();
                int slot = insertIndex.HasValue
                    ? Math.Clamp(insertIndex.Value, 0, ids.Count)
                    : ids.Count;
                ids.Insert(slot, newId);
                SetChannelOrder(prefs, canonical, ids);
            });

            return GetState(canonical);
        }

        internal static List<string> ApplyRemoveTool(
            string iconName,
            string toolId,
            AppConfig cfg,
            TalosUiPreferencesData prefs)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var trimmedId = (toolId ?? "").Trim();
            var removedIconPaths = new List<string>();
            if (string.IsNullOrWhiteSpace(trimmedId))
                return removedIconPaths;

            var family = ResolveFamily(canonical);
            var builtInPreset = GetBuiltInPresets(canonical, family)
                .FirstOrDefault(p => string.Equals(p.Id, trimmedId, StringComparison.OrdinalIgnoreCase));

            if (builtInPreset != null)
            {
                AddChannelHiddenId(prefs, canonical, builtInPreset.Id);
                RemoveIdFromOrder(prefs, canonical, builtInPreset.Id);
                return removedIconPaths;
            }

            if (TryGetCustomList(cfg, canonical, out var list))
            {
                for (int i = list.Count - 1; i >= 0; i--)
                {
                    var item = list[i];
                    if (item == null) continue;
                    if (!string.Equals(EnsureCustomToolId(item), trimmedId, StringComparison.OrdinalIgnoreCase))
                        continue;

                    if (!string.IsNullOrWhiteSpace(item.IconPath))
                        removedIconPaths.Add(item.IconPath);
                    list.RemoveAt(i);
                }
            }

            RemoveIdFromOrder(prefs, canonical, trimmedId);
            return removedIconPaths;
        }

        public static ToolCatalogStateDto RemoveTool(string iconName, string toolId)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var trimmedId = (toolId ?? "").Trim();
            if (string.IsNullOrWhiteSpace(trimmedId))
                return GetState(canonical);

            var removedPaths = new List<string>();
            AppConfig updatedCfg = null;

            ConfigHelper.Update(cfg =>
            {
                var tempPrefs = TalosUiPreferences.Load();
                removedPaths.AddRange(ApplyRemoveTool(canonical, trimmedId, cfg, tempPrefs));
                updatedCfg = cfg;
            });

            TalosUiPreferences.Update(prefs =>
            {
                var family = ResolveFamily(canonical);
                var builtInPreset = GetBuiltInPresets(canonical, family)
                    .FirstOrDefault(p => string.Equals(p.Id, trimmedId, StringComparison.OrdinalIgnoreCase));
                if (builtInPreset != null)
                    AddChannelHiddenId(prefs, canonical, builtInPreset.Id);
                RemoveIdFromOrder(prefs, canonical, trimmedId);
            });

            CleanupUnusedIconFiles(updatedCfg ?? ConfigHelper.Load(), removedPaths);
            return GetState(canonical);
        }

        internal static void ApplyReorder(
            string iconName,
            IReadOnlyList<string> orderedToolIds,
            AppConfig cfg,
            TalosUiPreferencesData prefs)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var family = ResolveFamily(canonical);

            var currentActiveIds = GetActiveTools(canonical, family, cfg, prefs)
                .Select(t => t.Id)
                .ToList();
            var activeSet = new HashSet<string>(currentActiveIds, StringComparer.OrdinalIgnoreCase);

            var normalized = new List<string>(currentActiveIds.Count);
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (orderedToolIds != null)
            {
                foreach (var rawId in orderedToolIds)
                {
                    var id = (rawId ?? "").Trim();
                    if (string.IsNullOrEmpty(id) || !activeSet.Contains(id) || !seen.Add(id))
                        continue;

                    var canonicalId = currentActiveIds.First(x => string.Equals(x, id, StringComparison.OrdinalIgnoreCase));
                    normalized.Add(canonicalId);
                }
            }

            foreach (var remaining in currentActiveIds)
            {
                if (seen.Add(remaining))
                    normalized.Add(remaining);
            }

            SetChannelOrder(prefs, canonical, normalized);
        }

        public static ToolCatalogStateDto ReorderTools(string iconName, IReadOnlyList<string> orderedToolIds)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var cfg = ConfigHelper.Load();
            TalosUiPreferences.Update(prefs => ApplyReorder(canonical, orderedToolIds, cfg, prefs));
            return GetState(canonical);
        }

        public static async Task<ToolCatalogStateDto> RefreshCustomToolIconAsync(
            string iconName,
            string toolId,
            CancellationToken ct = default)
        {
            var canonical = RequireCanonicalIconName(iconName);
            var trimmedId = (toolId ?? "").Trim();
            if (string.IsNullOrWhiteSpace(trimmedId))
                throw new ArgumentException("无效的工具标识。", nameof(toolId));

            var cfg = ConfigHelper.Load();
            CustomToolLink target = null;
            if (TryGetCustomList(cfg, canonical, out var list))
            {
                target = list.FirstOrDefault(c =>
                    c != null && string.Equals(EnsureCustomToolId(c), trimmedId, StringComparison.OrdinalIgnoreCase));
            }

            if (target == null || string.IsNullOrWhiteSpace(target.Url))
                throw new InvalidOperationException("未找到对应的自定义工具。");

            var probed = await WebsiteIconService.ProbeWebsiteAsync(target.Url, ct).ConfigureAwait(false);
            if (!string.IsNullOrWhiteSpace(probed.IconPath) && File.Exists(probed.IconPath))
            {
                ConfigHelper.Update(writeCfg =>
                {
                    if (!TryGetCustomList(writeCfg, canonical, out var writeList))
                        return;

                    var match = writeList.FirstOrDefault(c =>
                        c != null && string.Equals(EnsureCustomToolId(c), trimmedId, StringComparison.OrdinalIgnoreCase));
                    if (match != null)
                    {
                        if (string.IsNullOrWhiteSpace(match.Id))
                            match.Id = trimmedId;
                        match.IconPath = probed.IconPath;
                    }
                });
            }

            return GetState(canonical);
        }

        internal static void ApplyReset(string iconName, TalosUiPreferencesData prefs)
        {
            var canonical = RequireCanonicalIconName(iconName);
            RemoveDictionaryKeyIgnoreCase(prefs.HiddenBuiltInToolIds, canonical);
            RemoveDictionaryKeyIgnoreCase(prefs.ToolOrder, canonical);
        }

        public static ToolCatalogStateDto ResetTools(string iconName)
        {
            var canonical = RequireCanonicalIconName(iconName);
            TalosUiPreferences.Update(prefs => ApplyReset(canonical, prefs));
            return GetState(canonical);
        }

        private static string RequireCanonicalIconName(string iconName)
        {
            var canonical = ResolveCanonicalIconName(iconName);
            if (string.IsNullOrWhiteSpace(canonical))
                throw new ArgumentException("无效的游戏渠道标识。", nameof(iconName));
            return canonical;
        }

        private static bool TryGetCustomList(AppConfig cfg, string canonical, out List<CustomToolLink> list)
        {
            list = null;
            if (cfg?.CustomToolLinks == null)
                return false;

            if (cfg.CustomToolLinks.TryGetValue(canonical, out list) && list != null)
                return true;

            foreach (var kv in cfg.CustomToolLinks)
            {
                if (string.Equals(kv.Key, canonical, StringComparison.OrdinalIgnoreCase) && kv.Value != null)
                {
                    list = kv.Value;
                    return true;
                }
            }

            return false;
        }

        private static List<CustomToolLink> GetOrCreateCustomList(AppConfig cfg, string canonical)
        {
            cfg.CustomToolLinks ??= new Dictionary<string, List<CustomToolLink>>();
            if (TryGetCustomList(cfg, canonical, out var existing))
                return existing;

            var created = new List<CustomToolLink>();
            cfg.CustomToolLinks[canonical] = created;
            return created;
        }

        private static HashSet<string> GetChannelStringSet(Dictionary<string, List<string>> dict, string canonical)
        {
            var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var item in GetChannelStringList(dict, canonical))
            {
                if (!string.IsNullOrWhiteSpace(item))
                    set.Add(item.Trim());
            }
            return set;
        }

        private static List<string> GetChannelStringList(Dictionary<string, List<string>> dict, string canonical)
        {
            if (dict == null || string.IsNullOrWhiteSpace(canonical))
                return new List<string>();

            if (dict.TryGetValue(canonical, out var exact) && exact != null)
                return exact;

            foreach (var kv in dict)
            {
                if (string.Equals(kv.Key, canonical, StringComparison.OrdinalIgnoreCase) && kv.Value != null)
                    return kv.Value;
            }

            return new List<string>();
        }

        private static void SetChannelOrder(TalosUiPreferencesData prefs, string canonical, List<string> orderedIds)
        {
            prefs.ToolOrder ??= new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            RemoveDictionaryKeyIgnoreCase(prefs.ToolOrder, canonical);
            prefs.ToolOrder[canonical] = orderedIds;
        }

        private static void RemoveIdFromOrder(TalosUiPreferencesData prefs, string canonical, string toolId)
        {
            if (prefs?.ToolOrder == null) return;
            var existing = GetChannelStringList(prefs.ToolOrder, canonical);
            if (existing.Count == 0) return;

            var filtered = existing
                .Where(id => !string.Equals(id, toolId, StringComparison.OrdinalIgnoreCase))
                .ToList();
            SetChannelOrder(prefs, canonical, filtered);
        }

        private static void AddChannelHiddenId(TalosUiPreferencesData prefs, string canonical, string toolId)
        {
            prefs.HiddenBuiltInToolIds ??= new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            var set = GetChannelStringSet(prefs.HiddenBuiltInToolIds, canonical);
            set.Add(toolId);
            RemoveDictionaryKeyIgnoreCase(prefs.HiddenBuiltInToolIds, canonical);
            prefs.HiddenBuiltInToolIds[canonical] = set.ToList();
        }

        private static void RemoveChannelHiddenId(TalosUiPreferencesData prefs, string canonical, string toolId)
        {
            if (prefs?.HiddenBuiltInToolIds == null) return;
            var set = GetChannelStringSet(prefs.HiddenBuiltInToolIds, canonical);
            if (!set.Remove(toolId)) return;

            RemoveDictionaryKeyIgnoreCase(prefs.HiddenBuiltInToolIds, canonical);
            if (set.Count > 0)
                prefs.HiddenBuiltInToolIds[canonical] = set.ToList();
        }

        private static void RemoveDictionaryKeyIgnoreCase<T>(Dictionary<string, T> dict, string canonical)
        {
            if (dict == null) return;
            var matchingKeys = dict.Keys
                .Where(k => string.Equals(k, canonical, StringComparison.OrdinalIgnoreCase))
                .ToList();
            foreach (var key in matchingKeys)
                dict.Remove(key);
        }

        private static void CleanupUnusedIconFiles(AppConfig cfg, IReadOnlyList<string> candidates)
        {
            if (candidates == null || candidates.Count == 0) return;

            var referencedPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (cfg?.CustomToolLinks != null)
            {
                foreach (var list in cfg.CustomToolLinks.Values)
                {
                    if (list == null) continue;
                    foreach (var item in list)
                    {
                        if (string.IsNullOrWhiteSpace(item?.IconPath)) continue;
                        try
                        {
                            referencedPaths.Add(Path.GetFullPath(item.IconPath));
                        }
                        catch
                        {
                        }
                    }
                }
            }

            foreach (var rawPath in candidates)
            {
                if (string.IsNullOrWhiteSpace(rawPath)) continue;
                try
                {
                    var full = Path.GetFullPath(rawPath);
                    if (!referencedPaths.Contains(full) &&
                        WebsiteIconService.IsPathInsideCustomToolIconsDir(full) &&
                        File.Exists(full))
                    {
                        File.Delete(full);
                    }
                }
                catch
                {
                }
            }
        }
    }
}
