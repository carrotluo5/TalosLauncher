using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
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
        private string _selectedIconName = "";
        private bool _disposed;

        public BridgeDispatcher(MainWindow window, bool isElevated)
        {
            _window = window ?? throw new ArgumentNullException(nameof(window));
            _isElevated = isElevated;
            _selectedIconName = TalosUiPreferences.Load().SelectedIconName ?? "";

            GameStatusService.StatusChanged += OnGameStatusChanged;
            GameMediaService.MediaUpdated += OnMediaUpdated;
            GameLifecycleService.OperationProgress += OnOperationProgress;
            GameLifecycleService.ToastRequested += OnToastRequested;
            GameLifecycleService.PostLaunchWindowActionRequested += OnPostLaunchWindowAction;
            GameLifecycleService.RestoreWindowRequested += OnRestoreWindowRequested;
            ServerPayloadService.ProgressChanged += OnPayloadProgress;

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
                    var selected = !string.IsNullOrWhiteSpace(settings.SelectedIconName) &&
                                   games.Any(g => string.Equals(g.IconName, settings.SelectedIconName, StringComparison.OrdinalIgnoreCase))
                        ? settings.SelectedIconName
                        : games.FirstOrDefault()?.IconName ?? "";
                    _selectedIconName = selected;

                    return new
                    {
                        settings,
                        games,
                        channels,
                        migration,
                        selectedIconName = selected,
                        windowState = _window.GetWindowStateDto()
                    };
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
                        title => _window.Dispatcher.InvokeAsync(() => _window.PickFolder(title, null)).Task)
                        .ConfigureAwait(false);
                    return true;
                }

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
                    case "minimize":
                        _window.WindowState = System.Windows.WindowState.Minimized;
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
            GameStatusService.StopMonitor();
        }
    }
}
