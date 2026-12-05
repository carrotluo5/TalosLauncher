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
        private string _selectedIconName = "";
        private int _startupAutoSignStarted;
        private int _startupMaintenanceStarted;
        private int _installingAppUpdate;
        private bool _disposed;

        public BridgeDispatcher(MainWindow window, bool isElevated)
        {
            _window = window ?? throw new ArgumentNullException(nameof(window));
            _isElevated = isElevated;
            var assembly = typeof(BridgeDispatcher).Assembly;
            var repository = assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
                .FirstOrDefault(attribute => attribute.Key == "GitHubRepository")?.Value;
            _appUpdates = new AppUpdateService(repository, assembly.GetName().Version.ToString(3));
            _selectedIconName = TalosUiPreferences.Load().SelectedIconName ?? "";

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
                    var settings = SettingsService.GetSettings(_isElevated);
                    var games = GameCatalogService.ListConfiguredGames();
                    var channels = GameCatalogService.ListAvailableChannels();
                    var migration = XelMigrationService.DetectLegacyInstallation();
                    var payloads = ServerPayloadService.ListProfiles();
                    var shouldPromptPayloadOnboarding = ServerPayloadService.ShouldPromptOnboarding(
                        payloads,
                        settings.PayloadOnboardingDismissed,
                        migration.ShouldPromptImport);
                    var selected = !string.IsNullOrWhiteSpace(settings.SelectedIconName) &&
                                   games.Any(g => string.Equals(g.IconName, settings.SelectedIconName, StringComparison.OrdinalIgnoreCase))
                        ? settings.SelectedIconName
                        : games.FirstOrDefault()?.IconName ?? "";
                    _selectedIconName = selected;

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
                        settings,
                        games,
                        channels,
                        migration,
                        payloads,
                        shouldPromptPayloadOnboarding,
                        selectedIconName = selected,
                        windowState = _window.GetWindowStateDto()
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
                    await _window.Dispatcher.InvokeAsync(() => _window.SetOverlayMode(active));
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
                    return GameCatalogService.ListConfiguredGames();

                case "games.listChannels":
                    return GameCatalogService.ListAvailableChannels();

                case "games.select":
                {
                    var iconName = RequireString(args, "iconName");
                    _selectedIconName = iconName;
                    TalosUiPreferences.Update(p => p.SelectedIconName = iconName);
                    return iconName;
                }

                case "games.add":
                {
                    var iconName = RequireString(args, "iconName");
                    var added = GameCatalogService.AddGame(iconName);
                    _selectedIconName = added.IconName;
                    return added;
                }

                case "games.remove":
                {
                    var iconName = RequireString(args, "iconName");
                    GameCatalogService.RemoveGame(iconName);
                    return GameCatalogService.ListConfiguredGames();
                }

                case "games.reorder":
                {
                    var iconNames = GetStringList(args, "iconNames");
                    GameCatalogService.ReorderGames(iconNames);
                    return GameCatalogService.ListConfiguredGames();
                }

                case "games.getStatus":
                    return GameStatusService.GetCachedStatus(RequireString(args, "iconName"));

                case "games.refreshStatus":
                    return await GameStatusService.RefreshStatusAsync(RequireString(args, "iconName")).ConfigureAwait(false);

                case "games.updateSettings":
                {
                    var iconName = RequireString(args, "iconName");
                    return GameCatalogService.UpdateGameSettings(
                        iconName,
                        GetString(args, "rootPath"),
                        GetBool(args, "accountSwitchEnabled"),
                        GetBool(args, "customLaunchArgsEnabled"),
                        GetString(args, "customLaunchArgs"),
                        GetBool(args, "independentChannelClient"));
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
                    await GameLifecycleService.StartInstallOrUpdateAsync(
                        iconName,
                        title => _window.Dispatcher.InvokeAsync(() => _window.PickFolder(title, null)).Task)
                        .ConfigureAwait(false);
                    return true;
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
                    return GameLifecycleService.ClearDownloadCache(RequireString(args, "iconName"));

                case "tools.getState":
                    return ToolCatalogService.GetState(RequireString(args, "iconName"));

                case "tools.probeWebsite":
                    return await WebsiteIconService.ProbeWebsiteAsync(RequireString(args, "url")).ConfigureAwait(false);

                case "tools.importIcon":
                    return WebsiteIconService.ImportLocalIcon(RequireString(args, "filePath"));

                case "tools.addBuiltIn":
                    return new
                    {
                        state = ToolCatalogService.AddBuiltInTool(
                            RequireString(args, "iconName"),
                            RequireString(args, "toolId"),
                            GetInt(args, "insertIndex")),
                        games = GameCatalogService.ListConfiguredGames()
                    };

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
                    return new
                    {
                        state = ToolCatalogService.RemoveTool(
                            RequireString(args, "iconName"),
                            RequireString(args, "toolId")),
                        games = GameCatalogService.ListConfiguredGames()
                    };

                case "tools.reorder":
                    return new
                    {
                        state = ToolCatalogService.ReorderTools(
                            RequireString(args, "iconName"),
                            GetStringList(args, "toolIds")),
                        games = GameCatalogService.ListConfiguredGames()
                    };

                case "tools.refreshCustomIcon":
                    return new
                    {
                        state = await ToolCatalogService.RefreshCustomToolIconAsync(
                            RequireString(args, "iconName"),
                            RequireString(args, "toolId")).ConfigureAwait(false),
                        games = GameCatalogService.ListConfiguredGames()
                    };

                case "tools.reset":
                    return new
                    {
                        state = ToolCatalogService.ResetTools(RequireString(args, "iconName")),
                        games = GameCatalogService.ListConfiguredGames()
                    };

                case "media.getCached":
                    return GameMediaService.GetCachedMedia(RequireString(args, "iconName"));

                case "media.refresh":
                {
                    var iconName = RequireString(args, "iconName");
                    var force = GetBool(args, "force") ?? false;
                    return await GameMediaService.RefreshMediaAsync(iconName, force).ConfigureAwait(false);
                }

                case "media.setCustomVideo":
                {
                    var iconName = RequireString(args, "iconName");
                    var filePath = GetString(args, "filePath") ?? "";
                    SettingsService.SetCustomVideoBackground(iconName, filePath);
                    return GameMediaService.GetCachedMedia(iconName);
                }

                case "accounts.getState":
                    return AccountService.GetState(RequireString(args, "iconName"));

                case "accounts.add":
                    return AccountService.AddAccount(RequireString(args, "iconName"), RequireString(args, "remark"));

                case "accounts.backup":
                    return await AccountService.BackupCurrentAccountAsync(
                        RequireString(args, "iconName"),
                        RequireString(args, "accountId")).ConfigureAwait(false);

                case "accounts.switch":
                    return await AccountService.SwitchToAccountAsync(
                        RequireString(args, "iconName"),
                        RequireString(args, "accountId")).ConfigureAwait(false);

                case "accounts.setDefault":
                    return AccountService.SetDefaultAccount(
                        RequireString(args, "iconName"),
                        RequireString(args, "accountId"));

                case "accounts.setEnabled":
                    return AccountService.SetAccountEnabled(
                        RequireString(args, "iconName"),
                        RequireString(args, "accountId"),
                        GetBool(args, "enabled") ?? true);

                case "accounts.rename":
                    return AccountService.RenameAccount(
                        RequireString(args, "iconName"),
                        RequireString(args, "accountId"),
                        RequireString(args, "remark"));

                case "accounts.delete":
                    return AccountService.DeleteAccount(
                        RequireString(args, "iconName"),
                        RequireString(args, "accountId"));

                case "accounts.reorder":
                    return AccountService.ReorderAccounts(
                        RequireString(args, "iconName"),
                        GetStringList(args, "orderedIds"));

                case "payloads.list":
                    return ServerPayloadService.ListProfiles();

                case "payloads.setAutoUpdate":
                    return ServerPayloadService.SetAutoUpdate(
                        RequireString(args, "iconName"),
                        GetBool(args, "enabled") ?? false);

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
                    var count = ServerPayloadService.ImportFromDirectory(dir);
                    return new { importedCount = count, profiles = ServerPayloadService.ListProfiles() };
                }

                case "migration.detect":
                    return XelMigrationService.DetectLegacyInstallation();

                case "migration.dismiss":
                    XelMigrationService.DismissMigrationPrompt();
                    return true;

                case "migration.import":
                {
                    var opts = args.HasValue
                        ? JsonSerializer.Deserialize<ImportLegacyOptions>(args.Value.GetRawText(), JsonOptions)
                        : new ImportLegacyOptions();
                    return await XelMigrationService.ImportLegacyDataAsync(opts).ConfigureAwait(false);
                }

                case "settings.get":
                    return SettingsService.GetSettings(_isElevated);

                case "settings.update":
                {
                    var reqObj = args.HasValue
                        ? JsonSerializer.Deserialize<UpdateSettingsRequest>(args.Value.GetRawText(), JsonOptions)
                        : new UpdateSettingsRequest();
                    var updated = SettingsService.UpdateSettings(reqObj, _isElevated);
                    await _window.Dispatcher.InvokeAsync(() => _window.ApplyTrayVisibility(updated.ShowTrayIcon));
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
                    return SettingsService.GetLogsText(maxLines);
                }

                case "sign.getSkyland":
                    return SignService.GetSkylandState();

                case "sign.skylandCreateQr":
                    return await SignService.CreateSkylandQrAsync().ConfigureAwait(false);

                case "sign.skylandPollQr":
                    return await SignService.PollSkylandQrAsync(RequireString(args, "scanId")).ConfigureAwait(false);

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
                    return SignService.AppendSkylandTokens(RequireString(args, "tokens"));

                case "sign.skylandRemoveToken":
                    return SignService.RemoveSkylandToken(GetInt(args, "index") ?? -1);

                case "sign.skylandClearTokens":
                    return SignService.ClearSkylandTokens();

                case "sign.skylandSignNow":
                    return await SignService.SignSkylandNowAsync().ConfigureAwait(false);

                case "sign.skylandUpdateSettings":
                    return SignService.UpdateSkylandSettings(
                        GetBool(args, "signEnabled"),
                        GetBool(args, "startupSignEnabled"));

                case "sign.skylandClearLogs":
                    return SignService.ClearSkylandLogs();

                case "sign.getSkport":
                    return SignService.GetSkportState();

                case "sign.skportLoginPassword":
                    return await SignService.LoginSkportByPasswordAsync(
                        RequireString(args, "account"),
                        RequireString(args, "password")).ConfigureAwait(false);

                case "sign.skportAddTokens":
                    return SignService.AppendSkportTokens(RequireString(args, "tokens"));

                case "sign.skportRemoveToken":
                    return SignService.RemoveSkportToken(GetInt(args, "index") ?? -1);

                case "sign.skportClearTokens":
                    return SignService.ClearSkportTokens();

                case "sign.skportSignNow":
                    return await SignService.SignSkportNowAsync().ConfigureAwait(false);

                case "sign.skportUpdateSettings":
                    return SignService.UpdateSkportSettings(
                        GetBool(args, "signEnabled"),
                        GetBool(args, "startupSignEnabled"));

                case "sign.skportClearLogs":
                    return SignService.ClearSkportLogs();

                case "dashboard.get":
                    return DashboardService.GetCachedDashboard(RequireString(args, "iconName"));

                case "dashboard.refresh":
                    return await DashboardService.RefreshDashboardAsync(
                        RequireString(args, "iconName"),
                        GetBool(args, "force") ?? false).ConfigureAwait(false);

                case "dashboard.switchRole":
                    return await DashboardService.SwitchRoleAsync(
                        RequireString(args, "iconName"),
                        GetInt(args, "direction") ?? 1).ConfigureAwait(false);

                case "dashboard.setExpanded":
                    return DashboardService.SetExpanded(
                        RequireString(args, "iconName"),
                        GetBool(args, "expanded") ?? false);

                case "dashboard.setVisible":
                    return DashboardService.SetVisible(
                        RequireString(args, "iconName"),
                        GetBool(args, "visible") ?? true);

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
        }
    }
}
