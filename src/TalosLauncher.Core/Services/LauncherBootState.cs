using System;
using System.Collections.Generic;
using System.Linq;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    internal sealed record SelectedGameData(
        GameStatusDto Status,
        GameMediaDto Media,
        GameDashboardDto Dashboard,
        AccountStateDto Accounts);

    internal sealed record LauncherBootState(
        AppSettingsDto Settings,
        List<GameItemDto> Games,
        List<GameChannelDto> Channels,
        LegacyDetectionDto Migration,
        List<ServerPayloadInfoDto> Payloads,
        bool ShouldPromptPayloadOnboarding,
        string SelectedIconName,
        SelectedGameData SelectedGameData)
    {
        // Reuse one request-scoped snapshot without caching mutable config across RPCs.
        internal static LauncherBootState Load(bool isElevated) =>
            Create(isElevated, ConfigHelper.Load(), TalosUiPreferences.Load(),
                prefs => XelMigrationService.DetectLegacyInstallation(prefs), ServerPayloadService.ListProfiles);

        internal static LauncherBootState Create(
            bool isElevated, AppConfig cfg, TalosUiPreferencesData prefs,
            Func<TalosUiPreferencesData, LegacyDetectionDto> detectMigration,
            Func<AppConfig, List<ServerPayloadInfoDto>> listProfiles)
        {
            var settings = SettingsService.GetSettings(isElevated, cfg, prefs);
            var games = GameCatalogService.ListConfiguredGames(cfg, prefs);
            var channels = GameCatalogService.ListAvailableChannels(cfg);
            var selected = games.FirstOrDefault(g => string.Equals(
                g.IconName, settings.SelectedIconName, StringComparison.OrdinalIgnoreCase))?.IconName
                ?? games.FirstOrDefault()?.IconName ?? "";

            var migration = TryRead("migration", () => detectMigration(prefs));
            var payloads = TryRead("payloads", () => listProfiles(cfg));
            // A failed probe is not evidence of a clean install.
            var prompt = migration != null && payloads != null && ServerPayloadService.ShouldPromptOnboarding(
                payloads, settings.PayloadOnboardingDismissed, migration.ShouldPromptImport);
            var data = selected.Length == 0 ? null : new SelectedGameData(
                TryRead("status", () => GameStatusService.GetCachedStatus(selected, cfg)),
                TryRead("media", () => GameMediaService.GetCachedMedia(selected, prefs)),
                TryRead("dashboard", () => DashboardService.GetCachedDashboard(selected, cfg)),
                TryRead("accounts", () => AccountService.GetState(selected, cfg)));

            return new LauncherBootState(settings, games, channels, migration ?? new LegacyDetectionDto(),
                payloads ?? new List<ServerPayloadInfoDto>(), prompt, selected, data);
        }

        private static T TryRead<T>(string name, Func<T> read) where T : class
        {
            try
            {
                return read();
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"LauncherBootState.{name}");
                return null;
            }
        }
    }
}
