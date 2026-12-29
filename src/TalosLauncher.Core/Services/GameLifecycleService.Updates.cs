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
    public static partial class GameLifecycleService
    {
        private static readonly ConcurrentDictionary<string, bool> PreloadRunningMap =
            new(StringComparer.OrdinalIgnoreCase);

        public static async Task StartInstallOrUpdateAsync(
            string iconName,
            Func<string, Task<string>> pickFolderAsync,
            CancellationToken ct = default)
        {
            var channel = GameChannelCatalog.Get(iconName)
                ?? throw new ArgumentException($"未知游戏渠道: {iconName}", nameof(iconName));
            var canonical = channel.IconName;
            if (!channel.SupportsGameManagement)
                throw new NotSupportedException("该渠道不支持直接下载或更新。");

            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, canonical, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";

            if (string.IsNullOrWhiteSpace(path))
            {
                if (pickFolderAsync == null)
                    throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.SelectInstallDir"));

                path = await pickFolderAsync(Localizer.GetRequiredString("App.Game.SelectInstallDir")).ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(path)) return;
                GameCatalogService.UpdateGameSettings(canonical, rootPath: path);
            }

            LinkedClientPolicy.ThrowIfSharedClient(canonical, path);

            ActiveGameUpdate update;
            while (true)
            {
                ct.ThrowIfCancellationRequested();
                update = GameUpdateManager.StartOrAttach(canonical, path, out var started);
                if (started) break;
                var waitThenResume = update.IsCancellationRequested;
                try
                {
                    await update.Task.WaitAsync(ct).ConfigureAwait(false);
                }
                catch (Exception ex) when (!ct.IsCancellationRequested && (waitThenResume || IsCancellation(ex)))
                {
                    // The original request reports the outcome of the previous task.
                }
                if (!waitThenResume) return;
            }

            GameStatusService.PublishUpdateProgress(update, 0, 0, 0, 0,
                Localizer.GetRequiredString("App.Game.Install.Init"));

            var speedLock = new object();
            long speedBaseBytes = 0;
            long speedBaseTicks = Environment.TickCount64;
            double currentSpeed = 0;
            long lastPushTicks = 0;
            InstallProgressState? lastState = null;

            void OnProgress(GameUpdateProgress progress)
            {
                long now = Environment.TickCount64;
                double pct = progress.Total > 0 ? Math.Clamp(progress.Downloaded * 100.0 / progress.Total, 0, 100) : 0;

                lock (speedLock)
                {
                    if (progress.State.HasFlag(InstallProgressState.Download))
                    {
                        if (progress.Downloaded < speedBaseBytes)
                        {
                            speedBaseBytes = progress.Downloaded;
                            speedBaseTicks = now;
                            currentSpeed = 0;
                        }
                        else if (now - speedBaseTicks >= 450)
                        {
                            var dt = (now - speedBaseTicks) / 1000.0;
                            if (dt > 0)
                                currentSpeed = (progress.Downloaded - speedBaseBytes) / dt;
                            speedBaseBytes = progress.Downloaded;
                            speedBaseTicks = now;
                        }
                    }
                    else
                    {
                        currentSpeed = 0;
                    }
                }

                var stateChanged = lastState != progress.State;
                if (stateChanged)
                {
                    lastState = progress.State;
                    LogHelper.Log($"Game update state: {canonical} | {path} | {progress.State}");
                }

                if (!stateChanged && now - lastPushTicks < 180) return;
                lastPushTicks = now;

                var label = FormatInstallProgress(progress.State, progress.Downloaded, progress.Total)
                    ?? Localizer.GetRequiredString("App.Game.Install.Updating");

                GameStatusService.PublishUpdateProgress(
                    update, pct, progress.Downloaded, progress.Total, currentSpeed, label, progress);

                OperationProgress?.Invoke(new OperationProgressEvent
                {
                    IconName = canonical,
                    Kind = "update",
                    Stage = progress.State.ToString(),
                    Message = label,
                    DownloadedBytes = progress.Downloaded,
                    TotalBytes = progress.Total,
                    ProgressPercent = pct,
                    SpeedBytesPerSec = currentSpeed,
                    CanPause = update.CanPause
                });
            }

            try
            {
                update.ProgressChanged += OnProgress;
                if (update.LastProgress != null)
                    OnProgress(update.LastProgress);

                await update.Task.ConfigureAwait(false);

                if (update.IsCancellationRequested)
                {
                    OperationProgress?.Invoke(new OperationProgressEvent
                    {
                        IconName = canonical,
                        Kind = "update",
                        Stage = "Paused",
                        Message = Localizer.GetRequiredString("App.Game.Install.Paused"),
                        Done = true,
                        Canceled = true
                    });
                    ToastRequested?.Invoke("info", Localizer.GetRequiredString("App.Game.Install.Paused"));
                }
                else
                {
                    if (!LinkedClientPolicy.ShouldSkipServerPayloadSwitch(update.IconName, path) &&
                        IsServerPayloadAutoUpdateEnabled(update.IconName))
                    {
                        await UpdateServerPayloadAfterGameUpdateAsync(update.IconName).ConfigureAwait(false);
                    }

                    OperationProgress?.Invoke(new OperationProgressEvent
                    {
                        IconName = canonical,
                        Kind = "update",
                        Stage = "Completed",
                        Message = Localizer.GetRequiredString("App.Game.Install.Success"),
                        ProgressPercent = 100,
                        Done = true
                    });
                    ToastRequested?.Invoke("success", Localizer.GetRequiredString("App.Game.Install.Success"));
                }
            }
            catch (Exception ex) when (IsCancellation(ex))
            {
                LogHelper.LogError(ex, $"Game update paused: {canonical} | {path}");
                OperationProgress?.Invoke(new OperationProgressEvent
                {
                    IconName = canonical,
                    Kind = "update",
                    Stage = "Paused",
                    Message = Localizer.GetRequiredString("App.Game.Install.Paused"),
                    Done = true,
                    Canceled = true
                });
                ToastRequested?.Invoke("info", Localizer.GetRequiredString("App.Game.Install.Paused"));
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"Game update failed: {canonical} | {path}");
                OperationProgress?.Invoke(new OperationProgressEvent
                {
                    IconName = canonical,
                    Kind = "update",
                    Stage = "Failed",
                    Message = ex.Message,
                    Done = true,
                    Failed = true
                });
                throw;
            }
            finally
            {
                update.ProgressChanged -= OnProgress;
                GameStatusService.PublishPathStatuses(path);
                if (!update.IsCancellationRequested && GameUpdateManager.Find(path) == null)
                    await GameStatusService.RefreshPathStatusesAsync(path).ConfigureAwait(false);
            }
        }

        public static bool PauseUpdate(string iconName)
        {
            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, iconName, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";
            if (string.IsNullOrWhiteSpace(path)) return false;

            var update = GameUpdateManager.Find(path);
            if (update == null) return false;
            if (!update.Cancel()) return false;
            GameStatusService.PublishPathStatuses(path);
            return true;
        }

        public static async Task StartPreloadAsync(string iconName, CancellationToken ct = default)
        {
            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, iconName, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";
            if (string.IsNullOrWhiteSpace(path) || !Directory.Exists(path))
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.WarnSelectDir"));

            var operationTarget = SharedRootManager.ResolveMaintenanceTarget(iconName, path, allowUninstalledTarget: false);
            var effectiveIconName = operationTarget.EffectiveIconName;
            path = operationTarget.RootPath;
            LinkedClientPolicy.ThrowIfSharedClient(effectiveIconName, path);

            if (GameUpdateManager.Find(path) != null)
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.Preload.UpdateRunning"));

            if (!PreloadRunningMap.TryAdd(path, true))
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.Preload.Running"));

            if (!LinkedClientOperationCoordinator.TryAcquire(effectiveIconName, path, out var lease))
            {
                PreloadRunningMap.TryRemove(path, out _);
                throw new InvalidOperationException(Localizer.GetRequiredString("App.LinkedClient.Error.GroupBusy"));
            }

            try
            {
                await LinkedRuntimeService.PrepareSharedRootForMutationAsync(
                    effectiveIconName, path, SharedRootMutationKind.Preload, ct).ConfigureAwait(false);

                using var svc = new EndfieldService(effectiveIconName);
                long lastPush = 0;
                await svc.PreloadAsync(path, (state, downloaded, total) =>
                {
                    long now = Environment.TickCount64;
                    if (now - lastPush < 200 && !state.HasFlag(InstallProgressState.Completed)) return;
                    lastPush = now;
                    double pct = total > 0 ? Math.Clamp(downloaded * 100.0 / total, 0, 100) : 0;
                    var msg = FormatInstallProgress(state, downloaded, total) ?? "Preloading...";
                    EmitProgress(iconName, "preload", state.ToString(), msg, downloaded, total, pct);
                }, ct).ConfigureAwait(false);

                MarkPreloadCompleted(iconName, path);
                EmitProgress(iconName, "preload", "Completed", Localizer.GetRequiredString("App.Game.Preload.Success"), 0, 0, 100, done: true);
                ToastRequested?.Invoke("success", Localizer.GetRequiredString("App.Game.Preload.Success"));
            }
            catch (Exception ex) when (ex is InvalidOperationException && ex.Message.Contains("No preload package", StringComparison.OrdinalIgnoreCase))
            {
                ClearPreloadAvailability(iconName, path);
                EmitProgress(iconName, "preload", "None", Localizer.GetRequiredString("App.Game.Preload.None"), done: true);
                ToastRequested?.Invoke("info", Localizer.GetRequiredString("App.Game.Preload.None"));
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"StartPreloadAsync({iconName})");
                EmitProgress(iconName, "preload", "Failed", ex.Message, done: true, failed: true);
                throw;
            }
            finally
            {
                lease.Dispose();
                PreloadRunningMap.TryRemove(path, out _);
                await GameStatusService.RefreshStatusAsync(iconName, CancellationToken.None).ConfigureAwait(false);
            }
        }

        public static async Task StartRepairAsync(string iconName, CancellationToken ct = default)
        {
            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, iconName, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";
            if (string.IsNullOrWhiteSpace(path) || !Directory.Exists(path))
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.WarnSelectDir"));

            var operationTarget = SharedRootManager.ResolveMaintenanceTarget(
                iconName, path, allowUninstalledTarget: false, allowUnknownRepairTarget: true);
            var effectiveIconName = operationTarget.EffectiveIconName;
            path = operationTarget.RootPath;
            LinkedClientPolicy.ThrowIfSharedClient(effectiveIconName, path);

            if (GameUpdateManager.Find(path) != null)
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.Repair.UpdateRunning"));

            if (!GameRepairManager.TryStart(effectiveIconName, path))
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.Repair.AlreadyRunning"));

            GameStatusService.PublishOperationOverlay(
                iconName, "repairing", 0, 0, 0, 0,
                Localizer.GetRequiredString("App.Game.Repair.Init"), false);

            try
            {
                operationTarget = SharedRootManager.ResolveMaintenanceTarget(
                    iconName, path, allowUninstalledTarget: false, allowUnknownRepairTarget: true);
                effectiveIconName = operationTarget.EffectiveIconName;
                path = operationTarget.RootPath;
                LinkedClientPolicy.ThrowIfSharedClient(effectiveIconName, path);

                await LinkedRuntimeService.PrepareSharedRootForMutationAsync(
                    effectiveIconName, path, SharedRootMutationKind.Repair, ct).ConfigureAwait(false);

                using var svc = new EndfieldService(effectiveIconName);
                long lastPush = 0;
                await svc.RepairAsync(path, (state, downloaded, total) =>
                {
                    long now = Environment.TickCount64;
                    if (now - lastPush < 200 && !state.HasFlag(InstallProgressState.Completed)) return;
                    lastPush = now;
                    double pct = total > 0 ? Math.Clamp(downloaded * 100.0 / total, 0, 100) : 0;
                    var label = FormatInstallProgress(state, downloaded, total) ?? Localizer.GetRequiredString("App.Game.Repair.Running");
                    GameStatusService.PublishOperationOverlay(iconName, "repairing", pct, downloaded, total, 0, label, false);
                    EmitProgress(iconName, "repair", state.ToString(), label, downloaded, total, pct);
                }, ct).ConfigureAwait(false);

                SharedRootManager.RecordBaseChannel(effectiveIconName, path, "integrity-repair-completed");
                EmitProgress(iconName, "repair", "Completed", Localizer.GetRequiredString("App.Game.Repair.Success"), 0, 0, 100, done: true);
                ToastRequested?.Invoke("success", Localizer.GetRequiredString("App.Game.Repair.Success"));
            }
            catch (Exception ex) when (IsCancellation(ex))
            {
                EmitProgress(iconName, "repair", "Canceled", Localizer.GetRequiredString("App.Game.Repair.Canceled"), done: true, canceled: true);
                ToastRequested?.Invoke("info", Localizer.GetRequiredString("App.Game.Repair.Canceled"));
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"StartRepairAsync({iconName})");
                EmitProgress(iconName, "repair", "Failed", ex.Message, done: true, failed: true);
                throw;
            }
            finally
            {
                GameRepairManager.Complete(path);
                await GameStatusService.RefreshStatusAsync(iconName, CancellationToken.None).ConfigureAwait(false);
            }
        }

        private static void MarkPreloadCompleted(string iconName, string installPath)
        {
            try
            {
                ConfigHelper.Update(cfg =>
                {
                    cfg.GameStatusCache.TryGetValue(iconName, out var cached);
                    var preloadVersion = cached?.PreloadVersion ?? "";
                    cfg.GameStatusCache[iconName] = new CachedGameStatus
                    {
                        IsInstalled = cached?.IsInstalled ?? true,
                        HasUpdate = cached?.HasUpdate ?? false,
                        HasPreload = true,
                        PreloadCompleted = true,
                        LocalVersion = cached?.LocalVersion ?? "",
                        RemoteVersion = cached?.RemoteVersion ?? "",
                        PreloadVersion = preloadVersion,
                        InstallPath = installPath
                    };
                });
            }
            catch { }
        }

        private static void ClearPreloadAvailability(string iconName, string installPath)
        {
            try
            {
                ConfigHelper.Update(cfg =>
                {
                    if (cfg.GameStatusCache.TryGetValue(iconName, out var cached) &&
                        SharedRootManager.PathsEqual(cached.InstallPath, installPath))
                    {
                        cached.HasPreload = false;
                        cached.PreloadCompleted = false;
                        cached.PreloadVersion = "";
                    }
                });
            }
            catch { }
        }

        private static async Task UpdateServerPayloadAfterGameUpdateAsync(string iconName)
        {
            var profile = ServerPayloadUpdater.GetProfile(iconName);
            if (profile == null) return;
            string error;
            try
            {
                var result = await ServerPayloadService.AutoUpdateAsync(profile).ConfigureAwait(false);
                if (!result.Failed) return;
                error = result.ErrorMessage;
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"Server payload auto update failed: {iconName}");
                error = ex.Message;
            }
            var label = GameChannelCatalog.Get(iconName)?.GetDisplayName(IsEnglish()) ?? iconName;
            ToastRequested?.Invoke("warn", $"「{label}」切服资源自动更新失败，可在任务中心重试。{error}");
        }

        private static bool IsServerPayloadAutoUpdateEnabled(string iconName) =>
            ServerPayloadUpdater.IsUpdateSupported(iconName) &&
            ConfigHelper.Load().ServerPayloadAutoUpdateProfiles.Contains(iconName, StringComparer.OrdinalIgnoreCase);

        private static string FormatInstallProgress(InstallProgressState state, long downloaded, long total)
        {
            string label;
            if (state.HasFlag(InstallProgressState.Completed))
                label = Localizer.GetRequiredString("App.Game.Install.Completed");
            else if (state.HasFlag(InstallProgressState.Download))
                label = FormatDownloadProgress(downloaded, total);
            else if (state.HasFlag(InstallProgressState.Install))
                label = Localizer.GetRequiredString("App.Game.Install.Installing");
            else if (state.HasFlag(InstallProgressState.Updating))
                label = Localizer.GetRequiredString("App.Game.Install.Updating");
            else if (state.HasFlag(InstallProgressState.Verify))
                label = Localizer.GetRequiredString("App.Game.Install.Verifying");
            else if (state.HasFlag(InstallProgressState.Removing))
                label = Localizer.GetRequiredString("App.Game.Install.Removing");
            else
                return null;

            if ((state.HasFlag(InstallProgressState.Install) ||
                 state.HasFlag(InstallProgressState.Updating) ||
                 state.HasFlag(InstallProgressState.Verify)) &&
                total > 0)
            {
                var p = FormatDownloadProgress(downloaded, total);
                if (!string.IsNullOrWhiteSpace(p)) label = $"{label} {p}";
            }

            return label;
        }

        private static string FormatDownloadProgress(long downloaded, long total)
        {
            if (total <= 0) return null;
            double pct = (double)downloaded / total * 100;
            double dlMB = downloaded / 1048576.0;
            double totMB = total / 1048576.0;
            return $"{dlMB:F1} / {totMB:F1} MB ({pct:F0}%)";
        }

        private static bool IsCancellation(Exception ex) =>
            ex is OperationCanceledException ||
            (ex is AggregateException aex && aex.InnerExceptions.Any(IsCancellation));
    }
}
