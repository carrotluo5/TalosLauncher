using System;
using System.Threading.Tasks;

namespace TalosLauncher.Core.Services
{
    // Owned by the UI thread. The game monitor, downloads and playtime live outside the renderer.
    internal sealed class WebViewResourcePolicy : IDisposable
    {
        private bool _pending;
        private bool _disposed;

        internal bool ShouldSuspend { get; private set; }

        internal async Task ApplyAsync(
            bool hiddenToTray, bool minimized, bool enabled, bool gameRunning,
            Func<Task<bool>> trySuspend, Action resume)
        {
            if (_disposed) return;
            var previous = ShouldSuspend;
            // Tray suspension predates this preference. Never suspend a visible window.
            ShouldSuspend = hiddenToTray || (minimized && enabled && gameRunning);
            if (!ShouldSuspend)
            {
                if (previous) resume();
                return;
            }

            if (_pending) return;
            _pending = true;
            try
            {
                // A restore or a game exit can happen while the browser processes the request.
                if (await trySuspend() && !_disposed && !ShouldSuspend)
                    resume();
            }
            finally
            {
                _pending = false;
            }
        }

        public void Dispose()
        {
            _disposed = true;
            ShouldSuspend = false;
        }
    }
}
