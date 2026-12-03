using System;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;
using WinForms = System.Windows.Forms;

namespace TalosLauncher.Host
{
    internal static class AutoSignRunner
    {
        internal static void RunSkyland()
        {
            RunInternal(async () =>
            {
                var result = await SkylandAutoSignHelper.RunIfDueAsync(cfg => cfg.SkylandStartupSignEnabled);
                if (!result.Notify)
                {
                    result = new SkylandAutoSignResult
                    {
                        Notify = true,
                        Success = true,
                        Title = Localizer.GetRequiredString("App.Skyland.Auto.Title"),
                        Message = Localizer.GetRequiredString("App.Skyland.Auto.AlreadyDone")
                    };
                }
                return (result.Success, result.Title, result.Message);
            }, "SkylandAutoSignCommand", Localizer.GetRequiredString("App.Skyland.Auto.FailedTitle"));
        }

        internal static void RunSkport()
        {
            RunInternal(async () =>
            {
                var result = await SkportAutoSignHelper.RunIfDueAsync(cfg => cfg.SkportStartupSignEnabled);
                if (!result.Notify)
                {
                    result = new SkportAutoSignResult
                    {
                        Notify = true,
                        Success = true,
                        Title = Localizer.GetRequiredString("App.Skport.Auto.Title"),
                        Message = Localizer.GetRequiredString("App.Skport.Auto.AlreadyDone")
                    };
                }
                return (result.Success, result.Title, result.Message);
            }, "SkportAutoSignCommand", Localizer.GetRequiredString("App.Skport.Auto.FailedTitle"));
        }

        private static void RunInternal(
            Func<Task<(bool Success, string Title, string Message)>> runFunc,
            string logContext,
            string failedTitle)
        {
            CoreBootstrap.Initialize();
            WinForms.Application.SetHighDpiMode(WinForms.HighDpiMode.PerMonitorV2);
            WinForms.Application.EnableVisualStyles();

            var talosIco = Path.Combine(AppContext.BaseDirectory, "Resources", "Icon", "talos.ico");
            var fallbackIco = Path.Combine(AppContext.BaseDirectory, "Resources", "Icon", "icon.ico");
            var icoPath = File.Exists(talosIco) ? talosIco : fallbackIco;
            using var icon = File.Exists(icoPath) ? new Icon(icoPath) : SystemIcons.Application;
            using var notifyIcon = new WinForms.NotifyIcon
            {
                Icon = icon,
                Text = "TalosLauncher",
                Visible = true
            };
            using var context = new WinForms.ApplicationContext();

            _ = Task.Run(async () =>
            {
                try
                {
                    var (success, title, message) = await runFunc();
                    notifyIcon.ShowBalloonTip(
                        8000,
                        title,
                        message,
                        success ? WinForms.ToolTipIcon.Info : WinForms.ToolTipIcon.Warning);
                    await Task.Delay(8500);
                }
                catch (Exception ex)
                {
                    LogHelper.LogError(ex, logContext);
                    notifyIcon.ShowBalloonTip(8000, failedTitle, ex.Message, WinForms.ToolTipIcon.Error);
                    await Task.Delay(8500);
                }
                finally
                {
                    notifyIcon.Visible = false;
                    WinForms.Application.Exit();
                }
            });

            WinForms.Application.Run(context);
        }
    }
}
