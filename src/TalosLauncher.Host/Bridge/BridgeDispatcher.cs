using System;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using LauncherKit.Core.Bridge;
using Microsoft.Web.WebView2.Core;
using TalosLauncher.Core.Bridge;
using TalosLauncher.Core.Bridge.Handlers;
using TalosLauncher.Core.Models;
using TalosLauncher.Core.Services;
using TalosLauncher.Host.Bridge.Handlers;
using XelLauncher.Helpers;

namespace TalosLauncher.Host.Bridge
{
    public sealed class BridgeDispatcher : IDisposable
    {
        private readonly MainWindow _window;
        private readonly AppUpdateService _appUpdates;
        private readonly BridgeExecutionContext _context;
        private readonly BridgeRpcProcessor<BridgeExecutionContext> _processor;
        private int _startupMaintenanceStarted;
        private CoreWebView2 _webView;
        private volatile bool _disposed;

        public BridgeDispatcher(MainWindow window, bool isElevated)
        {
            _window = window ?? throw new ArgumentNullException(nameof(window));
            var assembly = typeof(BridgeDispatcher).Assembly;
            var repository = assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
                .FirstOrDefault(attribute => attribute.Key == "GitHubRepository")?.Value;
            _appUpdates = new AppUpdateService(repository, assembly.GetName().Version.ToString(3));

            _context = new BridgeExecutionContext(
                isElevated,
                pickFolderAsync: title => _window.Dispatcher.InvokeAsync(() => _window.PickFolder(title, null)).Task,
                applySettingsToHostAsync: updated => _window.Dispatcher.InvokeAsync(() =>
                {
                    _window.ApplyTrayVisibility(updated.ShowTrayIcon);
                    _window.SetLowResourceMode(updated.LowResourceMode);
                }).Task);

            _processor = new BridgeRpcProcessor<BridgeExecutionContext>(_context, new IBridgeMethodHandler<BridgeExecutionContext>[]
            {
                new AppWindowBridgeHandler(_window, _appUpdates, PushEvent),
                new GamesBridgeHandler(),
                new ToolsMediaBridgeHandler(),
                new AccountsBridgeHandler(),
                new PayloadsSettingsBridgeHandler(),
                new SignDashboardBridgeHandler()
            }, _context.JsonOptions, LogHelper.LogError);

            GameStatusService.StatusChanged += OnGameStatusChanged;
            GameMediaService.MediaUpdated += OnMediaUpdated;
            GameLifecycleService.OperationProgress += OnOperationProgress;
            GameLifecycleService.ToastRequested += OnToastRequested;
            GameLifecycleService.PostLaunchWindowActionRequested += OnPostLaunchWindowAction;
            GameLifecycleService.RestoreWindowRequested += OnRestoreWindowRequested;
            ServerPayloadService.ProgressChanged += OnPayloadProgress;
            SignService.SignProgress += OnSignProgress;
            DashboardService.DashboardUpdated += OnDashboardUpdated;

            GameStatusService.StartMonitor(() => _context.SelectedIconName);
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
            var json = _processor.SerializeEvent(eventName, payload);
            PostToWebView(json);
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
            var (response, method) = await _processor.ProcessRequestAsync(rawJson).ConfigureAwait(false);
            if (response != null)
                PostToWebView(_processor.SerializeResponse(response));

            if (method == "app.installUpdate")
                _ = _window.Dispatcher.BeginInvoke(_window.ForceQuit);
            else if (method == "app.getBootState" && Interlocked.Exchange(ref _startupMaintenanceStarted, 1) == 0)
            {
                _ = Task.Run(() =>
                {
                    _appUpdates.CompleteSuccessfulStartup();
                    try { BilibiliAccountVaultService.BackupKnownOnStartup(); }
                    catch (Exception ex) { LogHelper.LogError(ex, "BiliAccountVault.StartupBackup"); }
                });
            }
        }

        private void PostToWebView(string json)
        {
            if (_disposed) return;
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
