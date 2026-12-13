using System;
using System.Windows;

namespace TalosLauncher.Host
{
    public partial class App : Application
    {
        protected override void OnExit(ExitEventArgs e)
        {
            base.OnExit(e);
            // With WebView2 Runtime 158, even a minimal WPF composition window
            // can exit with 0xC0000409 after Dispose. Collect unreachable wrappers
            // while the UI thread still exists, only on full application exit.
            GC.Collect();
        }
    }
}
