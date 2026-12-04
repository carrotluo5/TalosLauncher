using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services
{
    public static class ServerPayloadService
    {
        private static readonly object SyncLock = new();
        private static CancellationTokenSource _activeCts;

        public static event Action<PayloadProgressEvent> ProgressChanged;

        public static List<ServerPayloadInfoDto> ListProfiles()
        {
            var cfg = ConfigHelper.Load();
            var autoSet = new HashSet<string>(
                cfg.ServerPayloadAutoUpdateProfiles ?? new List<string>(),
                StringComparer.OrdinalIgnoreCase);

            var list = new List<ServerPayloadInfoDto>();
            foreach (var profile in ServerPayloadUpdater.Profiles)
            {
                var ch = GameChannelCatalog.Get(profile.IconName);
                var state = ServerPayloadUpdater.GetState(profile.IconName);
                var dir = ServerPayloadUpdater.GetPayloadDirectory(profile.IconName);
                var dirExists = !string.IsNullOrEmpty(dir) && Directory.Exists(dir) &&
                                Directory.EnumerateFileSystemEntries(dir).Any();

                list.Add(new ServerPayloadInfoDto
                {
                    IconName = profile.IconName,
                    PayloadDirectoryName = profile.PayloadDirectoryName,
                    DisplayNameZh = ch?.LabelZh ?? profile.IconName,
                    DisplayNameEn = ch?.LabelEn ?? profile.IconName,
                    Family = profile.GameFamily.ToString(),
                    Version = state?.Version ?? "",
                    FileCount = state?.FileCount ?? 0,
                    TotalBytes = state?.TotalBytes ?? 0,
                    UpdatedAtUtc = state != null && state.UpdatedAtUtc != default
                        ? state.UpdatedAtUtc.ToString("O")
                        : "",
                    DirectoryExists = dirExists,
                    AutoUpdateEnabled = autoSet.Contains(profile.IconName),
                    SupportsOnlineUpdate = true,
                    IsCurrentVersion = ServerPayloadUpdater.IsStateCurrentVersion(profile.IconName, state)
                });
            }

            // Include EndSteam local payload status
            var steamChannel = GameChannelCatalog.Get("SteamEndfield");
            var steamDir = ServerPayloadUpdater.GetPayloadDirectory("SteamEndfield");
            var steamFiles = !string.IsNullOrEmpty(steamDir) && Directory.Exists(steamDir)
                ? Directory.GetFiles(steamDir, "*", SearchOption.AllDirectories)
                : Array.Empty<string>();
            list.Add(new ServerPayloadInfoDto
            {
                IconName = "SteamEndfield",
                PayloadDirectoryName = "EndSteam",
                DisplayNameZh = steamChannel?.LabelZh ?? "明日方舟：终末地（Steam）",
                DisplayNameEn = steamChannel?.LabelEn ?? "Endfield (Steam)",
                Family = GameFamily.Endfield.ToString(),
                Version = steamFiles.Length > 0 ? "本地" : "",
                FileCount = steamFiles.Length,
                TotalBytes = steamFiles.Sum(f => new FileInfo(f).Length),
                UpdatedAtUtc = "",
                DirectoryExists = steamFiles.Length > 0,
                AutoUpdateEnabled = false,
                SupportsOnlineUpdate = false,
                IsCurrentVersion = steamFiles.Length > 0
            });

            return list;
        }

        public static List<ServerPayloadInfoDto> SetAutoUpdate(string iconName, bool enabled)
        {
            if (!ServerPayloadUpdater.IsUpdateSupported(iconName))
                return ListProfiles();

            ConfigHelper.Update(cfg =>
            {
                cfg.ServerPayloadAutoUpdateProfiles ??= new List<string>();
                if (enabled)
                {
                    if (!cfg.ServerPayloadAutoUpdateProfiles.Contains(iconName, StringComparer.OrdinalIgnoreCase))
                        cfg.ServerPayloadAutoUpdateProfiles.Add(iconName);
                }
                else
                {
                    cfg.ServerPayloadAutoUpdateProfiles.RemoveAll(x =>
                        string.Equals(x, iconName, StringComparison.OrdinalIgnoreCase));
                }
            });

            return ListProfiles();
        }

        public static async Task<List<ServerPayloadInfoDto>> UpdateProfilesAsync(
            IReadOnlyList<string> iconNames,
            bool force = false,
            CancellationToken ct = default)
        {
            var targets = (iconNames == null || iconNames.Count == 0
                    ? ServerPayloadUpdater.Profiles.Select(p => p.IconName).ToList()
                    : iconNames.ToList())
                .Select(ServerPayloadUpdater.GetProfile)
                .Where(p => p != null && ServerPayloadUpdater.IsUpdateSupported(p.IconName))
                .ToList();

            CancellationTokenSource linkedCts;
            lock (SyncLock)
            {
                _activeCts?.Cancel();
                _activeCts?.Dispose();
                _activeCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                linkedCts = _activeCts;
            }

            try
            {
                foreach (var profile in targets)
                {
                    linkedCts.Token.ThrowIfCancellationRequested();
                    try
                    {
                        var progress = new Progress<ServerPayloadUpdateProgress>(p =>
                        {
                            ProgressChanged?.Invoke(new PayloadProgressEvent
                            {
                                IconName = profile.IconName,
                                Stage = p.Stage.ToString(),
                                Version = p.Version ?? "",
                                CurrentFile = p.CurrentFile ?? "",
                                FileIndex = p.FileIndex,
                                FileCount = p.FileCount,
                                DownloadedBytes = p.DownloadedBytes,
                                TotalBytes = p.TotalBytes,
                                Done = p.Stage == ServerPayloadUpdateStage.Completed
                            });
                        });

                        var result = await ServerPayloadUpdater.UpdateAsync(
                            profile, force, progress, linkedCts.Token).ConfigureAwait(false);

                        ProgressChanged?.Invoke(new PayloadProgressEvent
                        {
                            IconName = profile.IconName,
                            Stage = "Completed",
                            Version = result.Version ?? "",
                            FileCount = result.FileCount,
                            FileIndex = result.FileCount,
                            DownloadedBytes = result.DownloadedBytes,
                            TotalBytes = result.DownloadedBytes,
                            Done = true
                        });
                    }
                    catch (OperationCanceledException)
                    {
                        throw;
                    }
                    catch (Exception ex)
                    {
                        LogHelper.LogError(ex, $"ServerPayloadService.Update({profile.IconName})");
                        ProgressChanged?.Invoke(new PayloadProgressEvent
                        {
                            IconName = profile.IconName,
                            Stage = "Failed",
                            Done = true,
                            Failed = true,
                            ErrorMessage = ex.Message
                        });
                    }
                }
            }
            finally
            {
                lock (SyncLock)
                {
                    if (ReferenceEquals(_activeCts, linkedCts))
                    {
                        _activeCts = null;
                    }
                    linkedCts.Dispose();
                }
            }

            return ListProfiles();
        }

        public static void CancelUpdate()
        {
            lock (SyncLock)
            {
                _activeCts?.Cancel();
            }
        }

        public static int ImportFromDirectory(string sourceLoadDir)
        {
            var warnings = new List<string>();
            return XelMigrationService.ImportPayloadDirectory(sourceLoadDir, warnings);
        }

        public static bool ShouldPromptOnboarding(
            IReadOnlyList<ServerPayloadInfoDto> profiles,
            bool dismissed,
            bool migrationPromptPending)
        {
            if (dismissed || migrationPromptPending || profiles == null)
                return false;

            return profiles.Any(p => p.SupportsOnlineUpdate) &&
                   profiles.All(p => !p.DirectoryExists);
        }
    }
}
