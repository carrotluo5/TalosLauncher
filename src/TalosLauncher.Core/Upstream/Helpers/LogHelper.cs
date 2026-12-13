using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using TalosLauncher.Core.Services;

namespace XelLauncher.Helpers
{
    public static class LogHelper
    {
        private const int MaxRecentEntries = 1000;
        private static readonly Queue<string> _entries = new(MaxRecentEntries);
        public static event Action OnLog;

        private static string LogFile => Path.Combine(LauncherPaths.LogsDir, "app.log");
        private const long MaxLogSize = 5 * 1024 * 1024; // 5 MB
        private static readonly object _fileLock = new();

        public static void Log(string message)
        {
            string line = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {message}";
            Remember(line);
            WriteToFile(line);
            NotifyChanged();
        }

        public static void LogError(Exception ex, string context = null)
        {
            string timestamp = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
            string header = context != null
                ? $"[ERROR] {context}: {ex.Message}"
                : $"[ERROR] {ex.Message}";
            string fullLine = $"[{timestamp}] {header}{Environment.NewLine}{ex}";
            Remember($"[{timestamp}] {header}");
            WriteToFile(fullLine);
            NotifyChanged();
        }

        private static void Remember(string line)
        {
            lock (_entries)
            {
                if (_entries.Count == MaxRecentEntries) _entries.Dequeue();
                _entries.Enqueue(line);
            }
        }

        public static string GetAll() => GetRecent(MaxRecentEntries);

        internal static string GetRecent(int maxLines)
        {
            if (maxLines <= 0) return "";
            maxLines = Math.Min(maxLines, MaxRecentEntries);
            string[] entries;
            lock (_entries)
            {
                entries = _entries.ToArray();
            }

            if (entries.Length > 0)
            {
                // A single message may contain several lines. Keep the last lines
                // without joining the entire session while holding the writer lock.
                var lines = entries.TakeLast(maxLines)
                    .SelectMany(entry => entry.Split(["\r\n", "\n"], StringSplitOptions.None));
                return string.Join(Environment.NewLine, lines.TakeLast(maxLines));
            }

            try
            {
                return File.Exists(LogFile)
                    ? string.Join(Environment.NewLine, File.ReadLines(LogFile, Encoding.UTF8).TakeLast(maxLines))
                    : "";
            }
            catch
            {
                return "";
            }
        }

        private static void WriteToFile(string line)
        {
            try
            {
                lock (_fileLock)
                {
                    Directory.CreateDirectory(LauncherPaths.LogsDir);
                    if (File.Exists(LogFile) && new FileInfo(LogFile).Length > MaxLogSize)
                        File.Delete(LogFile);
                    File.AppendAllText(LogFile, line + Environment.NewLine, Encoding.UTF8);
                }
            }
            catch { /* 文件写入失败不抛异常，避免死循环 */ }
        }

        private static void NotifyChanged()
        {
            var handlers = OnLog;
            if (handlers == null) return;

            foreach (Action handler in handlers.GetInvocationList())
            {
                try { handler(); }
                catch { }
            }
        }
    }
}
