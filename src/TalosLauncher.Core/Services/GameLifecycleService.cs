using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Principal;
using System.Threading;
using System.Threading.Tasks;
using Hi3Helper.Hypergryph.Shared;
using Hi3Helper.Plugin.Core.Management;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public sealed class MissingServerPayloadException : InvalidOperationException, LauncherKit.Core.Bridge.IRpcStructuredException
    {
        public MissingServerPayloadException(
            string iconName,
            string targetLabel,
            string baseChannelLabel,
            string payloadDirectoryName,
            bool supportsOnlineUpdate,
            string message)
            : base(message)
        {
            IconName = iconName ?? "";
            TargetLabel = targetLabel ?? "";
            BaseChannelLabel = baseChannelLabel ?? "";
            PayloadDirectoryName = payloadDirectoryName ?? "";
            SupportsOnlineUpdate = supportsOnlineUpdate;
        }

        public string IconName { get; }
        public string TargetLabel { get; }
        public string BaseChannelLabel { get; }
        public string PayloadDirectoryName { get; }
        public bool SupportsOnlineUpdate { get; }

        public string ErrorCode => "MISSING_SERVER_PAYLOAD";

        public object ErrorData => new
        {
            iconName = IconName,
            targetLabel = TargetLabel,
            baseChannelLabel = BaseChannelLabel,
            payloadDirectoryName = PayloadDirectoryName,
            supportsOnlineUpdate = SupportsOnlineUpdate
        };
    }

    public static class GameLifecycleService
    {
        private static readonly ConcurrentDictionary<string, bool> PreloadRunningMap =
            new(StringComparer.OrdinalIgnoreCase);

        public static event Action<OperationProgressEvent> OperationProgress;
        public static event Action<string, string> ToastRequested; // kind, message
        public static event Action<string> PostLaunchWindowActionRequested; // "hideToTray" | "close"
        public static event Action RestoreWindowRequested;

        public static async Task LaunchAsync(
            string iconName,
            string selectedAccountId,
            Func<string, Task<string>> pickFolderAsync,
            CancellationToken ct = default,
            bool? isElevated = null)
        {
            var channel = GameChannelCatalog.Get(iconName)
                ?? throw new ArgumentException($"未知游戏渠道: {iconName}", nameof(iconName));
            var canonical = channel.IconName;
            var isEndfield = channel.Family == GameFamily.Endfield;

            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, canonical, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";

            if (string.IsNullOrWhiteSpace(path) || !Directory.Exists(path))
            {
                if (pickFolderAsync == null)
                    throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.WarnSelectDir"));

                var picked = await pickFolderAsync(
                    Localizer.GetRequiredString("App.Game.SelectDirTitle").Replace("{0}", channel.GetDisplayName(IsEnglish())))
                    .ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(picked)) return;

                GameCatalogService.UpdateGameSettings(canonical, rootPath: picked);
                var exeName = isEndfield ? "Endfield.exe" : "Arknights.exe";
                if (!File.Exists(Path.Combine(picked, exeName)))
                {
                    await GameStatusService.RefreshStatusAsync(canonical, ct).ConfigureAwait(false);
                    return;
                }
                path = picked;
                cfg = ConfigHelper.Load();
            }

            EnsureElevationForLaunch(canonical, isElevated ?? IsRunningAsAdministrator());

            if (GameRepairManager.IsRepairing(path))
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.Repair.UpdateRunning"));

            var launchDirExpected = GameStatusService.GetExpectedGameLaunchDirectory(canonical, path, cfg);
            if (GameLauncher.IsGameRunningFromDirectory(launchDirExpected, isEndfield))
                return;

            var sharedRootResolution = SharedRootManager.ResolveAndPersist(canonical, path, detectBaseChannel: true);
            if (sharedRootResolution.Mode == SharedRootMode.Conflict)
                throw new InvalidOperationException("同一游戏目录配置了不兼容的渠道。请为这些渠道设置不同目录后再启动。");

            IDisposable launchLease = null;
            if (channel.PayloadProfile != null &&
                !LinkedClientOperationCoordinator.TryAcquire(canonical, path, out launchLease))
            {
                throw new InvalidOperationException(Localizer.GetRequiredString("App.LinkedClient.Error.GroupBusy"));
            }

            Account.Detection accountDetection = null;
            bool detectionStarted = false;

            try
            {
                if (launchLease != null)
                {
                    sharedRootResolution = SharedRootManager.ResolveAndPersist(canonical, path, detectBaseChannel: true);
                    if (sharedRootResolution.Mode == SharedRootMode.Conflict)
                        throw new InvalidOperationException("同一游戏目录配置了不兼容的渠道。请为这些渠道设置不同目录后再启动。");
                }

                if (LinkedClientPolicy.IsArknightsChannel(canonical))
                {
                    var launchConfig = ConfigHelper.Load();
                    var launchEntry = LinkedClientPolicy.FindEntry(launchConfig, canonical, path);
                    var markerExists = ArknightsLinkedClientService.HasLinkedClientMarker(path);
                    var groupExists = !string.IsNullOrWhiteSpace(launchEntry?.LinkedClientGroupId);
                    if (ArknightsLinkedClientService.IsPendingClient(launchConfig, canonical, path) ||
                        ArknightsLinkedClientService.IsPendingDetachClient(launchConfig, canonical, path) ||
                        markerExists != groupExists)
                    {
                        throw new InvalidOperationException(Localizer.GetRequiredString("App.LinkedClient.Error.GroupBusy"));
                    }
                }

                if (!string.IsNullOrWhiteSpace(selectedAccountId))
                    ValidateLaunchAccount(AccountService.GetState(canonical), selectedAccountId);

                var useLinkedRuntime =
                    cfg.UseHardLink &&
                    sharedRootResolution.Mode == SharedRootMode.Shared &&
                    sharedRootResolution.ConfiguredChannels.All(c => c.SupportsGameManagement);

                var payloadProfile = channel.PayloadProfile;
                var independentClient = !useLinkedRuntime && LinkedClientPolicy.ShouldSkipServerPayloadSwitch(canonical, path);
                var targetIsBase = sharedRootResolution.Base?.Matches(canonical) == true;
                var hasPayloadFiles = HasPayloadFiles(GameLauncher.GetPayloadDirPath(canonical));
                var needSwitch = !useLinkedRuntime && !independentClient && hasPayloadFiles;
                PayloadIntegrityDto integrity = null;
                if (payloadProfile != null && (needSwitch || (useLinkedRuntime && !targetIsBase)))
                {
                    integrity = await PayloadIntegrityService.CheckForLaunchAsync(canonical, path, ct).ConfigureAwait(false);
                    if (integrity.BlocksSwitch && needSwitch &&
                        string.Equals(SharedRootManager.DetectBaseChannel(channel.GameId, channel.ClientCompatibilityGroup, path),
                            channel.Channel, StringComparison.OrdinalIgnoreCase))
                    {
                        // Never overwrite an already matching client with an incomplete optional cache.
                        needSwitch = false;
                        integrity = null;
                    }
                    if (integrity?.Status == "warning")
                        ToastRequested?.Invoke("warn", integrity.Message);
                }

                EnsurePayloadReadyForSwitch(
                    sharedRootResolution,
                    canonical,
                    skipPayloadSwitch: independentClient,
                    hasPayloadFiles: hasPayloadFiles,
                    supportsOnlineUpdate: ServerPayloadUpdater.IsUpdateSupported(canonical),
                    payloadDirectoryName: payloadProfile?.PayloadDirectoryName ?? canonical,
                    targetLabel: channel.GetDisplayName(IsEnglish()),
                    integrity: integrity);

                if (!useLinkedRuntime && needSwitch && GameLauncher.IsGameRunningFromDirectory(path, isEndfield))
                    throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.CloseClientBeforeSwitch"));

                EmitProgress(canonical, "launch", "preparing", Localizer.GetRequiredString("App.Game.Loading"));

                var launchPath = path;
                if (useLinkedRuntime)
                {
                    if (!targetIsBase)
                    {
                        try
                        {
                            if (sharedRootResolution.Base == null)
                                throw new InvalidDataException("无法识别 Shared Root 当前 BaseChannel。");

                            var runtime = await LinkedRuntimeService.EnsureLinkedRuntimeAsync(
                                sharedRootResolution,
                                msg => EmitProgress(canonical, "launch", "linking", msg),
                                operationAlreadyCoordinated: launchLease != null).ConfigureAwait(false);
                            launchPath = runtime.RuntimePath;
                        }
                        catch (Exception runtimeError)
                        {
                            LogHelper.LogError(runtimeError,
                                $"Linked Runtime fallback | GameId={sharedRootResolution.GameId} | SharedRoot={path}");
                            EmitProgress(canonical, "launch", "switching", Localizer.GetRequiredString("App.LinkedRuntime.Fallback"));

                            if (GameLauncher.IsGameRunningFromDirectory(path, isEndfield))
                                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.CloseClientBeforeSwitch"));

                            await GameLauncher.SwitchServerWithResult(
                                path, canonical,
                                msg => EmitProgress(canonical, "launch", "switching", msg),
                                isEndfield,
                                _ => { },
                                operationAlreadyCoordinated: launchLease != null).ConfigureAwait(false);
                            launchPath = path;
                        }
                    }
                }
                else if (needSwitch)
                {
                    await GameLauncher.SwitchServerWithResult(
                        path, canonical,
                        msg => EmitProgress(canonical, "launch", "switching", msg),
                        isEndfield,
                        _ => { },
                        operationAlreadyCoordinated: launchLease != null).ConfigureAwait(false);
                }

                var accountState = AccountService.GetState(canonical);
                if (!string.IsNullOrWhiteSpace(selectedAccountId))
                {
                    ValidateLaunchAccount(accountState, selectedAccountId);
                    EmitProgress(canonical, "launch", "account", Localizer.GetRequiredString("App.Game.SwitchingAccount"));
                    await Account.RestoreAsync(canonical, selectedAccountId).ConfigureAwait(false);
                }

                if (accountState.Supported && accountState.Enabled)
                    accountDetection = Account.BeginDetection(canonical);

                BiliCacheSession biliSession = null;
                if (BilibiliAccountVaultService.IsSupportedChannel(canonical))
                {
                    try
                    {
                        var biliResult = BilibiliAccountVaultService.PrepareBeforeLaunch(canonical);
                        if (biliResult.Action == BiliVaultAction.Restored)
                        {
                            ToastRequested?.Invoke("info",
                                $"检测到 B服本地账号缓存丢失，已自动恢复 {biliResult.AccountRowCount} 个已保存账号。");
                        }
                        biliSession = BilibiliAccountVaultService.CaptureTempBaseline();
                    }
                    catch (Exception ex)
                    {
                        LogHelper.LogError(ex, $"BiliAccountVault.PrepareBeforeLaunch({canonical})");
                    }
                }

                EmitProgress(canonical, "launch", "starting", Localizer.GetRequiredString("App.Game.WaitingProcess"));
                Process gameProc = await GameLauncher.StartArknightsAsync(launchPath, canonical).ConfigureAwait(false);

                if (gameProc?.HasExited == true)
                {
                    gameProc.Dispose();
                    throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.ProcessNotDetected"));
                }

                for (int i = 0; i < 30 && gameProc == null; i++)
                {
                    ct.ThrowIfCancellationRequested();
                    gameProc = GameLauncher.FindRunningGameProcess(launchPath, isEndfield);
                    if (gameProc == null) await Task.Delay(1000, ct).ConfigureAwait(false);
                }

                if (gameProc == null)
                    throw new TimeoutException(Localizer.GetRequiredString("App.Game.ProcessNotDetected"));

                GameLauncher.TrackLaunchedGame(launchPath, isEndfield, canonical, gameProc);
                GamePlaytime.Track(gameProc, channel.GameId);
                GameStatusService.PublishPathStatuses(path);
                accountDetection?.Start(gameProc);
                detectionStarted = accountDetection != null;

                EmitProgress(canonical, "launch", "completed", Localizer.GetRequiredString("App.Game.LaunchSuccess"), done: true);
                ToastRequested?.Invoke("success", Localizer.GetRequiredString("App.Game.LaunchSuccess"));

                var latestCfg = ConfigHelper.Load();
                if (latestCfg.CloseAfterLaunch && accountDetection?.NeedsIdentification == true)
                {
                    PostLaunchWindowActionRequested?.Invoke("hideToTray");
                    await accountDetection.Completion.ConfigureAwait(false);
                }

                launchLease?.Dispose();
                launchLease = null;

                if (latestCfg.CloseAfterLaunch)
                {
                    gameProc.Dispose();
                    PostLaunchWindowActionRequested?.Invoke("close");
                }
                else
                {
                    if (latestCfg.HideToTrayOnLaunch)
                        PostLaunchWindowActionRequested?.Invoke("hideToTray");
                    _ = WatchProcessExitAsync(gameProc, canonical, restoreFromTray: latestCfg.HideToTrayOnLaunch, biliSession);
                }
            }
            catch (MissingServerPayloadException ex)
            {
                LogHelper.Log($"Launch paused for missing payload ({canonical}): {ex.Message}");
                throw;
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"LaunchAsync({canonical})");
                EmitProgress(canonical, "launch", "failed", ex.Message, done: true, failed: true);
                throw;
            }
            finally
            {
                if (!detectionStarted) accountDetection?.Dispose();
                launchLease?.Dispose();
            }
        }

        public static async Task<bool> StopAsync(string iconName)
        {
            var channel = GameChannelCatalog.Get(iconName)
                ?? throw new ArgumentException($"未知游戏渠道: {iconName}", nameof(iconName));
            var canonical = channel.IconName;
            var config = ConfigHelper.Load();
            var path = config.Games.Find(entry => channel.Matches(entry?.IconName))?.RootPath;
            if (string.IsNullOrWhiteSpace(path)) return false;

            if (!LinkedClientOperationCoordinator.TryAcquire(canonical, path, out var lease))
                throw new InvalidOperationException(Localizer.GetRequiredString("App.LinkedClient.Error.GroupBusy"));

            try
            {
                using (lease)
                {
                    config = ConfigHelper.Load();
                    var currentPath = config.Games.Find(entry => channel.Matches(entry?.IconName))?.RootPath;
                    if (!SharedRootManager.PathsEqual(path, currentPath))
                        throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.Stop.TargetChanged"));

                    var launchDir = GameStatusService.GetExpectedGameLaunchDirectory(canonical, path, config);
                    var isEndfield = channel.Family == GameFamily.Endfield;
                    using var process = GameLauncher.FindRunningGameProcess(launchDir, isEndfield);
                    if (process == null) return false;
                    if (!GameStatusService.IsStopTarget(config, channel, path, launchDir, process, verifySharedBase: true))
                        throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.Stop.TargetChanged"));

                    return await GameLauncher.StopGameProcessAsync(launchDir, isEndfield, process).ConfigureAwait(false);
                }
            }
            catch (Win32Exception ex) when (ex.NativeErrorCode == 5)
            {
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Game.Stop.AccessDenied"), ex);
            }
            finally
            {
                GameStatusService.PublishPathStatuses(path);
            }
        }

        internal static bool HasPayloadFiles(string payloadDir)
        {
            if (string.IsNullOrWhiteSpace(payloadDir) || !Directory.Exists(payloadDir))
                return false;

            try
            {
                return Directory.EnumerateFileSystemEntries(payloadDir).Any();
            }
            catch
            {
                return false;
            }
        }

        internal static void EnsurePayloadReadyForSwitch(
            SharedRootResolution resolution,
            string canonicalIconName,
            bool skipPayloadSwitch,
            bool hasPayloadFiles,
            bool supportsOnlineUpdate,
            string payloadDirectoryName,
            string targetLabel,
            PayloadIntegrityDto integrity = null)
        {
            if (resolution == null || skipPayloadSwitch)
                return;

            var targetIsBase = resolution.Base != null && resolution.Target != null &&
                               string.Equals(resolution.Base.Channel, resolution.Target.Channel, StringComparison.OrdinalIgnoreCase);
            var needsRepair = integrity?.BlocksSwitch == true;
            if (!needsRepair && (resolution.Mode != SharedRootMode.Shared || targetIsBase || hasPayloadFiles))
                return;

            var baseLabel = !string.IsNullOrWhiteSpace(resolution.Base?.ChannelLabel)
                ? resolution.Base.ChannelLabel
                : !string.IsNullOrWhiteSpace(resolution.Base?.Channel)
                    ? resolution.Base.Channel
                    : "未知区服";
            var effectiveTarget = string.IsNullOrWhiteSpace(targetLabel) ? canonicalIconName : targetLabel;
            var dirName = string.IsNullOrWhiteSpace(payloadDirectoryName) ? canonicalIconName : payloadDirectoryName;

            var message = needsRepair
                ? $"切服资源 load\\{dirName} 未通过本地校验。{integrity.Message}"
                : supportsOnlineUpdate
                ? $"当前共用目录底层为 {baseLabel}，切换到 {effectiveTarget} 需要先拉取切服资源（load\\{dirName}）。"
                : $"当前共用目录底层为 {baseLabel}，切换到 {effectiveTarget} 需要在本地提供切服资源（load\\{dirName}）。";

            throw new MissingServerPayloadException(
                canonicalIconName,
                effectiveTarget,
                baseLabel,
                dirName,
                supportsOnlineUpdate,
                message);
        }

        internal static bool IsRunningAsAdministrator()
        {
            try
            {
                using var identity = WindowsIdentity.GetCurrent();
                var principal = new WindowsPrincipal(identity);
                return principal.IsInRole(WindowsBuiltInRole.Administrator);
            }
            catch
            {
                return false;
            }
        }

        internal static void EnsureElevationForLaunch(string canonicalIconName, bool isElevated)
        {
            if (EndfieldLauncher.Supports(canonicalIconName) && !isElevated)
            {
                throw new InvalidOperationException(
                    "启动《明日方舟：终末地》需要管理员权限以通过官方父进程校验（否则游戏会提示“请从官方启动器启动”）。请在「设置 → 常规」点击「立即以管理员身份重启」，或右键以管理员身份运行 TalosLauncher。");
            }
        }

        private static void ValidateLaunchAccount(AccountStateDto state, string accountId)
        {
            if (state.Supported && state.Enabled && state.Accounts.Any(account =>
                    string.Equals(account.Id, accountId, StringComparison.Ordinal) && account.IsEnabled && account.HasSnapshot))
                return;

            throw new InvalidOperationException("选中的账号无法用于当前区服启动，请刷新账号列表后重试。");
        }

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

        public static bool ClearDownloadCache(string iconName)
        {
            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, iconName, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";
            if (string.IsNullOrWhiteSpace(path)) return false;

            try
            {
                return ClearDownloadCacheForPath(path, entry.IconName);
            }
            finally
            {
                GameStatusService.PublishPathStatuses(path);
            }
        }

        internal static bool ClearDownloadCacheForPath(string path, string iconName = null)
        {
            if (string.IsNullOrWhiteSpace(path)) return false;
            path = Path.GetFullPath(path);
            if (!LinkedClientOperationCoordinator.TryAcquire(iconName, path, out var lease))
                throw new InvalidOperationException("当前安装目录有正在进行的操作，请等待结束后再清理缓存。");

            using (lease)
            {
                var ancestors = new Stack<DirectoryInfo>();
                for (var directory = new DirectoryInfo(path); directory != null; directory = directory.Parent)
                    ancestors.Push(directory);
                foreach (var directory in ancestors)
                    RejectCacheDirectoryLink(directory.FullName);

                var legacyDiffs = Path.Combine(path, "Diffs");
                var legacyCollapseDiffs = Path.Combine(path, "_Collapse_Diffs");
                RejectCacheDirectoryLink(legacyDiffs);
                RejectCacheDirectoryLink(legacyCollapseDiffs);
                string[] candidateDirs =
                [
                    PluginPaths.In(path, "downloads"),
                    PluginPaths.In(path, "delta-temp"),
                    PluginPaths.In(path, "apply-stage"),
                    legacyDiffs,
                    legacyCollapseDiffs
                ];

                // Once deletion starts, even a partial failure may invalidate a preload.
                if (iconName != null)
                    ConfigHelper.Update(cfg => ResetPreloadCompletion(cfg.GameStatusCache.Values, path));

                var deleted = false;
                foreach (var dir in candidateDirs)
                {
                    if (!Directory.Exists(dir)) continue;
                    Directory.Delete(dir, recursive: true);
                    deleted = true;
                }
                GameUpdateManager.ClearPaused(path);
                return deleted;
            }
        }

        private static void RejectCacheDirectoryLink(string path)
        {
            try
            {
                if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidDataException($"下载缓存路径含有目录链接，无法清理：{path}");
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
        }

        internal static void ResetPreloadCompletion(IEnumerable<CachedGameStatus> statuses, string path)
        {
            foreach (var status in statuses)
            {
                if (status != null && status.PreloadCompleted && SharedRootManager.PathsEqual(status.InstallPath, path))
                    status.PreloadCompleted = false;
            }
        }

        private static async Task WatchProcessExitAsync(
            Process process,
            string iconName,
            bool restoreFromTray,
            BiliCacheSession biliSession = null)
        {
            using (process)
            {
                try
                {
                    await process.WaitForExitAsync().ConfigureAwait(false);
                    GamePlaytime.FinishExited();
                    if (BilibiliAccountVaultService.IsSupportedChannel(iconName))
                    {
                        try
                        {
                            await Task.Delay(500).ConfigureAwait(false);
                            BilibiliAccountVaultService.BackupAfterExit(iconName, biliSession);
                        }
                        catch (Exception ex)
                        {
                            LogHelper.LogError(ex, $"BiliAccountVault.BackupAfterExit({iconName})");
                        }
                    }
                    if (restoreFromTray)
                        RestoreWindowRequested?.Invoke();
                    await GameStatusService.RefreshStatusAsync(iconName, CancellationToken.None).ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    LogHelper.LogError(ex, "WatchGameProcessExit");
                }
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

        private static bool IsEnglish() =>
            AntdUI.Localization.CurrentLanguage.StartsWith("en", StringComparison.OrdinalIgnoreCase);

        private static void EmitProgress(
            string iconName,
            string kind,
            string stage,
            string message,
            long downloaded = 0,
            long total = 0,
            double pct = 0,
            bool done = false,
            bool failed = false,
            bool canceled = false)
        {
            OperationProgress?.Invoke(new OperationProgressEvent
            {
                IconName = iconName,
                Kind = kind,
                Stage = stage,
                Message = message,
                DownloadedBytes = downloaded,
                TotalBytes = total,
                ProgressPercent = pct,
                Done = done,
                Failed = failed,
                Canceled = canceled
            });
        }
    }
}
