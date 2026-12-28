using System;
using KitUpdateService = LauncherKit.Core.Updates.AppUpdateService;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        private const string WorkerArgument = "--talos-apply-update";
        private const string UpdateMutex = @"Local\TalosLauncher.AppUpdate";
        private const string LauncherMutex = @"Local\TalosLauncher.SingleInstance";
        private const string ReadyEventPrefix = @"Local\TalosLauncher.UpdateReady.";
        private const string StagePrefix = ".talos-update-";

        public static bool IsUpdating => KitUpdateService.IsUpdating(DefaultOptions);

        public void StartPreparedUpdate() => _inner.StartPreparedUpdate();

        public static bool TryRunWorker(string[] args, Action<string> reportFailure = null) =>
            KitUpdateService.TryRunWorker(args, DefaultOptions, reportFailure);
    }
}
