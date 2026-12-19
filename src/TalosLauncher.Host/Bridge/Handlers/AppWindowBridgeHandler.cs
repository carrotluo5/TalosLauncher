using System;
using System.Diagnostics;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Bridge;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;

namespace TalosLauncher.Host.Bridge.Handlers
{
    public sealed class AppWindowBridgeHandler : IBridgeMethodHandler
    {
        private readonly MainWindow _window;
        private readonly AppUpdateService _appUpdates;
        private readonly Action<string, object> _pushEvent;
        private int _startupAutoSignStarted;
        private int _installingAppUpdate;

        public AppWindowBridgeHandler(
            MainWindow window,
            AppUpdateService appUpdates,
            Action<string, object> pushEvent)
        {
            _window = window ?? throw new ArgumentNullException(nameof(window));
            _appUpdates = appUpdates ?? throw new ArgumentNullException(nameof(appUpdates));
            _pushEvent = pushEvent ?? throw new ArgumentNullException(nameof(pushEvent));
        }

        public bool CanHandle(string method) =>
            method.StartsWith("app.", StringComparison.Ordinal) ||
            method.StartsWith("window.", StringComparison.Ordinal) ||
            method.StartsWith("dialog.", StringComparison.Ordinal);

        public async Task<object> HandleAsync(string method, JsonElement? args, BridgeExecutionContext ctx)
        {
            switch (method)
            {
                case "app.getBootState":
                {
                    var boot = await ctx.RunPreferenceAsync(() =>
                    {
                        var snapshot = LauncherBootState.Load(ctx.IsElevated);
                        ctx.SelectedIconName = snapshot.SelectedIconName;
                        return snapshot;
                    }).ConfigureAwait(false);

                    if (Interlocked.Exchange(ref _startupAutoSignStarted, 1) == 0)
                    {
                        _ = Task.Run(async () =>
                        {
                            var notes = await SignService.RunStartupDueAutoSignsAsync().ConfigureAwait(false);
                            foreach (var (success, message) in notes)
                            {
                                _pushEvent("app:toast", new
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
                    var url = BridgeArgReader.GetString(args, "url");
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
                    return await _window.Dispatcher.InvokeAsync(() =>
                    {
                        _window.ToggleMaximize();
                        return _window.GetWindowStateDto();
                    });

                case "window.close":
                {
                    var force = BridgeArgReader.GetBool(args, "force") ?? false;
                    await _window.Dispatcher.InvokeAsync(() => _window.RequestClose(force));
                    return true;
                }

                case "window.getState":
                    return await _window.Dispatcher.InvokeAsync(() => _window.GetWindowStateDto());

                case "window.setOverlayMode":
                {
                    var active = BridgeArgReader.GetBool(args, "active") ?? false;
                    if (_window.Dispatcher.CheckAccess()) _window.SetOverlayMode(active);
                    else await _window.Dispatcher.InvokeAsync(() => _window.SetOverlayMode(active));
                    return true;
                }

                case "window.relaunchAsAdmin":
                    await _window.Dispatcher.InvokeAsync(() => Program.RelaunchAsAdministrator());
                    return true;

                case "dialog.pickFolder":
                {
                    var title = BridgeArgReader.GetString(args, "title");
                    var initialDir = BridgeArgReader.GetString(args, "initialDirectory");
                    return await _window.Dispatcher.InvokeAsync(() => _window.PickFolder(title, initialDir));
                }

                case "dialog.pickVideoFile":
                {
                    var title = BridgeArgReader.GetString(args, "title");
                    return await _window.Dispatcher.InvokeAsync(() => _window.PickVideoFile(title));
                }

                case "dialog.pickImageFile":
                {
                    var title = BridgeArgReader.GetString(args, "title");
                    return await _window.Dispatcher.InvokeAsync(() => _window.PickImageFile(title));
                }

                default:
                    throw new NotSupportedException($"Unknown RPC method: {method}");
            }
        }
    }
}
