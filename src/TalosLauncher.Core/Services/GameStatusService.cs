using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;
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
        private static readonly object StatusPublishLock = new();
        private static readonly ConditionalWeakTable<ActiveGameUpdate, UpdateOverlay> UpdateOverlays = new();

        private sealed record UpdateOverlay(double Percent, long Downloaded, long Total, double Speed, string Stage);

        private static CancellationTokenSource _monitorCts;
        private static Func<string> _selectedIconProvider;

        public static event Action<GameStatusDto> StatusChanged;
        internal static event Action GameActivityChanged;
        internal static bool AnyGameRunning => StatusCache.Any(entry => entry.Value.IsRunning);

        internal static void ForgetChannel(string iconName)
        {
            lock (StatusPublishLock)
            {
                if (StatusCache.TryRemove(iconName, out var previous) && previous.IsRunning)
                    GameActivityChanged?.Invoke();
            }
        }

        public static GameStatusDto GetCachedStatus(string iconName) => GetCachedStatus(iconName, ConfigHelper.Load());

        internal static GameStatusDto GetCachedStatus(string iconName, AppConfig cfg)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, canonical, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";
            var isEndfield = (channel?.Family ?? GameFamily.Endfield) == GameFamily.Endfield;
            var gameId = channel?.GameId ?? (isEndfield ? "Endfield" : "Arknights");
            var playtimeText = GamePlaytime.GetText(gameId);

            var (isRunning, canStop) = GetGameProcessState(cfg, channel, path);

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

            if (StatusCache.TryGetValue(canonical, out var cachedDto) &&
                (string.IsNullOrWhiteSpace(path) && string.IsNullOrWhiteSpace(cachedDto.InstallPath) ||
                 SharedRootManager.PathsEqual(path, cachedDto.InstallPath)))
            {
                var updated = CloneWithLiveRuntime(cachedDto, path, isRunning, canStop, playtimeText, shared);
                updated.PreloadCompleted = updated.HasPreload &&
                    IsPreloadCompletedForPath(cfg.GameStatusCache.Values, path, updated.PreloadVersion);
                return updated;
            }

            cfg.GameStatusCache.TryGetValue(canonical, out var persisted);
            if (persisted != null && !SharedRootManager.PathsEqual(persisted.InstallPath, path))
                persisted = null;
            var exeName = isEndfield ? "Endfield.exe" : "Arknights.exe";
            var exeExists = !string.IsNullOrWhiteSpace(path) && File.Exists(Path.Combine(path, exeName));

            string state;
            if (isRunning) state = "running";
            else if (shared?.Mode == SharedRootMode.Conflict) state = "conflict";
            else if (channel?.SupportsGameManagement != true)
                state = exeExists ? "ready" : "unknown";
            else if (persisted != null)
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
                PreloadCompleted = persisted?.HasPreload == true &&
                    IsPreloadCompletedForPath(cfg.GameStatusCache.Values, path, persisted.PreloadVersion),
                IsRunning = isRunning,
                CanStop = canStop,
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

            ApplyLiveOperationState(dto);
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
                var emptyDto = GetCachedStatus(canonical, cfg);
                return Publish(emptyDto);
            }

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

                var (running, stoppable) = GetGameProcessState(ConfigHelper.Load(), channel, path);
                var exeExists = File.Exists(Path.Combine(path, isEndfield ? "Endfield.exe" : "Arknights.exe"));
                var dto = new GameStatusDto
                {
                    IconName = canonical,
                    State = running ? "running" : (shared?.Mode == SharedRootMode.Conflict ? "conflict" : (exeExists ? "ready" : "unknown")),
                    IsInstalled = exeExists,
                    IsRunning = running,
                    CanStop = stoppable,
                    LocalVersion = SharedRootManager.ReadInstalledVersion(path),
                    InstallPath = path,
                    SharedRootMode = shared?.Mode.ToString() ?? "Independent",
                    DetectedBaseChannel = shared?.Base?.Channel ?? shared?.State?.BaseChannel ?? "",
                    IsSharedRoot = shared?.Mode == SharedRootMode.Shared,
                    SharedChannels = shared?.ConfiguredChannels?.Select(c => c.Channel).ToList() ?? new List<string>(),
                    PlaytimeText = playtimeText
                };
                return Publish(dto);
            }

            if (GameRepairManager.IsRepairing(path) || GameUpdateManager.GetState(path, out var paused) != null || paused)
            {
                var operationDto = GetCachedStatus(canonical);
                return Publish(operationDto);
            }

            try
            {
                var updateGeneration = GameUpdateManager.GetGeneration(path);
                var operationTarget = await Task.Run(() =>
                    SharedRootManager.ResolveMaintenanceTarget(canonical, path, allowUninstalledTarget: true), ct)
                    .ConfigureAwait(false);
                var effectiveIconName = operationTarget.EffectiveIconName;

                var status = await Task.Run(async () =>
                {
                    using var svc = new EndfieldService(effectiveIconName);
                    return await svc.CheckStatusAsync(path, ct).ConfigureAwait(false);
                }, ct).ConfigureAwait(false);

                if (status == null || updateGeneration != GameUpdateManager.GetGeneration(path) || GameUpdateManager.Find(path) != null)
                {
                    var fallback = GetCachedStatus(canonical);
                    return Publish(fallback);
                }

                var hasUpdate = status.HasUpdate;
                var hasPreload = status.IsInstalled && !hasUpdate && status.HasPreload;
                var preloadVersion = status.PreloadVersion ?? "";
                var preloadCompleted = false;

                await Task.Run(() => ConfigHelper.Update(cfgToUpdate =>
                {
                    var entryToUpdate = cfgToUpdate.Games.Find(g =>
                        string.Equals(g.IconName, canonical, StringComparison.OrdinalIgnoreCase));
                    if (entryToUpdate == null || !SharedRootManager.PathsEqual(entryToUpdate.RootPath, path) ||
                        updateGeneration != GameUpdateManager.GetGeneration(path)) return;

                    preloadCompleted = hasPreload &&
                        IsPreloadCompletedForPath(cfgToUpdate.GameStatusCache.Values, path, preloadVersion);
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
                    if (!string.IsNullOrEmpty(status.LocalVersion))
                        entryToUpdate.LocalVersion = status.LocalVersion;
                }), ct).ConfigureAwait(false);

                var shared = operationTarget.SharedRoot;
                var (isRunning, canStop) = GetGameProcessState(ConfigHelper.Load(), channel, path);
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
                    CanStop = canStop,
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

                return Publish(dto, updateGeneration: updateGeneration);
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
                return Publish(fallback);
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
            _selectedIconProvider = null;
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
            Publish(current, operationOverlay: true);
        }

        internal static void PublishUpdateProgress(
            ActiveGameUpdate update, double percent, long downloaded, long total, double speed, string stage,
            GameUpdateProgress sample = null)
        {
            lock (StatusPublishLock)
            {
                if (!ReferenceEquals(GameUpdateManager.Find(update.InstallPath), update)) return;
                if (sample != null && !ReferenceEquals(update.LastProgress, sample)) return;
                UpdateOverlays.AddOrUpdate(update, new UpdateOverlay(percent, downloaded, total, speed, stage));
                var cfg = ConfigHelper.Load();
                foreach (var iconName in GetConfiguredChannelsAtPath(cfg, update.InstallPath))
                    Publish(GetCachedStatus(iconName, cfg), operationOverlay: true);
            }
        }

        internal static void PublishPathStatuses(string path)
        {
            lock (StatusPublishLock)
            {
                var cfg = ConfigHelper.Load();
                foreach (var iconName in GetConfiguredChannelsAtPath(cfg, path))
                    Publish(GetCachedStatus(iconName, cfg), operationOverlay: true);
            }
        }

        internal static Task RefreshPathStatusesAsync(string path) =>
            Task.WhenAll(GetConfiguredChannelsAtPath(ConfigHelper.Load(), path).Select(iconName => RefreshStatusAsync(iconName)));

        private static IEnumerable<string> GetConfiguredChannelsAtPath(AppConfig cfg, string path) => cfg.Games
            .Where(entry => entry != null && SharedRootManager.PathsEqual(entry.RootPath, path))
            .Select(entry => entry.IconName)
            .Distinct(StringComparer.OrdinalIgnoreCase);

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

        private static (bool IsRunning, bool CanStop) GetGameProcessState(
            AppConfig cfg, GameChannelDefinition channel, string path)
        {
            if (string.IsNullOrWhiteSpace(path)) return (false, false);
            var launchDir = GetExpectedGameLaunchDirectory(channel?.IconName, path, cfg);
            using var process = GameLauncher.FindRunningGameProcess(
                launchDir, channel?.Family != GameFamily.Arknights);
            if (process == null) return (false, false);
            try
            {
                return (true, channel != null && IsStopTarget(cfg, channel, path, launchDir, process));
            }
            catch (Exception ex) when (ex is IOException or ArgumentException or InvalidOperationException or Win32Exception or UnauthorizedAccessException)
            {
                return (true, false);
            }
        }

        internal static bool IsStopTarget(
            AppConfig cfg, GameChannelDefinition channel, string rootPath, string launchDir,
            Process process, bool verifySharedBase = false)
        {
            var tracked = GameLauncher.GetTrackedGameChannel(launchDir, channel.Family == GameFamily.Endfield, process);
            if (tracked != null) return channel.Matches(tracked);

            // A channel-specific linked runtime already has a distinct executable path.
            if (!SharedRootManager.PathsEqual(launchDir, rootPath)) return true;

            var shared = SharedRootManager.Resolve(cfg, channel.IconName, rootPath, detectBaseChannel: false, out _);
            if (shared.Mode == SharedRootMode.Independent) return true;
            if (shared.Mode != SharedRootMode.Shared) return false;

            var baseChannel = verifySharedBase
                ? SharedRootManager.DetectBaseChannel(channel.GameId, channel.ClientCompatibilityGroup, rootPath)
                : shared.Base?.Channel;
            return string.Equals(channel.Channel, baseChannel, StringComparison.OrdinalIgnoreCase);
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
                        if (!hadRunning && string.IsNullOrWhiteSpace(entry.RootPath)) continue;

                        var next = GetCachedStatus(canonical, cfg);
                        if (prev == null || prev.IsRunning != next.IsRunning || prev.CanStop != next.CanStop ||
                            !string.Equals(prev.PlaytimeText, next.PlaytimeText, StringComparison.Ordinal))
                            Publish(next);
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
            bool canStop,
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
                CanStop = canStop,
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

            ApplyLiveOperationState(next);
            return next;
        }

        private static void ApplyLiveOperationState(GameStatusDto dto)
        {
            var path = dto.InstallPath;
            var update = GameUpdateManager.GetState(path, out var paused);
            dto.CanPause = false;
            if (!string.IsNullOrWhiteSpace(path) && GameRepairManager.IsRepairing(path))
            {
                dto.State = "repairing";
                return;
            }
            if (update != null)
            {
                dto.State = update.IsCancellationRequested ? "pausing" : "downloading";
                dto.CanPause = update.CanPause;
                UpdateOverlays.TryGetValue(update, out var overlay);
                dto.ProgressPercent = overlay?.Percent ?? 0;
                dto.DownloadedBytes = overlay?.Downloaded ?? 0;
                dto.TotalBytes = overlay?.Total ?? 0;
                dto.SpeedBytesPerSec = overlay?.Speed ?? 0;
                dto.OperationStage = overlay?.Stage ?? "";
                if (update.IsCancellationRequested)
                {
                    dto.OperationStage = "正在暂停下载...";
                    dto.SpeedBytesPerSec = 0;
                }
                return;
            }

            if (paused)
                dto.State = "paused";
            else if (dto.State is "downloading" or "pausing" or "paused" or "repairing")
            {
                dto.State = dto.IsRunning ? "running"
                    : dto.SharedRootMode == "Conflict" ? "conflict"
                    : dto.HasUpdate ? "hasUpdate"
                    : dto.IsInstalled ? "ready"
                    : string.IsNullOrWhiteSpace(path) ? "unknown" : "notInstalled";
            }
            dto.ProgressPercent = 0;
            dto.DownloadedBytes = 0;
            dto.TotalBytes = 0;
            dto.SpeedBytesPerSec = 0;
            dto.OperationStage = "";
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

        private static GameStatusDto Publish(GameStatusDto dto, bool operationOverlay = false, long? updateGeneration = null)
        {
            lock (StatusPublishLock)
            {
                if (!operationOverlay)
                {
                    var cfg = ConfigHelper.Load();
                    var configuredPath = cfg.Games.Find(entry =>
                        string.Equals(entry.IconName, dto.IconName, StringComparison.OrdinalIgnoreCase))?.RootPath ?? "";
                    if ((!string.IsNullOrWhiteSpace(configuredPath) || !string.IsNullOrWhiteSpace(dto.InstallPath)) &&
                        !SharedRootManager.PathsEqual(configuredPath, dto.InstallPath))
                    {
                        dto = GetCachedStatus(dto.IconName, cfg);
                    }
                    if ((updateGeneration.HasValue && updateGeneration != GameUpdateManager.GetGeneration(dto.InstallPath)) ||
                        GameUpdateManager.Find(dto.InstallPath) != null ||
                        (!string.IsNullOrWhiteSpace(dto.InstallPath) && GameRepairManager.IsRepairing(dto.InstallPath)))
                    {
                        // A refresh that started before an operation must not replace its progress.
                        dto = GetCachedStatus(dto.IconName, cfg);
                    }
                    dto.PreloadCompleted = dto.HasPreload &&
                        IsPreloadCompletedForPath(cfg.GameStatusCache.Values, dto.InstallPath, dto.PreloadVersion);
                }
                ApplyLiveOperationState(dto);
                var wasRunning = StatusCache.TryGetValue(dto.IconName, out var previous) && previous.IsRunning;
                StatusCache[dto.IconName] = dto;
                StatusChanged?.Invoke(dto);
                if (wasRunning != dto.IsRunning)
                    GameActivityChanged?.Invoke();
                return dto;
            }
        }
    }
}
