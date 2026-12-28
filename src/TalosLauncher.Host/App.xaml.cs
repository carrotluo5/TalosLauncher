using System.Windows;
using LauncherKit.Host.Wpf;

namespace TalosLauncher.Host
{
    public partial class App : Application
    {
        protected override void OnExit(ExitEventArgs e)
        {
            base.OnExit(e);
            DualIslandWindowHelper.CollectWebView2OnExit();
        }
    }
}
