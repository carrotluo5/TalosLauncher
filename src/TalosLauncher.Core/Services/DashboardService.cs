using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public static class DashboardService
    {
        private static readonly ConcurrentDictionary<string, GameDashboardDto> CachedDashboards =
            new(StringComparer.OrdinalIgnoreCase);

        private static readonly ConcurrentDictionary<string, List<DashboardRole>> RolesByChannel =
            new(StringComparer.OrdinalIgnoreCase);

        private static string _lastTokenKey = "";

        public static event Action<GameDashboardDto> DashboardUpdated;

        static DashboardService()
        {
            SignService.SkylandTokensChanged += _ => InvalidateAll();
        }

        public static void InvalidateAll()
        {
            CachedDashboards.Clear();
            RolesByChannel.Clear();
            _lastTokenKey = "";
        }

        public static GameDashboardDto GetCachedDashboard(string iconName) =>
            GetCachedDashboard(iconName, ConfigHelper.Load());

        internal static GameDashboardDto GetCachedDashboard(string iconName, AppConfig cfg)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            var supportsData = channel?.Channel is "Official" or "Bilibili";
            var gameId = channel?.GameId ?? (GameChannelCatalog.IsFamily(canonical, GameFamily.Endfield) ? "Endfield" : "Arknights");
            var (weekly, total, summary) = ReadPlaytime(gameId);

            var currentTokenKey = SkylandService.DashboardTokenKey(SignTokenStorage.GetTokens(cfg, SignProviderSpec.Skyland));
            if (!string.Equals(_lastTokenKey, currentTokenKey, StringComparison.Ordinal))
            {
                InvalidateAll();
                _lastTokenKey = currentTokenKey;
            }

            if (CachedDashboards.TryGetValue(canonical, out var cached))
            {
                cached.Visible = cfg.ShowGameData;
                cached.Expanded = cfg.GameDataExpanded;
                cached.WeeklyPlaytime = weekly;
                cached.TotalPlaytime = total;
                cached.PlaytimeSummary = summary;
                return cached;
            }

            return new GameDashboardDto
            {
                IconName = canonical,
                SupportsGameData = supportsData,
                Visible = cfg.ShowGameData,
                Expanded = cfg.GameDataExpanded,
                WeeklyPlaytime = weekly,
                TotalPlaytime = total,
                PlaytimeSummary = summary,
                Disclaimer = Localizer.GetRequiredString("App.Game.DataDisclaimer"),
                EmptyMessage = supportsData
                    ? Localizer.GetRequiredString("App.Game.Dashboard.ExpandToLoad")
                    : Localizer.GetRequiredString("App.Game.Dashboard.TimeOnly")
            };
        }

        public static async Task<GameDashboardDto> RefreshDashboardAsync(
            string iconName,
            bool force = false,
            CancellationToken ct = default)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            var cfg = ConfigHelper.Load();
            var supportsData = channel?.Channel is "Official" or "Bilibili";
            var gameId = channel?.GameId ?? (GameChannelCatalog.IsFamily(canonical, GameFamily.Endfield) ? "Endfield" : "Arknights");
            var (weekly, total, summary) = ReadPlaytime(gameId);
            var disclaimer = Localizer.GetRequiredString("App.Game.DataDisclaimer");

            var baseDto = new GameDashboardDto
            {
                IconName = canonical,
                SupportsGameData = supportsData,
                Visible = cfg.ShowGameData,
                Expanded = cfg.GameDataExpanded,
                WeeklyPlaytime = weekly,
                TotalPlaytime = total,
                PlaytimeSummary = summary,
                Disclaimer = disclaimer
            };

            if (!supportsData)
            {
                baseDto.EmptyMessage = Localizer.GetRequiredString("App.Game.Dashboard.TimeOnly");
                Publish(baseDto);
                return baseDto;
            }

            try
            {
                var svc = new SkylandService();
                var roleList = await svc.GetDashboardRolesAsync(canonical, ct, force).ConfigureAwait(false);
                RolesByChannel[canonical] = roleList.Roles;

                if (roleList.Roles.Count == 0)
                {
                    baseDto.HasData = false;
                    baseDto.NeedsSkylandLogin = string.Equals(
                        roleList.EmptyMessageKey,
                        "App.Game.Dashboard.LoginRequired",
                        StringComparison.Ordinal);
                    baseDto.EmptyMessage = Localizer.GetRequiredString(roleList.EmptyMessageKey);
                    Publish(baseDto);
                    return baseDto;
                }

                string selectedUid = null;
                cfg.GameDataSelectedUids?.TryGetValue(canonical, out selectedUid);
                var role = roleList.Roles.FirstOrDefault(r => r.Uid == selectedUid) ?? roleList.Roles[0];

                return await LoadRoleDashboardAsync(svc, role, roleList.Roles, baseDto, ct).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"DashboardService.Refresh({canonical})");
                baseDto.StatusMessage = Localizer.GetRequiredString("App.Game.Dashboard.LoadFailed");
                Publish(baseDto);
                return baseDto;
            }
        }

        public static async Task<GameDashboardDto> SwitchRoleAsync(
            string iconName,
            int direction,
            CancellationToken ct = default)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            if (!RolesByChannel.TryGetValue(canonical, out var roles) || roles.Count < 2)
                return await RefreshDashboardAsync(canonical, force: false, ct).ConfigureAwait(false);

            var cfg = ConfigHelper.Load();
            string currentUid = null;
            cfg.GameDataSelectedUids?.TryGetValue(canonical, out currentUid);
            int idx = roles.FindIndex(r => r.Uid == currentUid);
            if (idx < 0) idx = 0;

            var nextRole = roles[(idx + direction + roles.Count) % roles.Count];
            ConfigHelper.Update(c => (c.GameDataSelectedUids ??= new())[canonical] = nextRole.Uid);

            var dto = GetCachedDashboard(canonical);
            dto.HasData = false;
            dto.Metrics = new();
            dto.StatusMessage = "";
            return await LoadRoleDashboardAsync(new SkylandService(), nextRole, roles, dto, ct).ConfigureAwait(false);
        }

        public static GameDashboardDto SetExpanded(string iconName, bool expanded)
        {
            ConfigHelper.Update(cfg => cfg.GameDataExpanded = expanded);
            var dto = GetCachedDashboard(iconName);
            dto.Expanded = expanded;
            Publish(dto);
            return dto;
        }

        public static GameDashboardDto SetVisible(string iconName, bool visible)
        {
            ConfigHelper.Update(cfg => cfg.ShowGameData = visible);
            var dto = GetCachedDashboard(iconName);
            dto.Visible = visible;
            Publish(dto);
            return dto;
        }

        private static async Task<GameDashboardDto> LoadRoleDashboardAsync(
            SkylandService svc,
            DashboardRole role,
            List<DashboardRole> roles,
            GameDashboardDto target,
            CancellationToken ct)
        {
            target.SelectedUid = role.Uid;
            target.SelectedIndex = Math.Max(0, roles.IndexOf(role));
            target.RoleCount = roles.Count;
            target.Roles = roles.Select(r => new DashboardRoleSummaryDto
            {
                Uid = r.Uid,
                Nickname = r.Nickname
            }).ToList();

            var text = await svc.GetDashboardAsync(role, ct).ConfigureAwait(false);
            ParseDashboardText(text, role.IsEndfield, target);
            Publish(target);
            return target;
        }

        internal static void ParseDashboardText(string text, bool isEndfield, GameDashboardDto target)
        {
            target.Metrics = new List<DashboardMetricDto>();
            target.StatusMessage = "";
            target.EmptyMessage = "";
            target.HasData = false;

            if (string.IsNullOrWhiteSpace(text))
                return;

            var sanityPrefix = Localizer.GetRequiredString("App.Game.Dashboard.Sanity") + " ";
            var markerIdx = text.IndexOf("\n" + sanityPrefix, StringComparison.Ordinal);

            string identity = "";
            string dataText = text;
            if (markerIdx >= 0)
            {
                identity = text[..markerIdx].Trim();
                dataText = text[(markerIdx + 1)..];
            }

            if (!string.IsNullOrEmpty(identity))
            {
                int split = identity.LastIndexOf(" Lv.", StringComparison.Ordinal);
                if (split >= 0)
                {
                    target.PlayerName = identity[..split].Trim();
                    target.PlayerLevel = identity[(split + 1)..].Trim();
                }
                else
                {
                    target.PlayerName = identity;
                    target.PlayerLevel = "";
                }
            }

            if (!dataText.StartsWith(sanityPrefix, StringComparison.Ordinal))
            {
                target.EmptyMessage = dataText;
                return;
            }

            var cells = dataText.Split(new[] { "\n", "     " }, StringSplitOptions.None);
            if (cells.Length is not (5 or 6))
            {
                target.EmptyMessage = dataText;
                return;
            }

            string[] iconNames = cells.Length == 5
                ? new[] { "sanity", "endfield-daily", "endfield-weekly", "endfield-protocol", "endfield-authority" }
                : new[] { "sanity", "recruit", "daily", "weekly", "annihilation", "security" };

            for (int i = 0; i < cells.Length; i++)
            {
                var cell = cells[i].Trim();
                var metric = ParseCell(cell, iconNames[i]);
                target.Metrics.Add(metric);
            }

            target.HasData = target.Metrics.Count > 0;
        }

        private static DashboardMetricDto ParseCell(string raw, string iconName)
        {
            int space = raw.LastIndexOf(' ');
            int slash = space >= 0 ? raw.IndexOf('/', space) : -1;

            string label = raw;
            string curStr = "";
            string totStr = "";
            double? pct = null;

            if (space > 0 && slash > space)
            {
                label = raw[..space].Trim();
                curStr = raw[(space + 1)..slash].Trim();
                totStr = raw[(slash + 1)..].Trim();

                if (double.TryParse(curStr, NumberStyles.Float, CultureInfo.InvariantCulture, out var curVal) &&
                    double.TryParse(totStr, NumberStyles.Float, CultureInfo.InvariantCulture, out var totVal) &&
                    totVal > 0)
                {
                    pct = Math.Clamp(curVal * 100.0 / totVal, 0, 100);
                }
            }

            return new DashboardMetricDto
            {
                IconName = iconName,
                IconUrl = $"https://icons.talos.local/{iconName}.svg",
                Label = label,
                Current = curStr,
                Total = totStr,
                RatioPercent = pct,
                RawText = raw
            };
        }

        private static (string Weekly, string Total, string Summary) ReadPlaytime(string gameId)
        {
            var summary = GamePlaytime.GetText(gameId) ?? "";
            var parts = summary.Split(new[] { "    " }, 2, StringSplitOptions.None);
            var weekly = parts.Length > 0 ? parts[0].Trim() : "";
            var total = parts.Length > 1 ? parts[1].Trim() : "";
            return (weekly, total, summary);
        }

        private static void Publish(GameDashboardDto dto)
        {
            CachedDashboards[dto.IconName] = dto;
            DashboardUpdated?.Invoke(dto);
        }
    }
}
