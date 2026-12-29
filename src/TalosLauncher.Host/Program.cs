using System;
using System.Linq;
using System.Threading;
using System.Windows;
using LauncherKit.Host.Wpf;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;

namespace TalosLauncher.Host
{
    public static class Program
    {
        private static Mutex _singleInstanceMutex;

        private static readonly HostStartupOptions StartupOptions = new()
        {
            AppName = "TalosLauncher",
            SingleInstanceMutexName = @"Local\TalosLauncher.SingleInstance",
            NoElevateEnvVar = "TALOS_NO_ELEVATE",
            ShouldRequireAdmin = () => TalosUiPreferences.Load().RequireAdminOnStartup,
            LogError = LogHelper.LogError,
            LogFilePathProvider = () => System.IO.Path.Combine(LauncherPaths.LogsDir, "app.log")
        };

        [STAThread]
        public static void Main(string[] args)
        {
            if (AppUpdateService.TryRunWorker(args, message =>
                    MessageBox.Show(message, "TalosLauncher 更新", MessageBoxButton.OK, MessageBoxImage.Error)) ||
                AppUpdateService.IsUpdating)
                return;

            // Isolate config directory before touching any upstream Helper.
            Environment.SetEnvironmentVariable(LauncherPaths.ConfigDirEnvVar, LauncherPaths.DefaultConfigDir);

            // Fast worker path for Endfield decoy-parent launch (must run before WPF/WebView2).
            if (args.Length > 0 && args[0] == EndfieldLaunchWorker.Command)
            {
                EndfieldLaunchWorker.Run(args);
                return;
            }

            if (args.Any(a => string.Equals(a, "--skyland-auto-sign", StringComparison.OrdinalIgnoreCase)))
            {
                AutoSignRunner.RunSkyland();
                return;
            }

            if (args.Any(a => string.Equals(a, "--skport-auto-sign", StringComparison.OrdinalIgnoreCase)))
            {
                AutoSignRunner.RunSkport();
                return;
            }

            HostStartupGuard.AttachGlobalExceptionHandlers(StartupOptions.LogError);

            if (!HostStartupGuard.EnsureSupportedWindowsOrNotify(StartupOptions))
                return;

            var forceElevate = args.Any(a => string.Equals(a, "--elevate", StringComparison.OrdinalIgnoreCase));
            if (HostStartupGuard.TryElevateIfNeeded(args, StartupOptions))
                return;

            _singleInstanceMutex = HostStartupGuard.AcquireSingleInstance(
                StartupOptions.SingleInstanceMutexName,
                waitForPrevious: forceElevate);
            if (_singleInstanceMutex == null)
            {
                HostStartupGuard.NotifyAlreadyRunning(StartupOptions.AppName);
                return;
            }

            try
            {
                CoreBootstrap.Initialize();
                LogHelper.Log("TalosLauncher starting...");

                var app = new App();
                app.InitializeComponent();
                var startHidden = args.Any(a => string.Equals(a, "--tray", StringComparison.OrdinalIgnoreCase) ||
                                                string.Equals(a, "t", StringComparison.OrdinalIgnoreCase));
                var mainWindow = new MainWindow(HostStartupGuard.IsRunningAsAdministrator(), startHidden);
                app.MainWindow = mainWindow;
                app.Run(mainWindow);
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, "FatalStartup");
                HostStartupGuard.NotifyFatalStartup(
                    StartupOptions.AppName,
                    ex,
                    StartupOptions.LogFilePathProvider());
            }
            finally
            {
                HostStartupGuard.ReleaseMutex(ref _singleInstanceMutex);
            }
        }

        internal static bool IsRunningAsAdministrator() => HostStartupGuard.IsRunningAsAdministrator();

        internal static void RelaunchAsAdministrator() =>
            HostStartupGuard.RelaunchAsAdministrator(ref _singleInstanceMutex);
    }
}
