using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Threading;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;

namespace TalosLauncher.Host
{
    /// <summary>
    /// Ensures transparent (alpha=0) top-level Chrome_WidgetWin_1 helper windows
    /// spawned by this app's WebView2 browser process receive WS_EX_TRANSPARENT
    /// so they never swallow mouse clicks intended for desktop windows underneath.
    /// </summary>
    internal sealed class WebViewGhostWindowGuard : IDisposable
    {
        private const int GwlExStyle = -20;
        private const int ObjIdWindow = 0;
        private const int ChildIdSelf = 0;

        private const uint EventObjectCreate = 0x8000;
        private const uint EventObjectLocationChange = 0x800B;
        private const uint WineventOutOfContext = 0x0000;
        private const uint WineventSkipOwnProcess = 0x0002;

        private const uint SwpNoSize = 0x0001;
        private const uint SwpNoMove = 0x0002;
        private const uint SwpNoZOrder = 0x0004;
        private const uint SwpNoActivate = 0x0010;
        private const uint SwpFrameChanged = 0x0020;

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        private delegate void WinEventDelegate(
            IntPtr hWinEventHook,
            uint eventType,
            IntPtr hwnd,
            int idObject,
            int idChild,
            uint dwEventThread,
            uint dwmsEventTime);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
        private static extern IntPtr GetWindowLongPtrW(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
        private static extern IntPtr SetWindowLongPtrW(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool GetLayeredWindowAttributes(
            IntPtr hwnd,
            out uint pcrKey,
            out byte pbAlpha,
            out uint pdwFlags);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetWindowPos(
            IntPtr hWnd,
            IntPtr hWndInsertAfter,
            int x,
            int y,
            int cx,
            int cy,
            uint uFlags);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr SetWinEventHook(
            uint eventMin,
            uint eventMax,
            IntPtr hmodWinEventProc,
            WinEventDelegate lpfnWinEventProc,
            uint idProcess,
            uint idThread,
            uint dwFlags);

        [DllImport("user32.dll")]
        private static extern bool UnhookWinEvent(IntPtr hWinEventHook);

        private readonly Dispatcher _dispatcher;
        private readonly WinEventDelegate _winEventProc;
        private readonly HashSet<IntPtr> _patchedHwnds = new();
        private readonly DispatcherTimer _deferredTimer;

        private IntPtr _winEventHook;
        private uint _browserProcessId;
        private bool _disposed;

        public WebViewGhostWindowGuard(Dispatcher dispatcher)
        {
            _dispatcher = dispatcher ?? throw new ArgumentNullException(nameof(dispatcher));
            _winEventProc = OnWinEvent;
            _deferredTimer = new DispatcherTimer(DispatcherPriority.Background, _dispatcher)
            {
                Interval = TimeSpan.FromMilliseconds(350)
            };
            _deferredTimer.Tick += (_, _) =>
            {
                _deferredTimer.Stop();
                EnforceAll();
            };
        }

        public void Attach(uint browserProcessId)
        {
            if (_disposed || browserProcessId == 0) return;

            if (!_dispatcher.CheckAccess())
            {
                _dispatcher.BeginInvoke(() => Attach(browserProcessId));
                return;
            }

            DetachHook();
            _browserProcessId = browserProcessId;
            _winEventHook = SetWinEventHook(
                EventObjectCreate,
                EventObjectLocationChange,
                IntPtr.Zero,
                _winEventProc,
                browserProcessId,
                0,
                WineventOutOfContext | WineventSkipOwnProcess);

            EnforceAll();
            ScheduleDeferredEnforce();
        }

        public void EnforceAll()
        {
            if (_disposed || _browserProcessId == 0) return;

            if (!_dispatcher.CheckAccess())
            {
                _dispatcher.BeginInvoke(EnforceAll);
                return;
            }

            _patchedHwnds.RemoveWhere(h => !IsWindow(h));

            EnumWindows((hWnd, _) =>
            {
                GetWindowThreadProcessId(hWnd, out var pid);
                if (pid == _browserProcessId)
                    EnforceWindow(hWnd);
                return true;
            }, IntPtr.Zero);
        }

        public void ScheduleDeferredEnforce(int delayMs = 350)
        {
            if (_disposed || _browserProcessId == 0) return;

            if (!_dispatcher.CheckAccess())
            {
                _dispatcher.BeginInvoke(() => ScheduleDeferredEnforce(delayMs));
                return;
            }

            _deferredTimer.Stop();
            _deferredTimer.Interval = TimeSpan.FromMilliseconds(Math.Max(50, delayMs));
            _deferredTimer.Start();
        }

        private void OnWinEvent(
            IntPtr hWinEventHook,
            uint eventType,
            IntPtr hwnd,
            int idObject,
            int idChild,
            uint dwEventThread,
            uint dwmsEventTime)
        {
            if (_disposed || hwnd == IntPtr.Zero || idObject != ObjIdWindow || idChild != ChildIdSelf)
                return;

            GetWindowThreadProcessId(hwnd, out var pid);
            if (pid != _browserProcessId)
                return;

            EnforceWindow(hwnd);
        }

        private void EnforceWindow(IntPtr hwnd)
        {
            if (_disposed || hwnd == IntPtr.Zero || !IsWindow(hwnd))
            {
                _patchedHwnds.Remove(hwnd);
                return;
            }

            var classBuf = new StringBuilder(64);
            var len = GetClassNameW(hwnd, classBuf, classBuf.Capacity);
            if (len <= 0) return;

            var className = classBuf.ToString();
            var isVisible = IsWindowVisible(hwnd);
            var currentExStyle = unchecked((uint)GetWindowLongPtrW(hwnd, GwlExStyle).ToInt64());
            var hasLayered = GetLayeredWindowAttributes(hwnd, out _, out var alpha, out var flags);
            var wasPatched = _patchedHwnds.Contains(hwnd);

            var decision = WebViewGhostWindowPolicy.EvaluateExStyleUpdate(
                className,
                isVisible,
                currentExStyle,
                hasLayered,
                alpha,
                flags,
                wasPatched);

            if (decision.ShouldUpdate)
            {
                SetWindowLongPtrW(hwnd, GwlExStyle, new IntPtr((long)decision.NewExStyle));
                SetWindowPos(
                    hwnd,
                    IntPtr.Zero,
                    0,
                    0,
                    0,
                    0,
                    SwpNoMove | SwpNoSize | SwpNoZOrder | SwpNoActivate | SwpFrameChanged);

                if (decision.TrackAsPatched && !wasPatched)
                {
                    LogHelper.Log(
                        $"Patched transparent WebView2 helper window HWND=0x{hwnd.ToInt64():X} PID={_browserProcessId} ExStyle=0x{currentExStyle:X8}->0x{decision.NewExStyle:X8}");
                }
            }

            if (decision.TrackAsPatched)
                _patchedHwnds.Add(hwnd);
            else
                _patchedHwnds.Remove(hwnd);
        }

        private void DetachHook()
        {
            if (_winEventHook != IntPtr.Zero)
            {
                UnhookWinEvent(_winEventHook);
                _winEventHook = IntPtr.Zero;
            }
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _deferredTimer.Stop();
            DetachHook();
            _patchedHwnds.Clear();
        }
    }
}
