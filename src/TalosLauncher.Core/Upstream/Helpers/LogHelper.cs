using System;
using System.IO;
using LauncherKit.Core.Logging;
using TalosLauncher.Core.Services;

namespace XelLauncher.Helpers
{
    public static class LogHelper
    {
        private static readonly RollingLogBuffer Buffer = new(() => Path.Combine(LauncherPaths.LogsDir, "app.log"));

        public static event Action OnLog
        {
            add => Buffer.Logged += value;
            remove => Buffer.Logged -= value;
        }

        public static void Log(string message) => Buffer.Log(message);

        public static void LogError(Exception ex, string context = null) => Buffer.LogError(ex, context);

        public static string GetAll() => Buffer.GetAll();

        internal static string GetRecent(int maxLines) => Buffer.GetRecent(maxLines);
    }
}
