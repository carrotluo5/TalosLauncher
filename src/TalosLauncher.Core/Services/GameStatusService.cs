using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Hi3Helper.Plugin.Core.Management;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public static class GameStatusService
    {
        private static readonly ConcurrentDictionary<string, GameStatusDto> StatusCache =
            new(StringComparer.OrdinalIgnoreCase);

        private static CancellationTokenSource _monitorCts;
        private static Func<string> _selectedIconProvider;

        public static event Action<GameStatusDto> StatusChanged;

        public static GameStatusDto GetCachedStatus(string iconName)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, canonical, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";
            var isEndfield = (channel?.Family ?? GameFamily.Endfield) == GameFamily.Endfield;
            var gameId = channel?.GameId ?? (isEndfield ? "Endfield" : "Arknights");
            var playtimeText = GamePlaytime.GetText(gameId);

            bool isRunning = false;
            if (!string.IsNullOrWhiteSpace(path))
            {
                var launchDir = GetExpectedGameLaunchDirectory(canonical, path, cfg);
                isRunning = GameLauncher.IsGameRunningFromDirectory(launchDir, isEndfield);
            }

            SharedRootResolution shared = null;
            if (!string.IsNullOrWhiteSpace(path))
            {
                try
                {
                    shared = SharedRootManager.Resolve(cfg, canonical, path, detectBaseChannel: false, out _);
                }
                catch
                {
                    // Ignore resolution error in fast cached path.
                }
            }

            if (StatusCache.TryGetValue(canonical, out var cachedDto))
            {
                var updated = CloneWithLiveRuntime(cachedDto, path, isRunning, playtimeText, shared);
                StatusCache[canonical] = updated;
                return updated;
            }

            cfg.GameStatusCache.TryGetValue(canonical, out var persisted);
            var exeName = isEndfield ? "Endfield.exe" : "Arknights.exe";
            var exeExists = !string.IsNullOrWhiteSpace(path) && File.Exists(Path.Combine(path, exeName));

            string state;
            if (isRunning) state = "running";
            else if (!string.IsNullOrWhiteSpace(path) && GameRepairManager.IsRepairing(path)) state = "repairing";
            else if (shared?.Mode == SharedRootMode.Conflict) state = "conflict";
            else if (!string.IsNullOrWhiteSpace(path) && GameUpdateManager.Find(path) is { } activeUpd)
                state = activeUpd.IsCancellationRequested ? "paused" : "downloading";
            else if (!string.IsNullOrWhiteSpace(path) && GameUpdateManager.IsPaused(path)) state = "paused";
            else if (channel?.SupportsGameManagement != true)
                state = exeExists ? "ready" : "unknown";
            else if (persisted != null && SharedRootManager.PathsEqual(persisted.InstallPath, path))
            {
                state = !persisted.IsInstalled ? "notInstalled"
                    : persisted.HasUpdate ? "hasUpdate"
                    : "ready";
            }
            else
            {
                state = exeExists ? "ready" : (string.IsNullOrWhiteSpace(path) ? "unknown" : "notInstalled");
            }

            var dto = new GameStatusDto
            {
                IconName = canonical,
                State = state,
                IsInstalled = persisted?.IsInstalled ?? exeExists,
                HasUpdate = persisted?.HasUpdate ?? false,
                HasPreload = persisted?.HasPreload ?? false,
                PreloadCompleted = persisted?.PreloadCompleted ?? false,
                IsRunning = isRunning,
                LocalVersion = persisted?.LocalVersion ?? entry?.LocalVersion ?? "",
                RemoteVersion = persisted?.RemoteVersion ?? "",
                PreloadVersion = persisted?.PreloadVersion ?? "",
                InstallPath = path,
                SharedRootMode = shared?.Mode.ToString() ?? "Independent",
                DetectedBaseChannel = shared?.Base?.Channel ?? shared?.State?.BaseChannel ?? "",
                IsSharedRoot = shared?.Mode == SharedRootMode.Shared,
                SharedChannels = shared?.ConfiguredChannels?.Select(c => c.Channel).ToList() ?? new List<string>(),
                PlaytimeText = playtimeText
            };

            StatusCache[canonical] = dto;
            return dto;
        }

        public static async Task<GameStatusDto> RefreshStatusAsync(string iconName, CancellationToken ct = default)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, canonical, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";
            var isEndfield = (channel?.Family ?? GameFamily.Endfield) == GameFamily.Endfield;
            var gameId = channel?.GameId ?? (isEndfield ? "Endfield" : "Arknights");
            var playtimeText = GamePlaytime.GetText(gameId);

            if (string.IsNullOrWhiteSpace(path))
            {
                var emptyDto = GetCachedStatus(canonical);
                Publish(emptyDto);
                return emptyDto;
            }

            bool isRunning = await Task.Run(() =>
            {
                var launchDir = GetExpectedGameLaunchDirectory(canonical, path, ConfigHelper.Load());
                return GameLauncher.IsGameRunningFromDirectory(launchDir, isEndfield);
            }, ct).ConfigureAwait(false);

            if (channel?.SupportsGameManagement != true)
            {
                SharedRootResolution shared = null;
                try
                {
                    shared = await Task.Run(() =>
                        SharedRootManager.ResolveAndPersist(canonical, path, detectBaseChannel: true), ct)
                        .ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    LogHelper.LogError(ex, $"ResolveNonManagedStatus({canonical})");
                }

                var exeExists = File.Exists(Path.Combine(path, isEndfield ? "Endfield.exe" : "Arknights.exe"));
                var dto = new GameStatusDto
                {
                    IconName = canonical,
                    State = isRunning ? "running" : (shared?.Mode == SharedRootMode.Conflict ? "conflict" : (exeExists ? "ready" : "unknown")),
                    IsInstalled = exeExists,
                    IsRunning = isRunning,
                    LocalVersion = SharedRootManager.ReadInstalledVersion(path),
                    InstallPath = path,
                    SharedRootMode = shared?.Mode.ToString() ?? "Independent",
                    DetectedBaseChannel = shared?.Base?.Channel ?? shared?.State?.BaseChannel ?? "",
                    IsSharedRoot = shared?.Mode == SharedRootMode.Shared,
                    SharedChannels = shared?.ConfiguredChannels?.Select(c => c.Channel).ToList() ?? new List<string>(),
                    PlaytimeText = playtimeText
                };
                Publish(dto);
                return dto;
            }

            if (GameRepairManager.IsRepairing(path))
            {
                var repairingDto = GetCachedStatus(canonical);
                repairingDto.State = "repairing";
                repairingDto.IsRunning = isRunning;
                Publish(repairingDto);
                return repairingDto;
            }

            if (GameUpdateManager.Find(path) is { } activeUpdate)
            {
                var dlDto = GetCachedStatus(canonical);
                dlDto.State = activeUpdate.IsCancellationRequested ? "paused" : "downloading";
                dlDto.CanPause = activeUpdate.CanPause;
                dlDto.IsRunning = isRunning;
                Publish(dlDto);
                return dlDto;
            }

            if (GameUpdateManager.IsPaused(path))
            {
                var pausedDto = GetCachedStatus(canonical);
                pausedDto.State = "paused";
                pausedDto.IsRunning = isRunning;
                Publish(pausedDto);
                return pausedDto;
            }

            try
            {
                var operationTarget = await Task.Run(() =>
                    SharedRootManager.ResolveMaintenanceTarget(canonical, path, allowUninstalledTarget: true), ct)
                    .ConfigureAwait(false);
                var effectiveIconName = operationTarget.EffectiveIconName;

                var status = await Task.Run(async () =>
                {
                    using var svc = new EndfieldService(effectiveIconName);
                    return await svc.CheckStatusAsync(path, ct).ConfigureAwait(false);
                }, ct).ConfigureAwait(false);

                if (status == null)
                {
                    var fallback = GetCachedStatus(canonical);
                    Publish(fallback);
                    return fallback;
                }

                var hasUpdate = status.HasUpdate;
                var hasPreload = status.IsInstalled && !hasUpdate && status.HasPreload;
                var preloadVersion = status.PreloadVersion ?? "";
                var latestCfg = ConfigHelper.Load();
                var preloadCompleted = hasPreload &&
                    IsPreloadCompletedForPath(latestCfg.GameStatusCache.Values, path, preloadVersion);

                await Task.Run(() => ConfigHelper.Update(cfgToUpdate =>
                {
                    cfgToUpdate.GameStatusCache[canonical] = new CachedGameStatus
                    {
                        IsInstalled = status.IsInstalled,
                        HasUpdate = hasUpdate,
                        HasPreload = hasPreload,
                        PreloadCompleted = preloadCompleted,
                        LocalVersion = status.LocalVersion ?? "",
                        RemoteVersion = status.RemoteVersion ?? "",
                        PreloadVersion = preloadVersion,
                        InstallPath = path
                    };
                    var entryToUpdate = cfgToUpdate.Games.Find(g =>
                        string.Equals(g.IconName, canonical, StringComparison.OrdinalIgnoreCase));
                    if (entryToUpdate != null && !string.IsNullOrEmpty(status.LocalVersion))
                        entryToUpdate.LocalVersion = status.LocalVersion;
                }), ct).ConfigureAwait(false);

                var shared = operationTarget.SharedRoot;
                var state = isRunning ? "running"
                    : shared?.Mode == SharedRootMode.Conflict ? "conflict"
                    : !status.IsInstalled ? "notInstalled"
                    : hasUpdate ? "hasUpdate"
                    : "ready";

                var dto = new GameStatusDto
                {
                    IconName = canonical,
                    State = state,
                    IsInstalled = status.IsInstalled,
                    HasUpdate = hasUpdate,
                    HasPreload = hasPreload,
                    PreloadCompleted = preloadCompleted,
                    IsRunning = isRunning,
                    LocalVersion = status.LocalVersion ?? "",
                    RemoteVersion = status.RemoteVersion ?? "",
                    PreloadVersion = preloadVersion,
                    InstallPath = path,
                    SharedRootMode = shared?.Mode.ToString() ?? "Independent",
                    DetectedBaseChannel = shared?.Base?.Channel ?? shared?.State?.BaseChannel ?? "",
                    IsSharedRoot = shared?.Mode == SharedRootMode.Shared,
                    SharedChannels = shared?.ConfiguredChannels?.Select(c => c.Channel).ToList() ?? new List<string>(),
                    PlaytimeText = playtimeText
                };

                Publish(dto);
                return dto;
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"GameStatusService.RefreshStatusAsync({canonical})");
                var fallback = GetCachedStatus(canonical);
                fallback.ErrorMessage = ex.Message;
                Publish(fallback);
                return fallback;
            }
        }

        public static void StartMonitor(Func<string> selectedIconProvider)
        {
            _selectedIconProvider = selectedIconProvider;
            if (_monitorCts != null) return;
            _monitorCts = new CancellationTokenSource();
            _ = MonitorLoopAsync(_monitorCts.Token);
        }

        public static void StopMonitor()
        {
            _monitorCts?.Cancel();
            _monitorCts?.Dispose();
            _monitorCts = null;
        }

        internal static void PublishOperationOverlay(
            string iconName,
            string state,
            double progressPercent,
            long downloaded,
            long total,
            double speedBytesPerSec,
            string operationStage,
            bool canPause)
        {
            var current = GetCachedStatus(iconName);
            current.State = state;
            current.ProgressPercent = progressPercent;
            current.DownloadedBytes = downloaded;
            current.TotalBytes = total;
            current.SpeedBytesPerSec = speedBytesPerSec;
            current.OperationStage = operationStage ?? "";
            current.CanPause = canPause;
            Publish(current);
        }

        internal static string GetExpectedGameLaunchDirectory(string iconName, string rootPath, AppConfig cfg)
        {
            if (string.IsNullOrWhiteSpace(rootPath)) return rootPath;
            try
            {
                if (cfg == null || !cfg.UseHardLink) return rootPath;
                var resolution = SharedRootManager.Resolve(
                    cfg, iconName, rootPath, detectBaseChannel: false, out _);
                if (resolution.ConfiguredChannels.Any(ch => !ch.SupportsGameManagement) ||
                    resolution.Mode != SharedRootMode.Shared ||
                    resolution.Base == null ||
                    resolution.Target == null ||
                    string.Equals(resolution.Base.Channel, resolution.Target.Channel, StringComparison.OrdinalIgnoreCase))
                {
                    return rootPath;
                }

                return LinkedRuntimeService.GetRuntimePath(
                    resolution.GameId,
                    resolution.RootPath,
                    resolution.Target.Channel);
            }
            catch
            {
                return rootPath;
            }
        }

        private static async Task MonitorLoopAsync(CancellationToken ct)
        {
            while (!ct.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(2000, ct).ConfigureAwait(false);
                    var cfg = ConfigHelper.Load();
                    var selected = _selectedIconProvider?.Invoke();

                    foreach (var entry in cfg.Games ?? Enumerable.Empty<GameEntry>())
                    {
                        ct.ThrowIfCancellationRequested();
                        if (entry == null || string.IsNullOrWhiteSpace(entry.IconName)) continue;

                        var channel = GameChannelCatalog.Get(entry.IconName);
                        var canonical = channel?.IconName ?? entry.IconName;
                        var isSelected = string.Equals(canonical, selected, StringComparison.OrdinalIgnoreCase);
                        var hadRunning = StatusCache.TryGetValue(canonical, out var prev) && prev.IsRunning;

                        if (!isSelected && !hadRunning) continue;
                        if (string.IsNullOrWhiteSpace(entry.RootPath)) continue;

                        var isEndfield = (channel?.Family ?? GameFamily.Endfield) == GameFamily.Endfield;
                        var launchDir = GetExpectedGameLaunchDirectory(canonical, entry.RootPath, cfg);
                        var running = GameLauncher.IsGameRunningFromDirectory(launchDir, isEndfield);
                        var playtimeText = GamePlaytime.GetText(channel?.GameId ?? (isEndfield ? "Endfield" : "Arknights"));

                        if (prev == null || prev.IsRunning != running || !string.Equals(prev.PlaytimeText, playtimeText, StringComparison.Ordinal))
                        {
                            var next = GetCachedStatus(canonical);
                            next.IsRunning = running;
                            next.PlaytimeText = playtimeText;
                            if (running)
                            {
                                next.State = "running";
                            }
                            else if (next.State == "running")
                            {
                                next.State = next.HasUpdate ? "hasUpdate" : (next.IsInstalled ? "ready" : "unknown");
                            }
                            Publish(next);
                        }
                    }
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch
                {
                    // Keep monitor loop resilient.
                }
            }
        }

        private static GameStatusDto CloneWithLiveRuntime(
            GameStatusDto src,
            string path,
            bool isRunning,
            string playtimeText,
            SharedRootResolution shared)
        {
            var next = new GameStatusDto
            {
                IconName = src.IconName,
                State = src.State,
                IsInstalled = src.IsInstalled,
                HasUpdate = src.HasUpdate,
                HasPreload = src.HasPreload,
                PreloadCompleted = src.PreloadCompleted,
                IsRunning = isRunning,
                CanPause = src.CanPause,
                LocalVersion = src.LocalVersion,
                RemoteVersion = src.RemoteVersion,
                PreloadVersion = src.PreloadVersion,
                InstallPath = path,
                SharedRootMode = shared?.Mode.ToString() ?? src.SharedRootMode,
                DetectedBaseChannel = shared?.Base?.Channel ?? shared?.State?.BaseChannel ?? src.DetectedBaseChannel,
                IsSharedRoot = shared?.Mode == SharedRootMode.Shared,
                SharedChannels = shared?.ConfiguredChannels?.Select(c => c.Channel).ToList() ?? src.SharedChannels,
                PlaytimeText = playtimeText,
                ProgressPercent = src.ProgressPercent,
                DownloadedBytes = src.DownloadedBytes,
                TotalBytes = src.TotalBytes,
                SpeedBytesPerSec = src.SpeedBytesPerSec,
                OperationStage = src.OperationStage,
                ErrorMessage = src.ErrorMessage
            };

            if (isRunning) next.State = "running";
            else if (next.State == "running")
                next.State = next.HasUpdate ? "hasUpdate" : (next.IsInstalled ? "ready" : "unknown");

            if (!string.IsNullOrWhiteSpace(path))
            {
                if (GameRepairManager.IsRepairing(path)) next.State = "repairing";
                else if (GameUpdateManager.Find(path) is { } upd)
                {
                    next.State = upd.IsCancellationRequested ? "paused" : "downloading";
                    next.CanPause = upd.CanPause;
                }
                else if (GameUpdateManager.IsPaused(path)) next.State = "paused";
            }

            return next;
        }

        private static bool IsPreloadCompletedForPath(
            IEnumerable<CachedGameStatus> entries,
            string installPath,
            string preloadVersion)
        {
            if (entries == null || string.IsNullOrWhiteSpace(installPath) || string.IsNullOrWhiteSpace(preloadVersion))
                return false;

            return entries.Any(item =>
                item != null &&
                item.PreloadCompleted &&
                SharedRootManager.PathsEqual(item.InstallPath, installPath) &&
                string.Equals(item.PreloadVersion ?? "", preloadVersion, StringComparison.OrdinalIgnoreCase));
        }

        private static void Publish(GameStatusDto dto)
        {
            if (dto == null) return;
            StatusCache[dto.IconName] = dto;
            StatusChanged?.Invoke(dto);
        }
    }
}
