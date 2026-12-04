using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using MediaAnim = System.Windows.Media.Animation;
using WinForms = System.Windows.Forms;

namespace TalosLauncher.Host
{
    public partial class TrayMenuWindow : Window
    {
        private const int GwlExStyle = -20;
        private const int WsExToolWindow = 0x00000080;
        private const int MonitorDefaultToNearest = 2;
        private const int MdtEffectiveDpi = 0;
        private const uint SwpNosize = 0x0001;
        private const uint SwpNoactivate = 0x0010;
        private static readonly IntPtr HwndTopmost = new(-1);

        [StructLayout(LayoutKind.Sequential)]
        private struct NativePoint
        {
            public int X;
            public int Y;
        }

        [DllImport("user32.dll", EntryPoint = "GetWindowLong")]
        private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLong")]
        private static extern int SetWindowLong32(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtr")]
        private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromPoint(NativePoint pt, int dwFlags);

        [DllImport("shcore.dll")]
        private static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetWindowPos(
            IntPtr hWnd,
            IntPtr hWndInsertAfter,
            int x,
            int y,
            int cx,
            int cy,
            uint uFlags);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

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

            var cursor = WinForms.Control.MousePosition;
            var work = WinForms.Screen.FromPoint(cursor).WorkingArea;
            var scale = GetScaleFactor(cursor);

            RootCard.BeginAnimation(OpacityProperty, null);
            CardTranslate.BeginAnimation(System.Windows.Media.TranslateTransform.YProperty, null);
            RootCard.Opacity = 0;
            CardTranslate.Y = 6;

            if (!IsVisible)
            {
                Left = -32000;
                Top = -32000;
                Show();
            }

            UpdateLayout();

            var widthPx = Math.Max(1, (int)Math.Ceiling(ActualWidth * scale));
            var heightPx = Math.Max(1, (int)Math.Ceiling(ActualHeight * scale));

            var minX = work.Left + 4;
            var maxX = Math.Max(minX, work.Right - widthPx - 4);
            var minY = work.Top + 4;
            var maxY = Math.Max(minY, work.Bottom - heightPx - 4);

            var targetX = cursor.X - (widthPx / 2);
            var targetY = cursor.Y - heightPx + 8;
            if (targetY < minY)
                targetY = cursor.Y - 8;

            var clampedX = Math.Clamp(targetX, minX, maxX);
            var clampedY = Math.Clamp(targetY, minY, maxY);

            var hwnd = new WindowInteropHelper(this).EnsureHandle();
            SetWindowPos(hwnd, HwndTopmost, clampedX, clampedY, 0, 0, SwpNosize | SwpNoactivate);
            SetForegroundWindow(hwnd);
            Activate();

            var ease = new MediaAnim.CubicEase { EasingMode = MediaAnim.EasingMode.EaseOut };
            var fade = new MediaAnim.DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(120)) { EasingFunction = ease };
            var slide = new MediaAnim.DoubleAnimation(6, 0, TimeSpan.FromMilliseconds(120)) { EasingFunction = ease };
            RootCard.BeginAnimation(OpacityProperty, fade);
            CardTranslate.BeginAnimation(System.Windows.Media.TranslateTransform.YProperty, slide);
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

        private void OnSourceInitialized(object sender, EventArgs e)
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;

            if (IntPtr.Size == 8)
            {
                var style = GetWindowLongPtr64(hwnd, GwlExStyle).ToInt64();
                SetWindowLongPtr64(hwnd, GwlExStyle, new IntPtr(style | WsExToolWindow));
            }
            else
            {
                var style = GetWindowLong32(hwnd, GwlExStyle);
                SetWindowLong32(hwnd, GwlExStyle, style | WsExToolWindow);
            }
        }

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

        private static double GetScaleFactor(System.Drawing.Point point)
        {
            try
            {
                var monitor = MonitorFromPoint(new NativePoint { X = point.X, Y = point.Y }, MonitorDefaultToNearest);
                if (monitor != IntPtr.Zero && GetDpiForMonitor(monitor, MdtEffectiveDpi, out var dpiX, out _) == 0 && dpiX > 0)
                    return dpiX / 96.0;
            }
            catch
            {
            }

            return 1.0;
        }
    }
}
