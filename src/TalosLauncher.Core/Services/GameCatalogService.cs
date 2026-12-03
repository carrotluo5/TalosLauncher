using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public static class GameCatalogService
    {
        public static List<GameChannelDto> ListAvailableChannels()
        {
            var cfg = ConfigHelper.Load();
            var configured = cfg.Games ?? new List<GameEntry>();

            return GameChannelCatalog.Channels
                .Where(ch => ch.IsAvailable && ch.ShowByDefault)
                .Select(ch => new GameChannelDto
                {
                    IconName = ch.IconName,
                    StoreName = ch.StoreName,
                    LabelZh = ch.LabelZh,
                    LabelEn = ch.LabelEn,
                    Family = ch.Family.ToString(),
                    GameId = ch.GameId,
                    Channel = ch.Channel,
                    ChannelLabel = ch.ChannelLabel,
                    CompatibilityGroup = ch.ClientCompatibilityGroup ?? "",
                    IconUrl = BuildIconUrl(ch.IconFileName),
                    FallbackCoverUrl = GetFallbackCoverUrl(ch.Family),
                    RoundIconCorners = ch.RoundIconCorners,
                    SupportsGameManagement = ch.SupportsGameManagement,
                    SupportsAccountSwitch = ch.SupportsAccountSwitch,
                    SupportsPayloadUpdate = ServerPayloadUpdater.IsUpdateSupported(ch.IconName),
                    IsConfigured = configured.Exists(g => ch.Matches(g.IconName)),
                    IsAvailable = ch.IsAvailable
                })
                .ToList();
        }

        public static List<GameItemDto> ListConfiguredGames()
        {
            var cfg = ConfigHelper.Load();
            var games = cfg.Games ?? new List<GameEntry>();
            var list = new List<GameItemDto>(games.Count);

            foreach (var entry in games)
            {
                if (entry == null || string.IsNullOrWhiteSpace(entry.IconName))
                    continue;

                var ch = GameChannelCatalog.Get(entry.IconName);
                var family = ch?.Family ?? (entry.IconName.Contains("Endfield", StringComparison.OrdinalIgnoreCase)
                    ? GameFamily.Endfield
                    : GameFamily.Arknights);
                var gameId = ch?.GameId ?? family.ToString();

                list.Add(new GameItemDto
                {
                    IconName = ch?.IconName ?? entry.IconName,
                    DisplayName = entry.GetLocalizedName(),
                    LabelZh = ch?.LabelZh ?? entry.Name ?? entry.IconName,
                    LabelEn = ch?.LabelEn ?? entry.Name ?? entry.IconName,
                    Family = family.ToString(),
                    GameId = gameId,
                    Channel = ch?.Channel ?? "",
                    ChannelLabel = ch?.ChannelLabel ?? "",
                    RootPath = entry.RootPath ?? "",
                    LocalVersion = entry.LocalVersion ?? "",
                    AccountSwitchEnabled = entry.AccountSwitchEnabled,
                    CustomLaunchArgsEnabled = entry.CustomLaunchArgsEnabled,
                    CustomLaunchArgs = entry.CustomLaunchArgs ?? "",
                    IndependentChannelClient = entry.IndependentChannelClient,
                    LinkedClientGroupId = entry.LinkedClientGroupId ?? "",
                    SupportsGameManagement = ch?.SupportsGameManagement ?? false,
                    SupportsAccountSwitch = ch?.SupportsAccountSwitch ?? false,
                    SupportsPayloadUpdate = ServerPayloadUpdater.IsUpdateSupported(entry.IconName),
                    IconUrl = BuildIconUrl(ch?.IconFileName ?? (entry.IconName + ".ico")),
                    FallbackCoverUrl = GetFallbackCoverUrl(family),
                    RoundIconCorners = ch?.RoundIconCorners ?? false,
                    PlaytimeText = GamePlaytime.GetText(gameId),
                    Tools = BuildToolsForGame(ch?.IconName ?? entry.IconName, family, cfg)
                });
            }

            return list;
        }

        public static GameItemDto AddGame(string iconName)
        {
            var channel = GameChannelCatalog.Get(iconName)
                ?? throw new ArgumentException($"未知游戏渠道: {iconName}", nameof(iconName));
            if (!channel.IsAvailable)
                throw new InvalidOperationException($"当前插件不支持渠道 {iconName}");

            ConfigHelper.Update(cfg =>
            {
                if (cfg.Games.Exists(x => channel.Matches(x.IconName)))
                {
                    var isEn = AntdUI.Localization.CurrentLanguage.StartsWith("en", StringComparison.OrdinalIgnoreCase);
                    throw new InvalidOperationException(
                        string.Format(
                            Localizer.GetRequiredString("App.Picker.AlreadyAdded"),
                            channel.GetDisplayName(isEn)));
                }

                var insertIndex = ComputeCanonicalInsertIndex(
                    cfg.Games.Select(g => g?.IconName).ToList(),
                    channel.IconName);

                cfg.Games.Insert(insertIndex, new GameEntry
                {
                    Name = channel.StoreName,
                    IconName = channel.IconName,
                    AddedManually = true
                });
            });

            return ListConfiguredGames().First(g =>
                string.Equals(g.IconName, channel.IconName, StringComparison.OrdinalIgnoreCase));
        }

        internal static int ComputeCanonicalInsertIndex(IReadOnlyList<string> existingIconNames, string incomingIconName)
        {
            var canonicalOrder = GameChannelCatalog.Channels
                .Select((ch, idx) => (ch.IconName, idx))
                .ToDictionary(x => x.IconName, x => x.idx, StringComparer.OrdinalIgnoreCase);

            var canonicalIncoming = GameChannelCatalog.Get(incomingIconName)?.IconName ?? incomingIconName ?? "";
            if (!canonicalOrder.TryGetValue(canonicalIncoming, out var targetIdx))
                return existingIconNames.Count;

            for (int i = 0; i < existingIconNames.Count; i++)
            {
                var existing = existingIconNames[i];
                if (string.IsNullOrWhiteSpace(existing)) continue;
                var canonicalExisting = GameChannelCatalog.Get(existing)?.IconName ?? existing;
                if (canonicalOrder.TryGetValue(canonicalExisting, out var existingIdx) && existingIdx > targetIdx)
                    return i;
            }

            return existingIconNames.Count;
        }

        public static void RemoveGame(string iconName)
        {
            if (string.IsNullOrWhiteSpace(iconName)) return;
            ConfigHelper.Update(cfg =>
            {
                cfg.Games.RemoveAll(g => string.Equals(g.IconName, iconName, StringComparison.OrdinalIgnoreCase));
                cfg.GameStatusCache.Remove(iconName);
            });
        }

        public static void ReorderGames(IReadOnlyList<string> orderedIconNames)
        {
            if (orderedIconNames == null || orderedIconNames.Count == 0) return;
            ConfigHelper.Update(cfg =>
            {
                var orderMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
                for (int i = 0; i < orderedIconNames.Count; i++)
                {
                    if (!string.IsNullOrWhiteSpace(orderedIconNames[i]) && !orderMap.ContainsKey(orderedIconNames[i]))
                        orderMap[orderedIconNames[i]] = i;
                }

                cfg.Games = cfg.Games
                    .OrderBy(g => orderMap.TryGetValue(g.IconName ?? "", out var idx) ? idx : int.MaxValue)
                    .ToList();
            });
        }

        public static GameItemDto UpdateGameSettings(
            string iconName,
            string rootPath = null,
            bool? accountSwitchEnabled = null,
            bool? customLaunchArgsEnabled = null,
            string customLaunchArgs = null,
            bool? independentChannelClient = null)
        {
            var channel = GameChannelCatalog.Get(iconName)
                ?? throw new ArgumentException($"未知游戏渠道: {iconName}", nameof(iconName));

            ConfigHelper.Update(cfg =>
            {
                var entry = cfg.Games.Find(g => string.Equals(g.IconName, channel.IconName, StringComparison.OrdinalIgnoreCase))
                    ?? throw new InvalidOperationException($"游戏未添加到列表: {iconName}");

                if (rootPath != null)
                {
                    var trimmed = rootPath.Trim();
                    var pathChanged = !SharedRootManager.PathsEqual(entry.RootPath, trimmed);
                    LinkedClientPolicy.UpdatePath(cfg, entry, trimmed);

                    if (pathChanged)
                    {
                        var exeName = channel.Family == GameFamily.Endfield ? "Endfield.exe" : "Arknights.exe";
                        var exeExists = !string.IsNullOrWhiteSpace(trimmed) && File.Exists(Path.Combine(trimmed, exeName));
                        if (!exeExists)
                        {
                            entry.LocalVersion = "";
                            cfg.GameStatusCache[channel.IconName] = new CachedGameStatus
                            {
                                IsInstalled = false,
                                HasUpdate = false,
                                HasPreload = false,
                                PreloadCompleted = false,
                                LocalVersion = "",
                                RemoteVersion = "",
                                PreloadVersion = "",
                                InstallPath = trimmed
                            };
                        }
                        else
                        {
                            cfg.GameStatusCache.Remove(channel.IconName);
                        }
                    }
                }

                if (accountSwitchEnabled.HasValue)
                    entry.AccountSwitchEnabled = accountSwitchEnabled.Value;
                if (customLaunchArgsEnabled.HasValue)
                    entry.CustomLaunchArgsEnabled = customLaunchArgsEnabled.Value;
                if (customLaunchArgs != null)
                    entry.CustomLaunchArgs = customLaunchArgs;
                if (independentChannelClient.HasValue && string.IsNullOrWhiteSpace(entry.LinkedClientGroupId))
                    entry.IndependentChannelClient = independentChannelClient.Value;
            });

            if (rootPath != null && !string.IsNullOrWhiteSpace(rootPath))
            {
                try
                {
                    SharedRootManager.ResolveAndPersist(channel.IconName, rootPath.Trim(), detectBaseChannel: true);
                }
                catch (Exception ex)
                {
                    LogHelper.LogError(ex, $"ResolveSharedRoot({channel.IconName})");
                }
            }

            return ListConfiguredGames().First(g =>
                string.Equals(g.IconName, channel.IconName, StringComparison.OrdinalIgnoreCase));
        }

        public static string BuildIconUrl(string fileName) =>
            $"https://icons.talos.local/{Uri.EscapeDataString(fileName ?? "icon.ico")}";

        public static string GetFallbackCoverUrl(GameFamily family) =>
            family == GameFamily.Endfield
                ? "https://icons.talos.local/End.jpg"
                : "https://icons.talos.local/Arknights.jpg";

        private static List<ToolLinkDto> BuildToolsForGame(string iconName, GameFamily family, AppConfig cfg)
        {
            var tools = new List<ToolLinkDto>();

            if (family == GameFamily.Arknights)
            {
                tools.Add(new ToolLinkDto { Id = "arkntools", Name = "Arkntools", Url = "https://arkntools.app", IconUrl = BuildIconUrl("Arknights_Toolbox.ico"), BuiltIn = true });
                tools.Add(new ToolLinkDto { Id = "prts", Name = "PRTS Wiki", Url = "https://prts.wiki", IconUrl = BuildIconUrl("PRTS_WIKI.ico"), BuiltIn = true });
                tools.Add(new ToolLinkDto { Id = "ark-yituliu", Name = "一图流", Url = "https://ark.yituliu.cn", IconUrl = BuildIconUrl("Arknights_Yituliu.ico"), BuiltIn = true });
            }
            else if (iconName is "GlobalEndfield" or "PlayEndfield" or "SteamEndfield")
            {
                tools.Add(new ToolLinkDto { Id = "endfieldtools", Name = "Endfield Tools", Url = "https://endfieldtools.dev/", IconUrl = BuildIconUrl("endfieldtools.ico"), BuiltIn = true });
            }
            else
            {
                tools.Add(new ToolLinkDto { Id = "ef-yituliu", Name = "终末地一图流", Url = "https://ef.yituliu.cn/", IconUrl = BuildIconUrl("End_Yituliu.ico"), BuiltIn = true });
                tools.Add(new ToolLinkDto { Id = "warfarin", Name = "Warfarin Wiki", Url = "https://warfarin.wiki", IconUrl = BuildIconUrl("warfarin.ico"), BuiltIn = true });
            }

            if (cfg.CustomToolLinks != null &&
                cfg.CustomToolLinks.TryGetValue(iconName, out var customList) &&
                customList != null)
            {
                foreach (var c in customList)
                {
                    if (string.IsNullOrWhiteSpace(c?.Url)) continue;
                    tools.Add(new ToolLinkDto
                    {
                        Id = string.IsNullOrWhiteSpace(c.Id) ? Guid.NewGuid().ToString("N") : c.Id,
                        Name = c.Name ?? "Tool",
                        Url = c.Url,
                        IconUrl = "",
                        BuiltIn = false
                    });
                }
            }

            return tools;
        }
    }
}
