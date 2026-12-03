using System;
using System.Diagnostics;
using System.Linq;
using System.Security.Principal;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;

namespace TalosLauncher.Host
{
    public static class Program
    {
        private static Mutex _singleInstanceMutex;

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

            AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            {
                if (e.ExceptionObject is Exception ex)
                    LogHelper.LogError(ex, "UnhandledException");
            };

            TaskScheduler.UnobservedTaskException += (_, e) =>
            {
                LogHelper.LogError(e.Exception, "UnobservedTaskException");
                e.SetObserved();
            };

            if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 19045))
            {
                MessageBox.Show(
                    "TalosLauncher 需要 Windows 10 22H2（内部版本 19045）或更高版本。",
                    "系统版本不受支持",
                    MessageBoxButton.OK,
                    MessageBoxImage.Error);
                return;
            }

            var forceElevate = args.Any(a => string.Equals(a, "--elevate", StringComparison.OrdinalIgnoreCase));
            var noElevate = Environment.GetEnvironmentVariable("TALOS_NO_ELEVATE") == "1";
            var wantElevate = forceElevate ||
                              (!Debugger.IsAttached && !noElevate && TalosUiPreferences.Load().RequireAdminOnStartup);

            if (wantElevate && !IsRunningAsAdministrator())
            {
                try
                {
                    var passthroughArgs = args
                        .Where(a => !string.Equals(a, "--elevate", StringComparison.OrdinalIgnoreCase))
                        .Select(QuoteArgument);
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = Environment.ProcessPath!,
                        Arguments = string.Join(" ", passthroughArgs),
                        UseShellExecute = true,
                        Verb = "runas"
                    });
                    return;
                }
                catch (System.ComponentModel.Win32Exception)
                {
                    // Continue non-elevated if the user cancels UAC.
                }
            }

            _singleInstanceMutex = TryCreateSingleInstance(waitForPrevious: forceElevate);
            if (_singleInstanceMutex == null)
            {
                MessageBox.Show(
                    "TalosLauncher 已在运行，请勿重复打开。",
                    "TalosLauncher",
                    MessageBoxButton.OK,
                    MessageBoxImage.Information);
                return;
            }

            try
            {
                _ = Task.Run(AppUpdateService.CleanupCompletedUpdates);
                CoreBootstrap.Initialize();
                LogHelper.Log("TalosLauncher starting...");

                var app = new App();
                app.InitializeComponent();
                var startHidden = args.Any(a => string.Equals(a, "--tray", StringComparison.OrdinalIgnoreCase) ||
                                                string.Equals(a, "t", StringComparison.OrdinalIgnoreCase));
                var mainWindow = new MainWindow(IsRunningAsAdministrator(), startHidden);
                app.MainWindow = mainWindow;
                app.Run(mainWindow);
            }
            finally
            {
                ReleaseSingleInstance();
            }
        }

        internal static bool IsRunningAsAdministrator()
        {
            using var identity = WindowsIdentity.GetCurrent();
            var principal = new WindowsPrincipal(identity);
            return principal.IsInRole(WindowsBuiltInRole.Administrator);
        }

        internal static void RelaunchAsAdministrator()
        {
            if (IsRunningAsAdministrator()) return;
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = Environment.ProcessPath!,
                    Arguments = "--elevate",
                    UseShellExecute = true,
                    Verb = "runas"
                });
            }
            catch (System.ComponentModel.Win32Exception)
            {
                return;
            }

            ReleaseSingleInstance();
            Application.Current?.Shutdown();
        }

        private static Mutex TryCreateSingleInstance(bool waitForPrevious)
        {
            var attempts = waitForPrevious ? 20 : 1;
            for (var i = 0; i < attempts; i++)
            {
                try
                {
                    var mutex = new Mutex(false, @"Local\TalosLauncher.SingleInstance", out var createdNew);
                    if (createdNew) return mutex;
                    mutex.Dispose();
                }
                catch (UnauthorizedAccessException)
                {
                    // An elevated instance can temporarily hold the mutex while handing off.
                }

                if (i + 1 < attempts)
                    Thread.Sleep(150);
            }

            return null;
        }

        private static void ReleaseSingleInstance()
        {
            var mutex = Interlocked.Exchange(ref _singleInstanceMutex, null);
            if (mutex == null) return;
            try
            {
                mutex.Dispose();
            }
            catch
            {
            }
        }

        private static string QuoteArgument(string argument) =>
            string.IsNullOrEmpty(argument) || argument.Any(char.IsWhiteSpace) || argument.Contains('"')
                ? '"' + argument.Replace("\\", "\\\\").Replace("\"", "\\\"") + '"'
                : argument;
    }
}
