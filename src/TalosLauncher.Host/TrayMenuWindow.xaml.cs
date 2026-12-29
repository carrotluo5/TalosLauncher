using System;
using System.ComponentModel;
using System.Windows;
using System.Windows.Input;
using LauncherKit.Host.Wpf;

namespace TalosLauncher.Host
{
    public partial class TrayMenuWindow : Window
    {
        private bool _allowClose;

        public event Action ToggleWindowRequested;
        public event Action OpenSettingsRequested;
        public event Action ExitRequested;

        public TrayMenuWindow()
        {
            InitializeComponent();
            SourceInitialized += OnSourceInitialized;
            Deactivated += (_, _) => HideMenu();
            PreviewKeyDown += OnPreviewKeyDown;
            Closing += OnClosing;
        }

        public void ShowNearCursor(bool isMainWindowVisible, string appVersion, bool isElevated)
        {
            ToggleWindowText.Text = isMainWindowVisible ? "隐藏到托盘" : "显示主窗口";
            VersionText.Text = string.IsNullOrWhiteSpace(appVersion) ? "" : $"v{appVersion}";
            AdminBadge.Visibility = isElevated ? Visibility.Visible : Visibility.Collapsed;

            TrayFlyoutHelper.ShowNearCursor(this, RootCard, CardTranslate);
        }

        public void HideMenu()
        {
            if (IsVisible)
                Hide();
        }

        public void ForceClose()
        {
            _allowClose = true;
            Close();
        }

        private void OnSourceInitialized(object sender, EventArgs e) =>
            TrayFlyoutHelper.ApplyToolWindowStyle(this);

        private void OnPreviewKeyDown(object sender, KeyEventArgs e)
        {
            if (e.Key == Key.Escape)
            {
                e.Handled = true;
                HideMenu();
            }
        }

        private void OnClosing(object sender, CancelEventArgs e)
        {
            if (_allowClose) return;
            e.Cancel = true;
            Hide();
        }

        private void OnToggleWindowClick(object sender, RoutedEventArgs e)
        {
            HideMenu();
            ToggleWindowRequested?.Invoke();
        }

        private void OnOpenSettingsClick(object sender, RoutedEventArgs e)
        {
            HideMenu();
            OpenSettingsRequested?.Invoke();
        }

        private void OnExitClick(object sender, RoutedEventArgs e)
        {
            HideMenu();
            ExitRequested?.Invoke();
        }
    }
}
