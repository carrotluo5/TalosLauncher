using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using Media = System.Windows.Media;
using MediaAnim = System.Windows.Media.Animation;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using TalosLauncher.Core.Services;
using TalosLauncher.Host.Bridge;
using XelLauncher.Helpers;
using WinForms = System.Windows.Forms;

namespace TalosLauncher.Host
{
    public partial class MainWindow : Window
    {
        private const int WmNclButtonDown = 0x00A1;
        private const int HtCaption = 0x0002;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        private readonly bool _isElevated;
        private readonly bool _startHidden;
        private readonly BridgeDispatcher _bridge;
        private readonly WebViewGhostWindowGuard _ghostWindowGuard;
        private readonly WebViewResourcePolicy _webViewResources = new();
        private WinForms.NotifyIcon _trayIcon;
        private TrayMenuWindow _trayMenu;
        private bool _forceClosing;
        private bool _isHiddenToTray;
        private bool _lowResourceMode;
        private bool _overlayActive;

        public MainWindow(bool isElevated, bool startHidden = false)
        {
            _isElevated = isElevated;
            _startHidden = startHidden;
            InitializeComponent();
            WebView.DefaultBackgroundColor = Color.Transparent;
            ApplyIslandClip();

            _bridge = new BridgeDispatcher(this, isElevated);
            _ghostWindowGuard = new WebViewGhostWindowGuard(Dispatcher);

            StateChanged += OnWindowStateChanged;
            LocationChanged += (_, _) => _ghostWindowGuard.EnforceAll();
            SizeChanged += (_, _) => _ghostWindowGuard.EnforceAll();
            IsVisibleChanged += (_, _) =>
            {
                _ghostWindowGuard.EnforceAll();
                _ghostWindowGuard.ScheduleDeferredEnforce();
            };
            Deactivated += (_, _) =>
            {
                _ghostWindowGuard.EnforceAll();
                _ghostWindowGuard.ScheduleDeferredEnforce();
            };
            Loaded += OnWindowLoaded;
            Closing += OnWindowClosing;

            InitializeTrayIcon();
            ApplyTrayVisibility(ConfigHelper.Load().ShowTrayIcon);
        }

        private async void OnWindowLoaded(object sender, RoutedEventArgs e)
        {
            if (_startHidden)
            {
                HideToTray();
            }

            await InitializeWebViewAsync();
        }

        private async Task InitializeWebViewAsync()
        {
            try
            {
                Directory.CreateDirectory(LauncherPaths.WebView2UserDataDir);
                Directory.CreateDirectory(LauncherPaths.GameCoversDir);
                Directory.CreateDirectory(LauncherPaths.CustomMediaDir);
                Directory.CreateDirectory(LauncherPaths.CustomToolIconsDir);

                var wwwrootDir = Path.Combine(AppContext.BaseDirectory, "wwwroot");
                Directory.CreateDirectory(wwwrootDir);

                var iconsDir = Path.Combine(AppContext.BaseDirectory, "Resources", "Icon");
                Directory.CreateDirectory(iconsDir);

                Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "00FFFFFF");

                var env = await CoreWebView2Environment.CreateAsync(
                    browserExecutableFolder: null,
                    userDataFolder: LauncherPaths.WebView2UserDataDir);

                if (_forceClosing) return;
                await WebView.EnsureCoreWebView2Async(env);
                if (_forceClosing) return;
                WebView.DefaultBackgroundColor = Color.Transparent;

                var core = WebView.CoreWebView2;
                _ghostWindowGuard.Attach(core.BrowserProcessId);
                core.Settings.AreDefaultContextMenusEnabled = Debugger.IsAttached;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDevToolsEnabled = true;
                core.Settings.AreBrowserAcceleratorKeysEnabled = Debugger.IsAttached;
                core.Settings.IsZoomControlEnabled = false;

                core.SetVirtualHostNameToFolderMapping(
                    "app.talos.local",
                    wwwrootDir,
                    CoreWebView2HostResourceAccessKind.Allow);
                core.SetVirtualHostNameToFolderMapping(
                    "covers.talos.local",
                    LauncherPaths.GameCoversDir,
                    CoreWebView2HostResourceAccessKind.Allow);
                core.SetVirtualHostNameToFolderMapping(
                    "icons.talos.local",
                    iconsDir,
                    CoreWebView2HostResourceAccessKind.Allow);
                core.SetVirtualHostNameToFolderMapping(
                    "media.talos.local",
                    LauncherPaths.CustomMediaDir,
                    CoreWebView2HostResourceAccessKind.Allow);
                core.SetVirtualHostNameToFolderMapping(
                    "toolicons.talos.local",
                    LauncherPaths.CustomToolIconsDir,
                    CoreWebView2HostResourceAccessKind.Allow);

                var devUrl = Environment.GetEnvironmentVariable("TALOS_DEV_URL");
                Uri devUri = null;
                if (!string.IsNullOrWhiteSpace(devUrl))
                    Uri.TryCreate(devUrl, UriKind.Absolute, out devUri);

                core.NavigationStarting += (_, args) =>
                {
                    if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out var uri)) return;
                    if (IsAllowedInternalUri(uri, devUri)) return;

                    args.Cancel = true;
                    OpenExternalUri(uri);
                };

                core.NewWindowRequested += (_, args) =>
                {
                    args.Handled = true;
                    if (Uri.TryCreate(args.Uri, UriKind.Absolute, out var uri))
                        OpenExternalUri(uri);
                };

                core.NavigationCompleted += (_, _) => Dispatcher.BeginInvoke(() =>
                {
                    _ghostWindowGuard.EnforceAll();
                    _ghostWindowGuard.ScheduleDeferredEnforce();
                    // Navigation can wake a hidden WebView after the initial tray suspension.
                    UpdateWebViewActivity();
                });

                _bridge.AttachWebView(core);

                if (devUri != null)
                {
                    WebView.Source = devUri;
                }
                else
                {
                    var indexPath = Path.Combine(wwwrootDir, "index.html");
                    if (File.Exists(indexPath))
                    {
                        WebView.Source = new Uri("https://app.talos.local/index.html");
                    }
                    else
                    {
                        core.NavigateToString(
                            "<html><body style='background:#0A0C10;color:#E5E7EB;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div><h2>TalosLauncher Host Ready</h2><p>Frontend assets not found in wwwroot/.</p></div></body></html>");
                    }
                }

                LogHelper.Log("WebView2 initialized cleanly.");

                if (_isHiddenToTray || WindowState == WindowState.Minimized)
                {
                    WebView.Visibility = Visibility.Collapsed;
                    _ghostWindowGuard.EnforceAll();
                    _ghostWindowGuard.ScheduleDeferredEnforce();
                    UpdateWebViewActivity();
                }
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, "WebView2 initialization failed");
                if (_forceClosing) return;
                MessageBox.Show(
                    $"初始化 WebView2 失败：{ex.Message}",
                    "TalosLauncher",
                    MessageBoxButton.OK,
                    MessageBoxImage.Error);
            }
        }

        private static bool IsAllowedInternalUri(Uri uri, Uri devUri)
        {
            if (uri.Scheme is "about" or "data" or "blob")
                return true;

            if (uri.Host.EndsWith(".talos.local", StringComparison.OrdinalIgnoreCase))
                return true;

            if (devUri != null &&
                string.Equals(uri.Scheme, devUri.Scheme, StringComparison.OrdinalIgnoreCase) &&
                string.Equals(uri.Host, devUri.Host, StringComparison.OrdinalIgnoreCase) &&
                uri.Port == devUri.Port)
                return true;

            return false;
        }

        private static void OpenExternalUri(Uri uri)
        {
            if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return;
            try
            {
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, "OpenExternalUri");
            }
        }

        public void StartNativeDrag()
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            ReleaseCapture();
            SendMessage(hwnd, WmNclButtonDown, new IntPtr(HtCaption), IntPtr.Zero);
        }

        private void ApplyIslandClip()
        {
            if (WebView == null) return;

            var group = new Media.GeometryGroup();
            group.Children.Add(new Media.RectangleGeometry(new Rect(12, 12, 94, 716), 16, 16));
            group.Children.Add(new Media.RectangleGeometry(new Rect(116, 12, 1152, 716), 16, 16));
            group.Freeze();
            WebView.Clip = group;
        }

        public void SetOverlayMode(bool active)
        {
            if (_forceClosing || OuterGlassDimmer == null || _overlayActive == active) return;
            _overlayActive = active;

            var animation = new MediaAnim.DoubleAnimation
            {
                From = OuterGlassDimmer.Opacity,
                To = active ? 1.0 : 0.0,
                Duration = new Duration(TimeSpan.FromMilliseconds(200)),
                EasingFunction = new MediaAnim.CubicEase { EasingMode = MediaAnim.EasingMode.EaseOut }
            };
            OuterGlassDimmer.BeginAnimation(OpacityProperty, animation, MediaAnim.HandoffBehavior.SnapshotAndReplace);
        }

        private void OuterGlassShell_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
        {
            if (e.LeftButton != MouseButtonState.Pressed) return;
            try
            {
                DragMove();
            }
            catch
            {
            }
        }

        public void ToggleMaximize()
        {
            // Window size is fixed to match the official launcher layout; maximizing is disabled.
        }

        public object GetWindowStateDto() => new
        {
            isMaximized = WindowState == WindowState.Maximized,
            isElevated = _isElevated
        };

        public string PickFolder(string title, string initialDirectory)
        {
            var dialog = new OpenFolderDialog
            {
                Title = string.IsNullOrWhiteSpace(title) ? "选择目录" : title,
                Multiselect = false
            };
            if (!string.IsNullOrWhiteSpace(initialDirectory) && Directory.Exists(initialDirectory))
                dialog.InitialDirectory = initialDirectory;

            return dialog.ShowDialog(this) == true ? dialog.FolderName : null;
        }

        public string PickVideoFile(string title)
        {
            var dialog = new OpenFileDialog
            {
                Title = string.IsNullOrWhiteSpace(title) ? "选择背景视频" : title,
                Filter = "视频文件 (*.mp4;*.webm)|*.mp4;*.webm|所有文件 (*.*)|*.*",
                Multiselect = false
            };
            return dialog.ShowDialog(this) == true ? dialog.FileName : null;
        }

        public string PickImageFile(string title)
        {
            var dialog = new OpenFileDialog
            {
                Title = string.IsNullOrWhiteSpace(title) ? "选择工具图标" : title,
                Filter = "图片与图标 (*.png;*.jpg;*.jpeg;*.webp;*.ico;*.svg)|*.png;*.jpg;*.jpeg;*.webp;*.ico;*.svg|所有文件 (*.*)|*.*",
                Multiselect = false
            };
            return dialog.ShowDialog(this) == true ? dialog.FileName : null;
        }

        public void RequestClose(bool force)
        {
            if (force)
            {
                ForceQuit();
                return;
            }

            if (ConfigHelper.Load().MinimizeToTray)
            {
                HideToTray();
                return;
            }

            ForceQuit();
        }

        public void ForceQuit()
        {
            _forceClosing = true;
            Close();
        }

        public void SetLowResourceMode(bool enabled)
        {
            if (_forceClosing || _lowResourceMode == enabled) return;
            _lowResourceMode = enabled;
            if (enabled)
                GameStatusService.GameActivityChanged += OnGameActivityChanged;
            else
                GameStatusService.GameActivityChanged -= OnGameActivityChanged;
            UpdateWebViewActivity();
        }

        private void OnGameActivityChanged()
        {
            if (!Dispatcher.HasShutdownStarted)
                Dispatcher.BeginInvoke(UpdateWebViewActivity);
        }

        private async void UpdateWebViewActivity()
        {
            if (_forceClosing) return;
            try
            {
                var core = WebView?.CoreWebView2;
                if (core == null) return;
                await _webViewResources.ApplyAsync(
                    _isHiddenToTray, WindowState == WindowState.Minimized,
                    _lowResourceMode, _lowResourceMode && GameStatusService.AnyGameRunning,
                    async () =>
                    {
                        // Let the composition controller observe Visibility.Collapsed before suspending.
                        await System.Windows.Threading.Dispatcher.Yield(System.Windows.Threading.DispatcherPriority.Background);
                        if (_forceClosing || !_webViewResources.ShouldSuspend || WebView.IsVisible)
                            return false;
                        return core.IsSuspended || await core.TrySuspendAsync();
                    },
                    () =>
                    {
                        if (core.IsSuspended) core.Resume();
                    });
            }
            catch (Exception ex)
            {
                // Suspension is optional. A closing or unsupported runtime must not prevent restore.
                if (!_forceClosing)
                    LogHelper.LogError(ex, "MainWindow.UpdateWebViewActivity");
            }
        }

        public void HideToTray()
        {
            _isHiddenToTray = true;
            ApplyTrayVisibility(true);
            if (WebView != null)
                WebView.Visibility = Visibility.Collapsed;
            Hide();
            _ghostWindowGuard.EnforceAll();
            _ghostWindowGuard.ScheduleDeferredEnforce();
            UpdateWebViewActivity();
        }

        public void ShowFromTray()
        {
            _isHiddenToTray = false;
            if (WebView != null)
                WebView.Visibility = Visibility.Visible;
            if (!IsVisible)
                Show();
            if (WindowState == WindowState.Minimized)
                WindowState = WindowState.Normal;
            UpdateWebViewActivity();
            Activate();
            Topmost = true;
            Topmost = false;
            Focus();
            ApplyTrayVisibility(ConfigHelper.Load().ShowTrayIcon);
            _ghostWindowGuard.EnforceAll();
            _ghostWindowGuard.ScheduleDeferredEnforce();
        }

        public void ApplyTrayVisibility(bool show)
        {
            if (_trayIcon != null)
                _trayIcon.Visible = show || _isHiddenToTray;
        }

        private void InitializeTrayIcon()
        {
            var talosIco = Path.Combine(AppContext.BaseDirectory, "Resources", "Icon", "talos.ico");
            var fallbackIco = Path.Combine(AppContext.BaseDirectory, "Resources", "Icon", "icon.ico");
            var icoPath = File.Exists(talosIco) ? talosIco : fallbackIco;
            Icon trayIco = File.Exists(icoPath)
                ? new Icon(icoPath)
                : SystemIcons.Application;

            _trayIcon = new WinForms.NotifyIcon
            {
                Icon = trayIco,
                Text = "TalosLauncher",
                Visible = false
            };
            _trayIcon.MouseUp += (_, e) =>
            {
                if (e.Button == WinForms.MouseButtons.Right)
                    Dispatcher.Invoke(ShowTrayMenu);
            };
            _trayIcon.DoubleClick += (_, _) => Dispatcher.Invoke(() =>
            {
                _trayMenu?.HideMenu();
                ShowFromTray();
            });
        }

        private void ShowTrayMenu()
        {
            if (_trayMenu == null)
            {
                _trayMenu = new TrayMenuWindow();
                _trayMenu.ToggleWindowRequested += () =>
                {
                    if (IsVisible && WindowState != WindowState.Minimized)
                        HideToTray();
                    else
                        ShowFromTray();
                };
                _trayMenu.OpenSettingsRequested += () =>
                {
                    ShowFromTray();
                    _bridge.PushEvent("app:openModal", new
                    {
                        modal = "globalSettings",
                        tab = "general"
                    });
                };
                _trayMenu.ExitRequested += ForceQuit;
            }

            var isMainVisible = IsVisible && WindowState != WindowState.Minimized;
            var appVersion = typeof(MainWindow).Assembly.GetName().Version?.ToString(3);
            _trayMenu.ShowNearCursor(isMainVisible, appVersion, _isElevated);
        }

        private void OnWindowStateChanged(object sender, EventArgs e)
        {
            if (WindowState == WindowState.Maximized)
            {
                WindowState = WindowState.Normal;
                return;
            }

            if (WindowState == WindowState.Minimized)
            {
                if (WebView != null)
                    WebView.Visibility = Visibility.Collapsed;
                _ghostWindowGuard.EnforceAll();
                _ghostWindowGuard.ScheduleDeferredEnforce();
            }
            else if (WindowState == WindowState.Normal && IsVisible && !_isHiddenToTray)
            {
                if (WebView != null)
                    WebView.Visibility = Visibility.Visible;
                _ghostWindowGuard.EnforceAll();
            }

            RootGrid.Margin = new Thickness(0);
            _bridge.PushEvent("window:stateChanged", GetWindowStateDto());
            UpdateWebViewActivity();
        }

        private void OnWindowClosing(object sender, System.ComponentModel.CancelEventArgs e)
        {
            if (!_forceClosing && ConfigHelper.Load().MinimizeToTray)
            {
                e.Cancel = true;
                HideToTray();
                return;
            }

            _forceClosing = true;
            GameStatusService.GameActivityChanged -= OnGameActivityChanged;
            _webViewResources.Dispose();
            _ghostWindowGuard.Dispose();
            _bridge.Dispose();
            GamePlaytime.Flush(stopTracking: true);
            try
            {
                WebView?.Dispose();
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, "MainWindow.DisposeWebView");
            }
            if (_trayMenu != null)
            {
                _trayMenu.ForceClose();
                _trayMenu = null;
            }
            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
                _trayIcon = null;
            }

            Application.Current?.Shutdown();
        }
    }
}
