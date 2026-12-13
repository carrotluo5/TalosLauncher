using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public static class ServerPayloadService
    {
        private static readonly object SyncLock = new();
        private static CancellationTokenSource _activeCts;
        private static readonly SemaphoreSlim Operations = new(1, 1);

        public static event Action<PayloadProgressEvent> ProgressChanged;

        public static List<ServerPayloadInfoDto> ListProfiles() => ListProfiles(ConfigHelper.Load());

        public static List<ServerPayloadInfoDto> ListProfiles(AppConfig cfg)
        {
            var autoSet = new HashSet<string>(
                cfg.ServerPayloadAutoUpdateProfiles ?? new List<string>(),
                StringComparer.OrdinalIgnoreCase);

            var list = new List<ServerPayloadInfoDto>();
            foreach (var profile in ServerPayloadUpdater.Profiles)
            {
                var ch = GameChannelCatalog.Get(profile.IconName);
                var state = ServerPayloadUpdater.GetState(profile.IconName);
                var dir = ServerPayloadUpdater.GetPayloadDirectory(profile.IconName);
                var dirExists = GameLifecycleService.HasPayloadFiles(dir);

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
                    IsCurrentVersion = dirExists && ServerPayloadUpdater.IsStateCurrentVersion(profile.IconName, state)
                });
            }

            // Include EndSteam local payload status
            var steamChannel = GameChannelCatalog.Get("SteamEndfield");
            var steamDir = ServerPayloadUpdater.GetPayloadDirectory("SteamEndfield");
            var (count, bytes) = GetSteamFileStats(steamDir);
            list.Add(new ServerPayloadInfoDto
            {
                IconName = "SteamEndfield",
                PayloadDirectoryName = "EndSteam",
                DisplayNameZh = steamChannel?.LabelZh ?? "明日方舟：终末地（Steam）",
                DisplayNameEn = steamChannel?.LabelEn ?? "Endfield (Steam)",
                Family = GameFamily.Endfield.ToString(),
                Version = count > 0 ? "本地" : "",
                FileCount = count,
                TotalBytes = bytes,
                UpdatedAtUtc = "",
                DirectoryExists = count > 0,
                AutoUpdateEnabled = false,
                SupportsOnlineUpdate = false,
                IsCurrentVersion = count > 0
            });

            return list;
        }

        private static (int Count, long Bytes) GetSteamFileStats(string directory)
        {
            if (!Directory.Exists(directory)) return (0, 0);
            try
            {
                int count = 0;
                long bytes = 0;
                var options = new EnumerationOptions
                {
                    RecurseSubdirectories = true,
                    IgnoreInaccessible = true,
                    AttributesToSkip = FileAttributes.ReparsePoint
                };
                foreach (var file in new DirectoryInfo(directory).EnumerateFiles("*", options))
                {
                    bytes += file.Length;
                    count++;
                }
                return (count, bytes);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                LogHelper.LogError(ex, "ServerPayloadService.GetSteamFileStats");
                return (0, 0);
            }
        }

        public static List<ServerPayloadInfoDto> SetAutoUpdate(string iconName, bool enabled)
        {
            if (!ServerPayloadUpdater.IsUpdateSupported(iconName))
                return ListProfiles();

            var updated = ConfigHelper.Update(cfg =>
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

            return ListProfiles(updated);
        }

        public static async Task<PayloadUpdateBatchDto> UpdateProfilesAsync(
            IReadOnlyList<string> iconNames,
            bool force = false,
            CancellationToken ct = default)
        {
            var targets = iconNames == null || iconNames.Count == 0
                ? ServerPayloadUpdater.Profiles
                : iconNames.Select(ServerPayloadUpdater.GetProfile)
                    .Where(p => p != null && ServerPayloadUpdater.IsUpdateSupported(p.IconName))
                    .DistinctBy(p => p.IconName, StringComparer.OrdinalIgnoreCase)
                    .ToList();
            if (targets.Count == 0)
                throw new InvalidOperationException("未选择支持在线更新的切服资源。");

            using var batch = CancellationTokenSource.CreateLinkedTokenSource(ct);
            AcquireOperation();
            try
            {
                lock (SyncLock) _activeCts = batch;
                var results = await UpdateTargetsAsync(targets,
                    (profile, progress, token) => ServerPayloadUpdater.UpdateAsync(profile, force, progress, token),
                    ev => ProgressChanged?.Invoke(ev), batch.Token).ConfigureAwait(false);
                return new PayloadUpdateBatchDto(ListProfiles(), results);
            }
            finally
            {
                lock (SyncLock)
                    _activeCts = null;
                Operations.Release();
            }
        }

        internal static async Task<PayloadProgressEvent> AutoUpdateAsync(ServerPayloadProfile target)
        {
            // A background update must not interrupt a user-selected batch or import.
            await Operations.WaitAsync().ConfigureAwait(false);
            try
            {
                var results = await UpdateTargetsAsync([target],
                    (profile, progress, token) => ServerPayloadUpdater.UpdateAsync(profile, false, progress, token),
                    ev => ProgressChanged?.Invoke(ev), CancellationToken.None, automatic: true).ConfigureAwait(false);
                return results[0];
            }
            finally
            {
                Operations.Release();
            }
        }

        internal static async Task<List<PayloadProgressEvent>> UpdateTargetsAsync(
            IReadOnlyList<ServerPayloadProfile> targets,
            Func<ServerPayloadProfile, IProgress<ServerPayloadUpdateProgress>, CancellationToken, Task<ServerPayloadUpdateResult>> update,
            Action<PayloadProgressEvent> publish,
            CancellationToken ct,
            bool automatic = false)
        {
            var results = new List<PayloadProgressEvent>(targets.Count);
            foreach (var profile in targets)
            {
                var progress = new ChannelProgress(profile.IconName, publish, automatic);
                var terminal = new PayloadProgressEvent { IconName = profile.IconName, Done = true };
                try
                {
                    ct.ThrowIfCancellationRequested();
                    if (automatic)
                        progress.Report(new() { Stage = ServerPayloadUpdateStage.Checking });
                    var result = await update(profile, progress, ct).ConfigureAwait(false);
                    terminal.Stage = "Completed";
                    terminal.Version = result.Version ?? "";
                    terminal.FileCount = terminal.FileIndex = result.FileCount;
                    terminal.DownloadedBytes = terminal.TotalBytes = result.DownloadedBytes;
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested)
                {
                    // Include the interrupted channel and every unstarted channel in the batch.
                    terminal.Stage = "Cancelled";
                }
                catch (Exception ex)
                {
                    LogHelper.LogError(ex, $"ServerPayloadService.Update({profile.IconName})");
                    terminal.Stage = "Failed";
                    terminal.Failed = true;
                    terminal.ErrorMessage = ex.Message;
                }

                progress.Complete(terminal);
                results.Add(terminal);
            }
            return results;
        }

        // Progress<T> posts callbacks asynchronously. Deliver in order so queued reports
        // cannot replace the terminal event or a subsequent retry's progress.
        private sealed class ChannelProgress(string iconName, Action<PayloadProgressEvent> publish, bool automatic)
            : IProgress<ServerPayloadUpdateProgress>
        {
            private readonly object _gate = new();
            private bool _done;
            private bool _checking;

            public void Report(ServerPayloadUpdateProgress p)
            {
                lock (_gate)
                {
                    if (_done || p.Stage == ServerPayloadUpdateStage.Completed) return;
                    if (p.Stage == ServerPayloadUpdateStage.Checking && _checking) return;
                    _checking = p.Stage == ServerPayloadUpdateStage.Checking;
                    publish(new PayloadProgressEvent
                    {
                        IconName = iconName,
                        Automatic = automatic,
                        Stage = p.Stage.ToString(),
                        Version = p.Version ?? "",
                        CurrentFile = p.CurrentFile ?? "",
                        FileIndex = p.FileIndex,
                        FileCount = p.FileCount,
                        DownloadedBytes = p.DownloadedBytes,
                        TotalBytes = p.TotalBytes
                    });
                }
            }

            public void Complete(PayloadProgressEvent terminal)
            {
                lock (_gate)
                {
                    _done = true;
                    terminal.Automatic = automatic;
                    publish(terminal);
                }
            }
        }

        public static void CancelUpdate()
        {
            lock (SyncLock)
            {
                _activeCts?.Cancel();
            }
        }

        public static int ImportFromDirectory(
            string sourceLoadDir,
            List<string> warnings = null,
            CancellationToken ct = default)
        {
            AcquireOperation();
            try
            {
                return XelMigrationService.ImportPayloadDirectory(sourceLoadDir, warnings ?? new List<string>(), ct);
            }
            finally
            {
                Operations.Release();
            }
        }

        private static void AcquireOperation()
        {
            if (!Operations.Wait(0))
                throw new InvalidOperationException("切服资源正在更新或导入，请等待当前任务结束。");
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
