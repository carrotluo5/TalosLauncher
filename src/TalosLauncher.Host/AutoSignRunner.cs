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
        internal static void RunSkyland() =>
            RunProvider(SignProviderSpec.Skyland, "SkylandAutoSignCommand", Localizer.GetRequiredString("App.Skyland.Auto.FailedTitle"));

        internal static void RunSkport() =>
            RunProvider(SignProviderSpec.Skport, "SkportAutoSignCommand", Localizer.GetRequiredString("App.Skport.Auto.FailedTitle"));

        private static void RunProvider(SignProviderSpec spec, string logContext, string failedTitle)
        {
            RunInternal(async () =>
            {
                var result = await SignAutoSignHelper.RunIfDueAsync(spec, spec.GetStartupSignEnabled);
                if (!result.Notify)
                {
                    result = new SignAutoSignResult
                    {
                        Notify = true,
                        Success = true,
                        Title = Localizer.GetRequiredString($"{spec.AutoSignResourcePrefix}Title"),
                        Message = Localizer.GetRequiredString($"{spec.AutoSignResourcePrefix}AlreadyDone")
                    };
                }
                return (result.Success, result.Title, result.Message);
            }, logContext, failedTitle);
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
