using System;
using System.Threading.Tasks;
using KitResourcePolicy = LauncherKit.Core.WebView.WebViewResourcePolicy;

namespace TalosLauncher.Core.Services
{
    // Owned by the UI thread. The game monitor, downloads and playtime live outside the renderer.
    internal sealed class WebViewResourcePolicy : IDisposable
    {
        private readonly KitResourcePolicy _inner = new();

        internal bool ShouldSuspend => _inner.ShouldSuspend;

        internal Task ApplyAsync(
            bool hiddenToTray, bool minimized, bool enabled, bool gameRunning,
            Func<Task<bool>> trySuspend, Action resume) =>
            _inner.ApplyAsync(hiddenToTray, minimized, enabled, gameRunning, trySuspend, resume);

        public void Dispose() => _inner.Dispose();
    }
}
