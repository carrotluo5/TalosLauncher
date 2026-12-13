using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using TalosLauncher.Core.Models;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;

namespace TalosLauncher.Host.Bridge
{
    public sealed class BridgeDispatcher : IDisposable
    {
        private static readonly JsonSerializerOptions JsonOptions = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true
        };

        private readonly MainWindow _window;
        private readonly bool _isElevated;
        private readonly AppUpdateService _appUpdates;
        // Preserve arrival order for preference changes (especially rapid channel switches)
        // while keeping disk access off the dispatcher. Schedule only synchronous work here.
        private readonly TaskFactory _preferenceFiles = new(new ConcurrentExclusiveSchedulerPair().ExclusiveScheduler);
        private volatile string _selectedIconName = "";
        private int _startupAutoSignStarted;
        private int _startupMaintenanceStarted;
        private int _installingAppUpdate;
        private CoreWebView2 _webView;
        private volatile bool _disposed;

        public BridgeDispatcher(MainWindow window, bool isElevated)
        {
            _window = window ?? throw new ArgumentNullException(nameof(window));
            _isElevated = isElevated;
            var assembly = typeof(BridgeDispatcher).Assembly;
            var repository = assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
                .FirstOrDefault(attribute => attribute.Key == "GitHubRepository")?.Value;
            _appUpdates = new AppUpdateService(repository, assembly.GetName().Version.ToString(3));

            GameStatusService.StatusChanged += OnGameStatusChanged;
            GameMediaService.MediaUpdated += OnMediaUpdated;
            GameLifecycleService.OperationProgress += OnOperationProgress;
            GameLifecycleService.ToastRequested += OnToastRequested;
            GameLifecycleService.PostLaunchWindowActionRequested += OnPostLaunchWindowAction;
            GameLifecycleService.RestoreWindowRequested += OnRestoreWindowRequested;
            ServerPayloadService.ProgressChanged += OnPayloadProgress;
            SignService.SignProgress += OnSignProgress;
            DashboardService.DashboardUpdated += OnDashboardUpdated;

            GameStatusService.StartMonitor(() => _selectedIconName);
        }

        public void AttachWebView(CoreWebView2 webView)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            if (_webView != null) _webView.WebMessageReceived -= OnWebMessageReceived;
            _webView = webView;
            webView.WebMessageReceived += OnWebMessageReceived;
        }

        public void PushEvent(string eventName, object payload)
        {
            if (_disposed) return;
            var evt = new RpcEvent { Event = eventName, Payload = payload };
            var json = JsonSerializer.Serialize(evt, JsonOptions);
            _window.Dispatcher.BeginInvoke(() =>
            {
                if (_disposed) return;
                try
                {
                    _window.WebView?.CoreWebView2?.PostWebMessageAsJson(json);
                }
                catch
                {
                    // Ignore when WebView2 is tearing down.
                }
            });
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            if (_disposed) return;
            string raw;
            try
            {
                raw = args.WebMessageAsJson;
            }
            catch
            {
                return;
            }

            if (string.IsNullOrWhiteSpace(raw)) return;
            _ = HandleMessageAsync(raw);
        }

        private async Task HandleMessageAsync(string rawJson)
        {
            RpcRequest req = null;
            try
            {
                req = JsonSerializer.Deserialize<RpcRequest>(rawJson, JsonOptions);
                if (req == null || string.IsNullOrWhiteSpace(req.Method))
                    return;

                var data = await DispatchMethodAsync(req.Method, req.Params).ConfigureAwait(false);
                SendResponse(new RpcResponse { Id = req.Id, Ok = true, Data = data });
                if (req.Method == "app.installUpdate")
                    _ = _window.Dispatcher.BeginInvoke(_window.ForceQuit);
                else if (req.Method == "app.getBootState" && Interlocked.Exchange(ref _startupMaintenanceStarted, 1) == 0)
                    _ = Task.Run(_appUpdates.CompleteSuccessfulStartup);
            }
            catch (MissingServerPayloadException missing)
            {
                LogHelper.LogError(missing, $"RPC:{req?.Method ?? "unknown"}");
                if (req != null && !string.IsNullOrEmpty(req.Id))
                {
                    SendResponse(new RpcResponse
                    {
                        Id = req.Id,
                        Ok = false,
                        Error = missing.Message,
                        ErrorCode = "MISSING_SERVER_PAYLOAD",
                        ErrorData = new
                        {
                            iconName = missing.IconName,
                            targetLabel = missing.TargetLabel,
                            baseChannelLabel = missing.BaseChannelLabel,
                            payloadDirectoryName = missing.PayloadDirectoryName,
                            supportsOnlineUpdate = missing.SupportsOnlineUpdate
                        }
                    });
                }
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"RPC:{req?.Method ?? "unknown"}");
                if (req != null && !string.IsNullOrEmpty(req.Id))
                {
                    SendResponse(new RpcResponse
                    {
                        Id = req.Id,
                        Ok = false,
                        Error = ex.Message
                    });
                }
            }
        }

        private void SendResponse(RpcResponse response)
        {
            if (_disposed) return;
            var json = JsonSerializer.Serialize(response, JsonOptions);
            _window.Dispatcher.BeginInvoke(() =>
            {
                if (_disposed) return;
                try
                {
                    _window.WebView?.CoreWebView2?.PostWebMessageAsJson(json);
                }
                catch
                {
                }
            });
        }

        private async Task<object> DispatchMethodAsync(string method, JsonElement? args)
        {
            switch (method)
            {
                case "app.getBootState":
                {
                    var boot = await _preferenceFiles.StartNew(() =>
                    {
                        var snapshot = LauncherBootState.Load(_isElevated);
                        _selectedIconName = snapshot.SelectedIconName;
                        return snapshot;
                    }).ConfigureAwait(false);

                    if (Interlocked.Exchange(ref _startupAutoSignStarted, 1) == 0)
                    {
                        _ = Task.Run(async () =>
                        {
                            var notes = await SignService.RunStartupDueAutoSignsAsync().ConfigureAwait(false);
                            foreach (var (success, message) in notes)
                            {
                                PushEvent("app:toast", new
                                {
                                    kind = success ? "success" : "warn",
                                    message
                                });
                            }
                        });
                    }

                    return new
                    {
                        boot.Settings,
                        boot.Games,
                        boot.Channels,
                        boot.Migration,
                        boot.Payloads,
                        boot.ShouldPromptPayloadOnboarding,
                        boot.SelectedIconName,
                        boot.SelectedGameData,
                        windowState = await _window.Dispatcher.InvokeAsync(() =>
                        {
                            _window.SetLowResourceMode(boot.Settings.LowResourceMode);
                            return _window.GetWindowStateDto();
                        })
                    };
                }

                case "app.checkUpdate":
                    return await _appUpdates.CheckAsync().ConfigureAwait(false);

                case "app.prepareUpdate":
                    return await _appUpdates.PrepareAsync().ConfigureAwait(false);

                case "app.installUpdate":
                {
                    if (Interlocked.Exchange(ref _installingAppUpdate, 1) != 0)
                        throw new InvalidOperationException("启动器正在安装更新。");

                    var exitReserved = false;
                    try
                    {
                        exitReserved = LinkedClientOperationCoordinator.TryBeginExit();
                        if (!exitReserved)
                            throw new InvalidOperationException("游戏目录正在维护，请等待操作结束后再更新启动器。");

                        await Task.Run(_appUpdates.StartPreparedUpdate).ConfigureAwait(false);
                        return true;
                    }
                    catch
                    {
                        if (exitReserved)
                            LinkedClientOperationCoordinator.CancelExit();
                        Volatile.Write(ref _installingAppUpdate, 0);
                        throw;
                    }
                }

                case "app.openExternal":
                {
                    var url = GetString(args, "url");
                    if (!string.IsNullOrWhiteSpace(url) &&
                        Uri.TryCreate(url, UriKind.Absolute, out var uri) &&
                        (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
                    {
                        Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
                    }
                    return true;
                }

                case "window.startDrag":
                    await _window.Dispatcher.InvokeAsync(() => _window.StartNativeDrag());
                    return true;

                case "window.minimize":
                    await _window.Dispatcher.InvokeAsync(() => _window.WindowState = System.Windows.WindowState.Minimized);
                    return true;

                case "window.toggleMaximize":
                    await _window.Dispatcher.InvokeAsync(() => _window.ToggleMaximize());
                    return _window.GetWindowStateDto();

                case "window.close":
                {
                    var force = GetBool(args, "force") ?? false;
                    await _window.Dispatcher.InvokeAsync(() => _window.RequestClose(force));
                    return true;
                }

                case "window.getState":
                    return await _window.Dispatcher.InvokeAsync(() => _window.GetWindowStateDto());

                case "window.setOverlayMode":
                {
                    var active = GetBool(args, "active") ?? false;
                    if (_window.Dispatcher.CheckAccess()) _window.SetOverlayMode(active);
                    else await _window.Dispatcher.InvokeAsync(() => _window.SetOverlayMode(active));
                    return true;
                }

                case "window.relaunchAsAdmin":
                    await _window.Dispatcher.InvokeAsync(() => Program.RelaunchAsAdministrator());
                    return true;

                case "dialog.pickFolder":
                {
                    var title = GetString(args, "title");
                    var initialDir = GetString(args, "initialDirectory");
                    return await _window.Dispatcher.InvokeAsync(() => _window.PickFolder(title, initialDir));
                }

                case "dialog.pickVideoFile":
                {
                    var title = GetString(args, "title");
                    return await _window.Dispatcher.InvokeAsync(() => _window.PickVideoFile(title));
                }

                case "dialog.pickImageFile":
                {
                    var title = GetString(args, "title");
                    return await _window.Dispatcher.InvokeAsync(() => _window.PickImageFile(title));
                }

                case "games.list":
                    return await Task.Run(GameCatalogService.ListConfiguredGames).ConfigureAwait(false);

                case "games.listChannels":
                    return await Task.Run(GameCatalogService.ListAvailableChannels).ConfigureAwait(false);

                case "games.select":
                {
                    var iconName = RequireString(args, "iconName");
                    await _preferenceFiles.StartNew(() =>
                    {
                        _selectedIconName = iconName;
                        TalosUiPreferences.Update(p => p.SelectedIconName = iconName);
                    }).ConfigureAwait(false);
                    return iconName;
                }

                case "games.add":
                {
                    var iconName = RequireString(args, "iconName");
                    return await _preferenceFiles.StartNew(() =>
                    {
                        var added = GameCatalogService.AddGame(iconName);
                        _selectedIconName = added.IconName;
                        return added;
                    }).ConfigureAwait(false);
                }

                case "games.remove":
                {
                    var iconName = RequireString(args, "iconName");
                    return await _preferenceFiles.StartNew(() =>
                    {
                        GameCatalogService.RemoveGame(iconName);
                        return GameCatalogService.ListConfiguredGames();
                    }).ConfigureAwait(false);
                }

                case "games.reorder":
                {
                    var iconNames = GetStringList(args, "iconNames");
                    return await _preferenceFiles.StartNew(() =>
                    {
                        GameCatalogService.ReorderGames(iconNames);
                        return GameCatalogService.ListConfiguredGames();
                    }).ConfigureAwait(false);
                }

                case "games.getStatus":
                    return await Task.Run(() => GameStatusService.GetCachedStatus(RequireString(args, "iconName"))).ConfigureAwait(false);

                case "games.refreshStatus":
                    return await Task.Run(() => GameStatusService.RefreshStatusAsync(RequireString(args, "iconName"))).ConfigureAwait(false);

                case "games.updateSettings":
                {
                    var iconName = RequireString(args, "iconName");
                    return await _preferenceFiles.StartNew(() => GameCatalogService.UpdateGameSettings(
                        iconName,
                        GetString(args, "rootPath"),
                        GetBool(args, "accountSwitchEnabled"),
                        GetBool(args, "customLaunchArgsEnabled"),
                        GetString(args, "customLaunchArgs"),
                        GetBool(args, "independentChannelClient"))).ConfigureAwait(false);
                }

                case "games.launch":
                {
                    var iconName = RequireString(args, "iconName");
                    var accountId = GetString(args, "accountId");
                    await GameLifecycleService.LaunchAsync(
                        iconName,
                        accountId,
                        title => _window.Dispatcher.InvokeAsync(() => _window.PickFolder(title, null)).Task,
                        isElevated: _isElevated)
                        .ConfigureAwait(false);
                    return true;
                }

                case "games.stop":
                    return await GameLifecycleService.StopAsync(RequireString(args, "iconName")).ConfigureAwait(false);

                case "games.startUpdate":
                {
                    var iconName = RequireString(args, "iconName");
                    var cancelled = false;
                    await GameLifecycleService.StartInstallOrUpdateAsync(
                        iconName,
                        title => _window.Dispatcher.InvokeAsync(() =>
                        {
                            var directory = _window.PickFolder(title, null);
                            cancelled = string.IsNullOrWhiteSpace(directory);
                            return directory;
                        }).Task)
                        .ConfigureAwait(false);
                    return !cancelled;
                }

                case "games.pauseUpdate":
                    return GameLifecycleService.PauseUpdate(RequireString(args, "iconName"));

                case "games.startPreload":
                    await GameLifecycleService.StartPreloadAsync(RequireString(args, "iconName")).ConfigureAwait(false);
                    return true;

                case "games.startRepair":
                    await GameLifecycleService.StartRepairAsync(RequireString(args, "iconName")).ConfigureAwait(false);
                    return true;

                case "games.clearCache":
                    return await Task.Run(() => GameLifecycleService.ClearDownloadCache(RequireString(args, "iconName"))).ConfigureAwait(false);

                case "tools.getState":
                    return await Task.Run(() => ToolCatalogService.GetState(RequireString(args, "iconName"))).ConfigureAwait(false);

                case "tools.probeWebsite":
                    return await WebsiteIconService.ProbeWebsiteAsync(RequireString(args, "url")).ConfigureAwait(false);

                case "tools.importIcon":
                    return await Task.Run(() => WebsiteIconService.ImportLocalIcon(RequireString(args, "filePath"))).ConfigureAwait(false);

                case "tools.addBuiltIn":
                {
                    var iconName = RequireString(args, "iconName");
                    var toolId = RequireString(args, "toolId");
                    var insertIndex = GetInt(args, "insertIndex");
                    return await _preferenceFiles.StartNew(() => new
                    {
                        state = ToolCatalogService.AddBuiltInTool(iconName, toolId, insertIndex),
                        games = GameCatalogService.ListConfiguredGames()
                    }).ConfigureAwait(false);
                }

                case "tools.addCustom":
                    return new
                    {
                        state = await ToolCatalogService.AddCustomToolAsync(
                            RequireString(args, "iconName"),
                            RequireString(args, "name"),
                            RequireString(args, "url"),
                            GetString(args, "localIconPath"),
                            GetString(args, "preFetchedIconPath"),
                            GetInt(args, "insertIndex")).ConfigureAwait(false),
                        games = GameCatalogService.ListConfiguredGames()
                    };

                case "tools.remove":
                {
                    var iconName = RequireString(args, "iconName");
                    var toolId = RequireString(args, "toolId");
                    return await _preferenceFiles.StartNew(() => new
                    {
                        state = ToolCatalogService.RemoveTool(iconName, toolId),
                        games = GameCatalogService.ListConfiguredGames()
                    }).ConfigureAwait(false);
                }

                case "tools.reorder":
                {
                    var iconName = RequireString(args, "iconName");
                    var toolIds = GetStringList(args, "toolIds");
                    return await _preferenceFiles.StartNew(() => new
                    {
                        state = ToolCatalogService.ReorderTools(iconName, toolIds),
                        games = GameCatalogService.ListConfiguredGames()
                    }).ConfigureAwait(false);
                }

                case "tools.refreshCustomIcon":
                    return new
                    {
                        state = await ToolCatalogService.RefreshCustomToolIconAsync(
                            RequireString(args, "iconName"),
                            RequireString(args, "toolId")).ConfigureAwait(false),
                        games = GameCatalogService.ListConfiguredGames()
                    };

                case "tools.reset":
                {
                    var iconName = RequireString(args, "iconName");
                    return await _preferenceFiles.StartNew(() => new
                    {
                        state = ToolCatalogService.ResetTools(iconName),
                        games = GameCatalogService.ListConfiguredGames()
                    }).ConfigureAwait(false);
                }

                case "media.getCached":
                    return await Task.Run(() => GameMediaService.GetCachedMedia(RequireString(args, "iconName"))).ConfigureAwait(false);

                case "media.refresh":
                {
                    var iconName = RequireString(args, "iconName");
                    var force = GetBool(args, "force") ?? false;
                    return await Task.Run(() => GameMediaService.RefreshMediaAsync(iconName, force)).ConfigureAwait(false);
                }

                case "media.setCustomVideo":
                {
                    var iconName = RequireString(args, "iconName");
                    var filePath = GetString(args, "filePath") ?? "";
                    return await _preferenceFiles.StartNew(() =>
                    {
                        SettingsService.SetCustomVideoBackground(iconName, filePath);
                        return GameMediaService.GetCachedMedia(iconName);
                    }).ConfigureAwait(false);
                }

                case "accounts.getState":
                    return await Task.Run(() => AccountService.GetState(RequireString(args, "iconName"))).ConfigureAwait(false);

                case "accounts.add":
                {
                    var iconName = RequireString(args, "iconName");
                    var remark = RequireString(args, "remark");
                    return await _preferenceFiles.StartNew(() => AccountService.AddAccount(iconName, remark)).ConfigureAwait(false);
                }

                case "accounts.backup":
                    return await AccountService.BackupCurrentAccountAsync(
                        RequireString(args, "iconName"),
                        RequireString(args, "accountId")).ConfigureAwait(false);

                case "accounts.switch":
                    return await AccountService.SwitchToAccountAsync(
                        RequireString(args, "iconName"),
                        RequireString(args, "accountId")).ConfigureAwait(false);

                case "accounts.setDefault":
                {
                    var iconName = RequireString(args, "iconName");
                    var accountId = RequireString(args, "accountId");
                    return await _preferenceFiles.StartNew(() => AccountService.SetDefaultAccount(iconName, accountId)).ConfigureAwait(false);
                }

                case "accounts.setEnabled":
                {
                    var iconName = RequireString(args, "iconName");
                    var accountId = RequireString(args, "accountId");
                    var enabled = GetBool(args, "enabled") ?? true;
                    return await _preferenceFiles.StartNew(() => AccountService.SetAccountEnabled(iconName, accountId, enabled)).ConfigureAwait(false);
                }

                case "accounts.rename":
                {
                    var iconName = RequireString(args, "iconName");
                    var accountId = RequireString(args, "accountId");
                    var remark = RequireString(args, "remark");
                    return await _preferenceFiles.StartNew(() => AccountService.RenameAccount(iconName, accountId, remark)).ConfigureAwait(false);
                }

                case "accounts.delete":
                {
                    var iconName = RequireString(args, "iconName");
                    var accountId = RequireString(args, "accountId");
                    return await _preferenceFiles.StartNew(() => AccountService.DeleteAccount(iconName, accountId)).ConfigureAwait(false);
                }

                case "accounts.reorder":
                {
                    var iconName = RequireString(args, "iconName");
                    var orderedIds = GetStringList(args, "orderedIds");
                    return await _preferenceFiles.StartNew(() => AccountService.ReorderAccounts(iconName, orderedIds)).ConfigureAwait(false);
                }

                case "payloads.list":
                    return await Task.Run(ServerPayloadService.ListProfiles).ConfigureAwait(false);

                case "payloads.checkIntegrity":
                    return await PayloadIntegrityService.CheckAsync(RequireString(args, "iconName")).ConfigureAwait(false);

                case "payloads.setAutoUpdate":
                    return await _preferenceFiles.StartNew(() => ServerPayloadService.SetAutoUpdate(
                        RequireString(args, "iconName"),
                        GetBool(args, "enabled") ?? false)).ConfigureAwait(false);

                case "payloads.update":
                    return await ServerPayloadService.UpdateProfilesAsync(
                        GetStringList(args, "iconNames"),
                        GetBool(args, "force") ?? false).ConfigureAwait(false);

                case "payloads.cancel":
                    ServerPayloadService.CancelUpdate();
                    return true;

                case "payloads.importFromDir":
                {
                    var dir = RequireString(args, "sourceDir");
                    return await Task.Run(() =>
                    {
                        var warnings = new List<string>();
                        var count = ServerPayloadService.ImportFromDirectory(dir, warnings);
                        return new { importedCount = count, profiles = ServerPayloadService.ListProfiles(), warnings };
                    }).ConfigureAwait(false);
                }

                case "migration.detect":
                    return await Task.Run(XelMigrationService.DetectLegacyInstallation).ConfigureAwait(false);

                case "migration.dismiss":
                    await _preferenceFiles.StartNew(XelMigrationService.DismissMigrationPrompt).ConfigureAwait(false);
                    return true;

                case "migration.import":
                {
                    var opts = args.HasValue
                        ? JsonSerializer.Deserialize<ImportLegacyOptions>(args.Value.GetRawText(), JsonOptions)
                        : new ImportLegacyOptions();
                    return await XelMigrationService.ImportLegacyDataAsync(opts).ConfigureAwait(false);
                }

                case "settings.get":
                    return await _preferenceFiles.StartNew(() => SettingsService.GetSettings(_isElevated)).ConfigureAwait(false);

                case "settings.update":
                {
                    var reqObj = args.HasValue
                        ? JsonSerializer.Deserialize<UpdateSettingsRequest>(args.Value.GetRawText(), JsonOptions)
                        : new UpdateSettingsRequest();
                    var updated = await _preferenceFiles.StartNew(() => SettingsService.UpdateSettings(reqObj, _isElevated));
                    await _window.Dispatcher.InvokeAsync(() =>
                    {
                        _window.ApplyTrayVisibility(updated.ShowTrayIcon);
                        _window.SetLowResourceMode(updated.LowResourceMode);
                    });
                    return updated;
                }

                case "settings.openDir":
                {
                    var kind = GetString(args, "kind") ?? "";
                    var path = GetString(args, "path") ?? "";
                    var target = kind switch
                    {
                        "config" => LauncherPaths.DefaultConfigDir,
                        "payloads" => LauncherPaths.PayloadRootDir,
                        "logs" => LauncherPaths.LogsDir,
                        _ => path
                    };
                    SettingsService.OpenInExplorer(target, createIfMissing: kind is "config" or "payloads" or "logs");
                    return true;
                }

                case "logs.get":
                {
                    var maxLines = GetInt(args, "maxLines") ?? 400;
                    return await Task.Run(() => SettingsService.GetLogsText(maxLines)).ConfigureAwait(false);
                }

                case "sign.getSkyland":
                    return await Task.Run(SignService.GetSkylandState).ConfigureAwait(false);

                case "sign.skylandCreateQr":
                    return await SignService.CreateSkylandQrAsync().ConfigureAwait(false);

                case "sign.skylandPollQr":
                {
                    // Finish the network attempt before the UI's 30-second RPC deadline.
                    using var poll = new CancellationTokenSource(TimeSpan.FromSeconds(25));
                    return await SignService.PollSkylandQrAsync(RequireString(args, "scanId"), poll.Token)
                        .ConfigureAwait(false);
                }

                case "sign.skylandSendCode":
                    await SignService.SendSkylandPhoneCodeAsync(RequireString(args, "phone")).ConfigureAwait(false);
                    return true;

                case "sign.skylandLoginCode":
                    return await SignService.LoginSkylandByPhoneCodeAsync(
                        RequireString(args, "phone"),
                        RequireString(args, "code")).ConfigureAwait(false);

                case "sign.skylandLoginPassword":
                    return await SignService.LoginSkylandByPasswordAsync(
                        RequireString(args, "phone"),
                        RequireString(args, "password")).ConfigureAwait(false);

                case "sign.skylandAddTokens":
                {
                    var tokens = RequireString(args, "tokens");
                    return await _preferenceFiles.StartNew(() => SignService.AppendSkylandTokens(tokens)).ConfigureAwait(false);
                }

                case "sign.skylandRemoveToken":
                {
                    var index = GetInt(args, "index") ?? -1;
                    return await _preferenceFiles.StartNew(() => SignService.RemoveSkylandToken(index)).ConfigureAwait(false);
                }

                case "sign.skylandClearTokens":
                    return await _preferenceFiles.StartNew(SignService.ClearSkylandTokens).ConfigureAwait(false);

                case "sign.skylandSignNow":
                    return await SignService.SignSkylandNowAsync().ConfigureAwait(false);

                case "sign.skylandUpdateSettings":
                {
                    var signEnabled = GetBool(args, "signEnabled");
                    var startupSignEnabled = GetBool(args, "startupSignEnabled");
                    return await _preferenceFiles.StartNew(() => SignService.UpdateSkylandSettings(signEnabled, startupSignEnabled)).ConfigureAwait(false);
                }

                case "sign.skylandClearLogs":
                    return await _preferenceFiles.StartNew(SignService.ClearSkylandLogs).ConfigureAwait(false);

                case "sign.getSkport":
                    return await Task.Run(SignService.GetSkportState).ConfigureAwait(false);

                case "sign.skportLoginPassword":
                    return await SignService.LoginSkportByPasswordAsync(
                        RequireString(args, "account"),
                        RequireString(args, "password")).ConfigureAwait(false);

                case "sign.skportAddTokens":
                {
                    var tokens = RequireString(args, "tokens");
                    return await _preferenceFiles.StartNew(() => SignService.AppendSkportTokens(tokens)).ConfigureAwait(false);
                }

                case "sign.skportRemoveToken":
                {
                    var index = GetInt(args, "index") ?? -1;
                    return await _preferenceFiles.StartNew(() => SignService.RemoveSkportToken(index)).ConfigureAwait(false);
                }

                case "sign.skportClearTokens":
                    return await _preferenceFiles.StartNew(SignService.ClearSkportTokens).ConfigureAwait(false);

                case "sign.skportSignNow":
                    return await SignService.SignSkportNowAsync().ConfigureAwait(false);

                case "sign.skportUpdateSettings":
                {
                    var signEnabled = GetBool(args, "signEnabled");
                    var startupSignEnabled = GetBool(args, "startupSignEnabled");
                    return await _preferenceFiles.StartNew(() => SignService.UpdateSkportSettings(signEnabled, startupSignEnabled)).ConfigureAwait(false);
                }

                case "sign.skportClearLogs":
                    return await _preferenceFiles.StartNew(SignService.ClearSkportLogs).ConfigureAwait(false);

                case "playtime.getStats":
                    return await Task.Run(PlaytimeService.GetStats).ConfigureAwait(false);

                case "dashboard.get":
                    return await Task.Run(() => DashboardService.GetCachedDashboard(RequireString(args, "iconName"))).ConfigureAwait(false);

                case "dashboard.refresh":
                    return await Task.Run(() => DashboardService.RefreshDashboardAsync(
                        RequireString(args, "iconName"),
                        GetBool(args, "force") ?? false)).ConfigureAwait(false);

                case "dashboard.switchRole":
                    return await DashboardService.SwitchRoleAsync(
                        RequireString(args, "iconName"),
                        GetInt(args, "direction") ?? 1).ConfigureAwait(false);

                case "dashboard.setExpanded":
                    return await _preferenceFiles.StartNew(() => DashboardService.SetExpanded(
                        RequireString(args, "iconName"),
                        GetBool(args, "expanded") ?? false)).ConfigureAwait(false);

                case "dashboard.setVisible":
                {
                    var iconName = RequireString(args, "iconName");
                    var visible = GetBool(args, "visible") ?? true;
                    return await _preferenceFiles.StartNew(() => DashboardService.SetVisible(iconName, visible)).ConfigureAwait(false);
                }

                default:
                    throw new NotSupportedException($"Unknown RPC method: {method}");
            }
        }

        private void OnGameStatusChanged(GameStatusDto status) =>
            PushEvent("game:statusChanged", status);

        private void OnMediaUpdated(GameMediaDto media) =>
            PushEvent("game:mediaUpdated", media);

        private void OnOperationProgress(OperationProgressEvent progress) =>
            PushEvent("game:operationProgress", progress);

        private void OnPayloadProgress(PayloadProgressEvent progress) =>
            PushEvent("payload:progress", progress);

        private void OnSignProgress(SignProgressEvent progress) =>
            PushEvent("sign:progress", progress);

        private void OnDashboardUpdated(GameDashboardDto dashboard) =>
            PushEvent("dashboard:updated", dashboard);

        private void OnToastRequested(string kind, string message) =>
            PushEvent("app:toast", new { kind, message });

        private void OnPostLaunchWindowAction(string action)
        {
            _window.Dispatcher.BeginInvoke(() =>
            {
                switch (action)
                {
                    case "close":
                        _window.ForceQuit();
                        break;
                    case "hideToTray":
                        _window.HideToTray();
                        break;
                }
            });
        }

        private void OnRestoreWindowRequested()
        {
            _window.Dispatcher.BeginInvoke(() => _window.ShowFromTray());
        }

        private static string RequireString(JsonElement? el, string key)
        {
            var value = GetString(el, key);
            if (string.IsNullOrWhiteSpace(value))
                throw new ArgumentException($"Missing required parameter: {key}");
            return value;
        }

        private static string GetString(JsonElement? el, string key)
        {
            if (el == null || el.Value.ValueKind != JsonValueKind.Object) return null;
            if (el.Value.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.String)
                return prop.GetString();
            return null;
        }

        private static bool? GetBool(JsonElement? el, string key)
        {
            if (el == null || el.Value.ValueKind != JsonValueKind.Object) return null;
            if (el.Value.TryGetProperty(key, out var prop) &&
                (prop.ValueKind == JsonValueKind.True || prop.ValueKind == JsonValueKind.False))
                return prop.GetBoolean();
            return null;
        }

        private static int? GetInt(JsonElement? el, string key)
        {
            if (el == null || el.Value.ValueKind != JsonValueKind.Object) return null;
            if (el.Value.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.Number &&
                prop.TryGetInt32(out var val))
                return val;
            return null;
        }

        private static List<string> GetStringList(JsonElement? el, string key)
        {
            var list = new List<string>();
            if (el == null || el.Value.ValueKind != JsonValueKind.Object) return list;
            if (el.Value.TryGetProperty(key, out var prop) && prop.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in prop.EnumerateArray())
                {
                    if (item.ValueKind == JsonValueKind.String)
                    {
                        var val = item.GetString();
                        if (!string.IsNullOrWhiteSpace(val)) list.Add(val);
                    }
                }
            }
            return list;
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            GameStatusService.StatusChanged -= OnGameStatusChanged;
            GameMediaService.MediaUpdated -= OnMediaUpdated;
            GameLifecycleService.OperationProgress -= OnOperationProgress;
            GameLifecycleService.ToastRequested -= OnToastRequested;
            GameLifecycleService.PostLaunchWindowActionRequested -= OnPostLaunchWindowAction;
            GameLifecycleService.RestoreWindowRequested -= OnRestoreWindowRequested;
            ServerPayloadService.ProgressChanged -= OnPayloadProgress;
            SignService.SignProgress -= OnSignProgress;
            DashboardService.DashboardUpdated -= OnDashboardUpdated;
            GameStatusService.StopMonitor();
            if (_webView != null)
            {
                try { _webView.WebMessageReceived -= OnWebMessageReceived; }
                catch (Exception ex) { LogHelper.LogError(ex, "BridgeDispatcher.DetachWebView"); }
                _webView = null;
            }
        }
    }
}
