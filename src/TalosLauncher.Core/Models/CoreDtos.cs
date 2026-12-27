using System;
using System.Collections.Generic;

namespace TalosLauncher.Core.Models
{
    public sealed class GameChannelDto
    {
        public string IconName { get; set; } = "";
        public string StoreName { get; set; } = "";
        public string LabelZh { get; set; } = "";
        public string LabelEn { get; set; } = "";
        public string Family { get; set; } = "";
        public string GameId { get; set; } = "";
        public string Channel { get; set; } = "";
        public string ChannelLabel { get; set; } = "";
        public string CompatibilityGroup { get; set; } = "";
        public string IconUrl { get; set; } = "";
        public string FallbackCoverUrl { get; set; } = "";
        public bool RoundIconCorners { get; set; }
        public bool SupportsGameManagement { get; set; }
        public bool SupportsAccountSwitch { get; set; }
        public bool SupportsPayloadUpdate { get; set; }
        public bool IsConfigured { get; set; }
        public bool IsAvailable { get; set; }
    }

    public sealed class GameItemDto
    {
        public string IconName { get; set; } = "";
        public string DisplayName { get; set; } = "";
        public string LabelZh { get; set; } = "";
        public string LabelEn { get; set; } = "";
        public string Family { get; set; } = "";
        public string GameId { get; set; } = "";
        public string Channel { get; set; } = "";
        public string ChannelLabel { get; set; } = "";
        public string RootPath { get; set; } = "";
        public string LocalVersion { get; set; } = "";
        public bool AccountSwitchEnabled { get; set; }
        public bool CustomLaunchArgsEnabled { get; set; }
        public string CustomLaunchArgs { get; set; } = "";
        public bool IndependentChannelClient { get; set; }
        public string LinkedClientGroupId { get; set; } = "";
        public bool SupportsGameManagement { get; set; }
        public bool SupportsAccountSwitch { get; set; }
        public bool SupportsPayloadUpdate { get; set; }
        public string IconUrl { get; set; } = "";
        public string FallbackCoverUrl { get; set; } = "";
        public bool RoundIconCorners { get; set; }
        public string PlaytimeText { get; set; } = "";
        public List<ToolLinkDto> Tools { get; set; } = new();
    }

    public sealed class ToolLinkDto
    {
        public string Id { get; set; } = "";
        public string Name { get; set; } = "";
        public string Url { get; set; } = "";
        public string IconUrl { get; set; } = "";
        public bool BuiltIn { get; set; }
        public bool IsEnabled { get; set; } = true;
    }

    public sealed class ToolCatalogStateDto
    {
        public string IconName { get; set; } = "";
        public List<ToolLinkDto> ActiveTools { get; set; } = new();
        public List<ToolLinkDto> BuiltInTools { get; set; } = new();
        public List<ToolLinkDto> CustomTools { get; set; } = new();
    }

    public sealed class WebsiteIconProbeDto
    {
        public string NormalizedUrl { get; set; } = "";
        public string SuggestedName { get; set; } = "";
        public string IconUrl { get; set; } = "";
        public string IconPath { get; set; } = "";
        public string Source { get; set; } = "none"; // html-link | root-favicon | local | none
    }

    public sealed class ImportedToolIconDto
    {
        public string IconPath { get; set; } = "";
        public string IconUrl { get; set; } = "";
    }

    public sealed class GameStatusDto
    {
        public string IconName { get; set; } = "";
        public string State { get; set; } = "unknown"; // ready | notInstalled | hasUpdate | downloading | paused | repairing | running | conflict | unknown
        public bool IsInstalled { get; set; }
        public bool HasUpdate { get; set; }
        public bool HasPreload { get; set; }
        public bool PreloadCompleted { get; set; }
        public bool IsRunning { get; set; }
        public bool CanStop { get; set; }
        public bool CanPause { get; set; }
        public string LocalVersion { get; set; } = "";
        public string RemoteVersion { get; set; } = "";
        public string PreloadVersion { get; set; } = "";
        public string InstallPath { get; set; } = "";
        public string SharedRootMode { get; set; } = "Independent";
        public string DetectedBaseChannel { get; set; } = "";
        public bool IsSharedRoot { get; set; }
        public List<string> SharedChannels { get; set; } = new();
        public string PlaytimeText { get; set; } = "";
        public double ProgressPercent { get; set; }
        public long DownloadedBytes { get; set; }
        public long TotalBytes { get; set; }
        public double SpeedBytesPerSec { get; set; }
        public string OperationStage { get; set; } = "";
        public string ErrorMessage { get; set; } = "";
    }

    public sealed class OperationProgressEvent
    {
        public string IconName { get; set; } = "";
        public string Kind { get; set; } = ""; // launch | install | update | preload | repair
        public string Stage { get; set; } = "";
        public string Message { get; set; } = "";
        public long DownloadedBytes { get; set; }
        public long TotalBytes { get; set; }
        public double ProgressPercent { get; set; }
        public double SpeedBytesPerSec { get; set; }
        public bool CanPause { get; set; }
        public bool Done { get; set; }
        public bool Failed { get; set; }
        public bool Canceled { get; set; }
    }

    public sealed class NoticeBannerDto
    {
        public string ImageUrl { get; set; } = "";
        public string JumpUrl { get; set; } = "";
    }

    public sealed class NoticeItemDto
    {
        public string Category { get; set; } = "";
        public string Title { get; set; } = "";
        public string Date { get; set; } = "";
        public string JumpUrl { get; set; } = "";
    }

    public sealed class GameMediaDto
    {
        public string IconName { get; set; } = "";
        public string CoverUrl { get; set; } = "";
        public string CustomVideoUrl { get; set; } = "";
        public bool IsVideoEnabled { get; set; }
        public List<NoticeBannerDto> Banners { get; set; } = new();
        public List<NoticeItemDto> Notices { get; set; } = new();
    }

    public sealed class AccountInfoDto
    {
        public string Id { get; set; } = "";
        public string Remark { get; set; } = "";
        public bool IsDefault { get; set; }
        public bool IsEnabled { get; set; }
        public bool HasSnapshot { get; set; }
    }

    public sealed class AccountStateDto
    {
        public string IconName { get; set; } = "";
        public bool Supported { get; set; }
        public bool Enabled { get; set; }
        public bool SdkIdentified { get; set; }
        public string DefaultAccountId { get; set; } = "";
        public List<AccountInfoDto> Accounts { get; set; } = new();
    }

    public sealed class ServerPayloadInfoDto
    {
        public string IconName { get; set; } = "";
        public string PayloadDirectoryName { get; set; } = "";
        public string DisplayNameZh { get; set; } = "";
        public string DisplayNameEn { get; set; } = "";
        public string Family { get; set; } = "";
        public string Version { get; set; } = "";
        public int FileCount { get; set; }
        public long TotalBytes { get; set; }
        public string UpdatedAtUtc { get; set; } = "";
        public bool DirectoryExists { get; set; }
        public bool AutoUpdateEnabled { get; set; }
        public bool SupportsOnlineUpdate { get; set; }
        public bool IsCurrentVersion { get; set; }
    }

    public sealed class PayloadProgressEvent
    {
        public string IconName { get; set; } = "";
        public bool Automatic { get; set; }
        public string Stage { get; set; } = "";
        public string Version { get; set; } = "";
        public string CurrentFile { get; set; } = "";
        public int FileIndex { get; set; }
        public int FileCount { get; set; }
        public long DownloadedBytes { get; set; }
        public long TotalBytes { get; set; }
        public bool Done { get; set; }
        public bool Failed { get; set; }
        public string ErrorMessage { get; set; } = "";
    }

    public sealed class LegacyDetectionDto
    {
        public bool ConfigExists { get; set; }
        public string ConfigPath { get; set; } = "";
        public int ConfiguredGamesCount { get; set; }
        public int ConfiguredInstalledGamesCount { get; set; }
        public int AccountBackupCount { get; set; }
        public bool HasPlaytime { get; set; }
        public bool HasCovers { get; set; }
        public string DetectedLoadPath { get; set; } = "";
        public List<string> DetectedLoadChannels { get; set; } = new();
        public bool HasEndSteam { get; set; }
        public string AlreadyImportedAtUtc { get; set; } = "";
        public bool ShouldPromptImport { get; set; }
    }

    public sealed class ImportLegacyOptions
    {
        public bool ImportConfig { get; set; } = true;
        public bool ImportAccounts { get; set; } = true;
        public bool ImportPlaytime { get; set; } = true;
        public bool ImportCovers { get; set; } = true;
        public bool ImportPayloads { get; set; } = true;
        public string CustomLoadPath { get; set; } = "";
    }

    public sealed class ImportLegacyResultDto
    {
        public int ImportedGames { get; set; }
        public int ImportedAccounts { get; set; }
        public int ImportedPayloadChannels { get; set; }
        public bool ImportedPlaytime { get; set; }
        public bool ImportedCovers { get; set; }
        public List<string> Warnings { get; set; } = new();
    }

    public sealed class UpdateMirrorOptionDto
    {
        public string Id { get; set; } = "";
        public string Name { get; set; } = "";
        public string Description { get; set; } = "";
    }

    public sealed class AppSettingsDto
    {
        public string Language { get; set; } = "zh-CN";
        public bool CloseAfterLaunch { get; set; }
        public bool HideToTrayOnLaunch { get; set; }
        public bool ShowTrayIcon { get; set; }
        public bool MinimizeToTray { get; set; }
        public bool CheckGameUpdates { get; set; }
        public bool ArchiveLauncherImages { get; set; }
        public bool ProtectBiliAccountCache { get; set; } = true;
        public bool HideToolSidebar { get; set; }
        public bool ShowGameData { get; set; } = true;
        public bool GameDataExpanded { get; set; }
        public bool UseHardLink { get; set; }
        public string AccentMode { get; set; } = "game";
        public string UpdateMirror { get; set; } = "auto";
        public List<UpdateMirrorOptionDto> UpdateMirrors { get; set; } = new();
        public bool EnableVideoBackground { get; set; } = true;
        public bool LowResourceMode { get; set; }
        public bool RequireAdminOnStartup { get; set; }
        public bool PayloadOnboardingDismissed { get; set; }
        public Dictionary<string, string> CustomVideoBgPaths { get; set; } = new();
        public string SelectedIconName { get; set; } = "";
        public bool IsElevated { get; set; }
        public string AppVersion { get; set; } = "";
        public string ConfigDir { get; set; } = "";
        public string PayloadDir { get; set; } = "";
        public string LogsDir { get; set; } = "";
    }

    public sealed class SignProviderStateDto
    {
        public string Provider { get; set; } = ""; // "skyland" | "skport"
        public int TokenCount { get; set; }
        public List<string> MaskedTokens { get; set; } = new();
        public bool SignEnabled { get; set; }
        public bool StartupSignEnabled { get; set; }
        public string LastAutoSignDate { get; set; } = "";
        public List<string> Logs { get; set; } = new();
    }

    public sealed class SkylandQrLoginDto
    {
        public string ScanId { get; set; } = "";
        public string ScanUrl { get; set; } = "";
    }

    public sealed class SkylandQrPollDto
    {
        public int Status { get; set; }
        public string Message { get; set; } = "";
        public bool Completed { get; set; }
        public bool Expired { get; set; }
        public SignProviderStateDto State { get; set; }
    }

    public sealed class SignRunResultDto
    {
        public bool Success { get; set; }
        public int Succeeded { get; set; }
        public int Failed { get; set; }
        public List<string> Messages { get; set; } = new();
        public SignProviderStateDto State { get; set; }
    }

    public sealed class SignProgressEvent
    {
        public string Provider { get; set; } = "";
        public string Message { get; set; } = "";
        public bool Done { get; set; }
        public bool Success { get; set; }
    }

    public sealed class DashboardRoleSummaryDto
    {
        public string Uid { get; set; } = "";
        public string Nickname { get; set; } = "";
    }

    public sealed class DashboardMetricDto
    {
        public string IconName { get; set; } = "";
        public string IconUrl { get; set; } = "";
        public string Label { get; set; } = "";
        public string Current { get; set; } = "";
        public string Total { get; set; } = "";
        public double? RatioPercent { get; set; }
        public string RawText { get; set; } = "";
    }

    public sealed class GameDashboardDto
    {
        public string IconName { get; set; } = "";
        public bool SupportsGameData { get; set; }
        public bool Visible { get; set; } = true;
        public bool Expanded { get; set; }
        public string WeeklyPlaytime { get; set; } = "";
        public string TotalPlaytime { get; set; } = "";
        public string PlaytimeSummary { get; set; } = "";
        public bool HasData { get; set; }
        public bool Loading { get; set; }
        public string PlayerName { get; set; } = "";
        public string PlayerLevel { get; set; } = "";
        public string SelectedUid { get; set; } = "";
        public int SelectedIndex { get; set; }
        public int RoleCount { get; set; }
        public List<DashboardRoleSummaryDto> Roles { get; set; } = new();
        public List<DashboardMetricDto> Metrics { get; set; } = new();
        public string StatusMessage { get; set; } = "";
        public string EmptyMessage { get; set; } = "";
        public string Disclaimer { get; set; } = "";
        public bool NeedsSkylandLogin { get; set; }
    }
}
