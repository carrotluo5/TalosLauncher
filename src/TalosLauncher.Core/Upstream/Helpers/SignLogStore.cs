using System;
using System.Globalization;
using System.IO;
using System.Linq;

namespace XelLauncher.Helpers
{
    public sealed class SignLogStore
    {
        private readonly object _syncRoot = new();
        private readonly TimeSpan _retention = TimeSpan.FromDays(3);
        private readonly string _logFileName;
        private const string TimestampFormat = "yyyy-MM-dd HH:mm:ss";

        public SignLogStore(string logFileName)
        {
            if (string.IsNullOrWhiteSpace(logFileName))
                throw new ArgumentException("Log file name is required.", nameof(logFileName));
            _logFileName = logFileName;
        }

        private string LogFile => Path.Combine(ConfigHelper.ConfigDir, _logFileName);

        public string[] LoadRecent()
        {
            lock (_syncRoot)
            {
                TrimLocked();
                return File.Exists(LogFile) ? File.ReadAllLines(LogFile) : Array.Empty<string>();
            }
        }

        public string Append(string message)
        {
            var line = $"[{DateTime.Now.ToString(TimestampFormat, CultureInfo.InvariantCulture)}] {message}";
            lock (_syncRoot)
            {
                Directory.CreateDirectory(ConfigHelper.ConfigDir);
                TrimLocked();
                File.AppendAllText(LogFile, line + Environment.NewLine);
            }

            return line;
        }

        public void Clear()
        {
            lock (_syncRoot)
            {
                if (File.Exists(LogFile))
                    File.Delete(LogFile);
            }
        }

        private void TrimLocked()
        {
            if (!File.Exists(LogFile)) return;

            var cutoff = DateTime.Now - _retention;
            var retained = File.ReadAllLines(LogFile)
                .Where(line => TryReadTimestamp(line, out var timestamp) && timestamp >= cutoff)
                .ToArray();

            if (retained.Length == 0)
            {
                File.Delete(LogFile);
                return;
            }

            File.WriteAllLines(LogFile, retained);
        }

        private static bool TryReadTimestamp(string line, out DateTime timestamp)
        {
            timestamp = default;
            if (string.IsNullOrWhiteSpace(line) || line.Length < TimestampFormat.Length + 2)
                return false;
            if (line[0] != '[' || line[TimestampFormat.Length + 1] != ']')
                return false;

            var text = line.Substring(1, TimestampFormat.Length);
            return DateTime.TryParseExact(text, TimestampFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out timestamp);
        }
    }
}
