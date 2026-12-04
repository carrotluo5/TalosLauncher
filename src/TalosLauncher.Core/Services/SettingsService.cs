using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services
{
    public sealed class UpdateSettingsRequest
    {
        public string Language { get; set; }
        public bool? CloseAfterLaunch { get; set; }
        public bool? HideToTrayOnLaunch { get; set; }
        public bool? ShowTrayIcon { get; set; }
        public bool? MinimizeToTray { get; set; }
        public bool? CheckGameUpdates { get; set; }
        public bool? ArchiveLauncherImages { get; set; }
        public bool? HideToolSidebar { get; set; }
        public bool? ShowGameData { get; set; }
        public bool? GameDataExpanded { get; set; }
        public bool? UseHardLink { get; set; }
        public string AccentMode { get; set; }
        public bool? EnableVideoBackground { get; set; }
        public bool? RequireAdminOnStartup { get; set; }
        public bool? PayloadOnboardingDismissed { get; set; }
        public string SelectedIconName { get; set; }
    }

    public static class SettingsService
    {
        public static AppSettingsDto GetSettings(bool isElevated)
        {
            var cfg = ConfigHelper.Load();
            var prefs = TalosUiPreferences.Load();

            var lang = !string.IsNullOrWhiteSpace(cfg.Language)
                ? cfg.Language
                : AntdUI.Localization.CurrentLanguage;

            return new AppSettingsDto
            {
                Language = string.IsNullOrWhiteSpace(lang) ? "zh-CN" : lang,
                CloseAfterLaunch = cfg.CloseAfterLaunch,
                HideToTrayOnLaunch = cfg.HideToTrayOnLaunch,
                ShowTrayIcon = cfg.ShowTrayIcon,
                MinimizeToTray = cfg.MinimizeToTray,
                CheckGameUpdates = cfg.CheckGameUpdates,
                ArchiveLauncherImages = cfg.ArchiveLauncherImages,
                HideToolSidebar = cfg.HideToolSidebar,
                ShowGameData = cfg.ShowGameData,
                GameDataExpanded = cfg.GameDataExpanded,
                UseHardLink = cfg.UseHardLink,
                AccentMode = prefs.AccentMode ?? "game",
                EnableVideoBackground = prefs.EnableVideoBackground,
                RequireAdminOnStartup = prefs.RequireAdminOnStartup,
                PayloadOnboardingDismissed = prefs.PayloadOnboardingDismissed,
                CustomVideoBgPaths = new Dictionary<string, string>(
                    prefs.CustomVideoBgPaths ?? new Dictionary<string, string>(),
                    StringComparer.OrdinalIgnoreCase),
                SelectedIconName = prefs.SelectedIconName ?? "",
                IsElevated = isElevated,
                AppVersion = typeof(SettingsService).Assembly.GetName().Version.ToString(3),
                ConfigDir = LauncherPaths.DefaultConfigDir,
                PayloadDir = LauncherPaths.PayloadRootDir,
                LogsDir = LauncherPaths.LogsDir
            };
        }

        public static AppSettingsDto UpdateSettings(UpdateSettingsRequest req, bool isElevated)
        {
            req ??= new UpdateSettingsRequest();
            string updatedLanguage = null;

            ConfigHelper.Update(cfg =>
            {
                if (req.Language != null)
                {
                    cfg.Language = req.Language.Trim();
                    updatedLanguage = cfg.Language;
                }
                if (req.CloseAfterLaunch.HasValue) cfg.CloseAfterLaunch = req.CloseAfterLaunch.Value;
                if (req.HideToTrayOnLaunch.HasValue) cfg.HideToTrayOnLaunch = req.HideToTrayOnLaunch.Value;
                if (req.ShowTrayIcon.HasValue) cfg.ShowTrayIcon = req.ShowTrayIcon.Value;
                if (req.MinimizeToTray.HasValue) cfg.MinimizeToTray = req.MinimizeToTray.Value;
                if (req.CheckGameUpdates.HasValue) cfg.CheckGameUpdates = req.CheckGameUpdates.Value;
                if (req.ArchiveLauncherImages.HasValue) cfg.ArchiveLauncherImages = req.ArchiveLauncherImages.Value;
                if (req.HideToolSidebar.HasValue) cfg.HideToolSidebar = req.HideToolSidebar.Value;
                if (req.ShowGameData.HasValue) cfg.ShowGameData = req.ShowGameData.Value;
                if (req.GameDataExpanded.HasValue) cfg.GameDataExpanded = req.GameDataExpanded.Value;
                if (req.UseHardLink.HasValue) cfg.UseHardLink = req.UseHardLink.Value;
            });

            if (updatedLanguage != null)
                CoreBootstrap.SetLanguage(updatedLanguage);

            TalosUiPreferences.Update(prefs =>
            {
                if (!string.IsNullOrWhiteSpace(req.AccentMode))
                    prefs.AccentMode = req.AccentMode.Trim();
                if (req.EnableVideoBackground.HasValue)
                    prefs.EnableVideoBackground = req.EnableVideoBackground.Value;
                if (req.RequireAdminOnStartup.HasValue)
                    prefs.RequireAdminOnStartup = req.RequireAdminOnStartup.Value;
                if (req.PayloadOnboardingDismissed.HasValue)
                    prefs.PayloadOnboardingDismissed = req.PayloadOnboardingDismissed.Value;
                if (req.SelectedIconName != null)
                    prefs.SelectedIconName = req.SelectedIconName.Trim();
            });

            return GetSettings(isElevated);
        }

        public static string SetCustomVideoBackground(string iconName, string sourceFilePath)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            if (string.IsNullOrWhiteSpace(canonical))
                throw new ArgumentException("无效的游戏渠道标识。", nameof(iconName));

            string resultPath = "";
            if (!string.IsNullOrWhiteSpace(sourceFilePath) && File.Exists(sourceFilePath))
            {
                Directory.CreateDirectory(LauncherPaths.CustomMediaDir);
                var ext = Path.GetExtension(sourceFilePath).ToLowerInvariant();
                if (ext is not (".mp4" or ".webm"))
                    throw new InvalidOperationException("仅支持 MP4 或 WebM 格式视频。");

                var hash = Convert.ToHexString(
                    SHA256.HashData(Encoding.UTF8.GetBytes(sourceFilePath + "|" + DateTimeOffset.UtcNow.Ticks)))[..10]
                    .ToLowerInvariant();
                var destName = $"{canonical}-bg-{hash}{ext}";
                var destPath = Path.Combine(LauncherPaths.CustomMediaDir, destName);
                File.Copy(sourceFilePath, destPath, overwrite: true);
                resultPath = destPath;
            }

            string previousPath = null;
            TalosUiPreferences.Update(prefs =>
            {
                prefs.CustomVideoBgPaths ??= new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                prefs.CustomVideoBgPaths.TryGetValue(canonical, out previousPath);
                if (string.IsNullOrEmpty(resultPath))
                {
                    prefs.CustomVideoBgPaths.Remove(canonical);
                }
                else
                {
                    prefs.CustomVideoBgPaths[canonical] = resultPath;
                    prefs.EnableVideoBackground = true;
                }
            });

            if (!string.IsNullOrWhiteSpace(previousPath) &&
                !string.Equals(previousPath, resultPath, StringComparison.OrdinalIgnoreCase) &&
                previousPath.StartsWith(LauncherPaths.CustomMediaDir, StringComparison.OrdinalIgnoreCase) &&
                File.Exists(previousPath))
            {
                try { File.Delete(previousPath); }
                catch { /* ignore locked file */ }
            }

            return resultPath;
        }

        public static string GetLogsText(int maxLines = 400)
        {
            var all = LogHelper.GetAll() ?? "";
            if (string.IsNullOrEmpty(all)) return "";
            var lines = all.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None);
            if (lines.Length <= maxLines) return all;
            return string.Join(Environment.NewLine, lines.Skip(lines.Length - maxLines));
        }

        public static void OpenInExplorer(string targetPath, bool createIfMissing = false)
        {
            if (string.IsNullOrWhiteSpace(targetPath)) return;
            var full = Path.GetFullPath(targetPath);
            if (createIfMissing)
                Directory.CreateDirectory(full);
            if (!Directory.Exists(full) && !File.Exists(full))
                throw new DirectoryNotFoundException($"路径不存在: {full}");

            Process.Start(new ProcessStartInfo
            {
                FileName = full,
                UseShellExecute = true
            });
        }
    }
}
