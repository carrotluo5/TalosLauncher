using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;

namespace XelLauncher.Helpers;

internal static class GamePlaytime
{
    private static readonly object Sync = new();
    private static readonly string FilePath = Path.Combine(ConfigHelper.ConfigDir, "playtime.json");
    private static readonly TimeSpan PersistInterval = TimeSpan.FromSeconds(30);
    private static readonly UTF8Encoding Utf8NoBom = new(encoderShouldEmitUTF8Identifier: false);
    private static readonly Dictionary<string, DateTime> Last = new();
    private static readonly Dictionary<string, (DateOnly Date, double Week, double Total)> SummaryCache = new();
    private static readonly Sessions Monitors = new(Observe);
    private static Dictionary<string, Dictionary<string, double>> Data;
    private static bool _dirty;
    private static DateTime _lastPersistUtc = DateTime.MinValue;

    static GamePlaytime()
    {
        Data = LoadFromDisk(FilePath);
        AppDomain.CurrentDomain.ProcessExit += (_, _) => Flush(stopTracking: true);
    }

    internal static string GetBackupPath(string filePath) => filePath + ".bak";

    internal static bool TryReadPlaytimeFile(
        string path,
        out Dictionary<string, Dictionary<string, double>> data,
        out Exception error)
    {
        data = null;
        error = null;
        try
        {
            var text = File.ReadAllText(path, Encoding.UTF8);
            if (string.IsNullOrWhiteSpace(text) || text.IndexOf('\0') >= 0)
            {
                error = new InvalidDataException("Playtime file is empty or contains NUL bytes.");
                return false;
            }

            var parsed = JsonSerializer.Deserialize<Dictionary<string, Dictionary<string, double>>>(text);
            if (parsed == null)
            {
                error = new InvalidDataException("Playtime file deserialized to null.");
                return false;
            }

            var normalized = new Dictionary<string, Dictionary<string, double>>();
            foreach (var (gameKey, dayMap) in parsed)
            {
                if (string.IsNullOrWhiteSpace(gameKey) || dayMap == null)
                    continue;

                var cleanDays = new Dictionary<string, double>();
                foreach (var (dayKey, seconds) in dayMap)
                {
                    if (string.IsNullOrWhiteSpace(dayKey) || !double.IsFinite(seconds) || seconds < 0)
                        continue;

                    cleanDays[dayKey] = seconds;
                }

                normalized[gameKey] = cleanDays;
            }

            data = normalized;
            return true;
        }
        catch (Exception ex)
        {
            error = ex;
            return false;
        }
    }

    internal static Dictionary<string, Dictionary<string, double>> LoadFromDisk(string filePath)
    {
        var primaryExists = File.Exists(filePath);
        if (primaryExists)
        {
            if (TryReadPlaytimeFile(filePath, out var primary, out var primaryError))
                return primary;

            LogHelper.LogError(primaryError, "GamePlaytime.LoadPrimary");
        }

        var backupPath = GetBackupPath(filePath);
        if (File.Exists(backupPath))
        {
            if (TryReadPlaytimeFile(backupPath, out var backup, out var backupError))
            {
                var quarantined = primaryExists ? TryQuarantineCorruptFile(filePath) : null;
                LogHelper.Log(quarantined != null
                    ? $"GamePlaytime recovered from backup ({backupPath}); quarantined corrupt primary to {quarantined}"
                    : $"GamePlaytime recovered from backup ({backupPath}).");
                try
                {
                    SaveToDisk(filePath, backup);
                }
                catch (Exception restoreEx)
                {
                    LogHelper.LogError(restoreEx, "GamePlaytime.RestorePrimary");
                }
                return backup;
            }

            LogHelper.LogError(backupError, "GamePlaytime.LoadBackup");
        }

        if (primaryExists)
        {
            var quarantined = TryQuarantineCorruptFile(filePath);
            if (quarantined != null)
                LogHelper.Log($"GamePlaytime quarantined unreadable primary file to {quarantined}");
        }

        return new();
    }

    internal static void SaveToDisk(string filePath, Dictionary<string, Dictionary<string, double>> data)
    {
        var fullPath = Path.GetFullPath(filePath);
        var dir = Path.GetDirectoryName(fullPath)!;
        Directory.CreateDirectory(dir);

        var backupPath = GetBackupPath(fullPath);
        var tempFile = Path.Combine(dir, $".{Path.GetFileName(fullPath)}.{Guid.NewGuid():N}.tmp");

        try
        {
            var bytes = Utf8NoBom.GetBytes(JsonSerializer.Serialize(data ?? new()));
            using (var stream = new FileStream(
                tempFile,
                FileMode.CreateNew,
                FileAccess.Write,
                FileShare.None,
                64 * 1024,
                FileOptions.WriteThrough))
            {
                stream.Write(bytes, 0, bytes.Length);
                stream.Flush(flushToDisk: true);
            }

            if (File.Exists(fullPath))
            {
                var destinationBackup = TryReadPlaytimeFile(fullPath, out _, out _) ? backupPath : null;
                File.Replace(tempFile, fullPath, destinationBackup, ignoreMetadataErrors: true);
            }
            else
            {
                File.Move(tempFile, fullPath, overwrite: true);
            }
        }
        finally
        {
            if (File.Exists(tempFile))
            {
                try { File.Delete(tempFile); }
                catch { }
            }
        }
    }

    private static string TryQuarantineCorruptFile(string filePath)
    {
        if (!File.Exists(filePath)) return null;
        var quarantinePath = $"{filePath}.corrupt-{DateTime.Now:yyyyMMdd-HHmmss}-{Guid.NewGuid().ToString("N")[..6]}";
        try
        {
            File.Move(filePath, quarantinePath, overwrite: false);
            return quarantinePath;
        }
        catch
        {
            try
            {
                File.Copy(filePath, quarantinePath, overwrite: false);
                return quarantinePath;
            }
            catch
            {
                return null;
            }
        }
    }

    public static void Track(System.Diagnostics.Process process, string game = "Arknights")
    {
        lock (Sync)
        {
            var handle = System.Diagnostics.Process.GetProcessById(process.Id);
            System.Threading.Timer timer = null;
            DateTime? ReadExitTime()
            {
                try { return handle.HasExited ? handle.ExitTime : null; }
                catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception)
                {
                    // The watcher still owns its original handle if the duplicate could not be opened in time.
                    try { return process.HasExited ? process.ExitTime : null; }
                    catch { return DateTime.Now; }
                }
            }
            var tick = Monitors.Start(process.Id, game, DateTime.Now, ReadExitTime, () =>
            {
                timer?.Dispose();
                handle.Dispose();
            });
            if (tick != null)
                timer = new System.Threading.Timer(_ => { lock (Sync) tick(DateTime.Now); }, null, 5000, 5000);
        }
    }

    // Timer callbacks, process exit notifications and statistics reads share the same lock.
    internal static void FinishExited()
    {
        lock (Sync) Monitors.Collect(DateTime.Now);
    }

    internal sealed class Sessions(Action<string, bool, DateTime> observe)
    {
        private sealed record Session(string Game, Func<DateTime?> ReadExitTime, Action Release);
        private readonly Dictionary<int, Session> _active = new();

        internal Action<DateTime> Start(int pid, string game, DateTime now, Func<DateTime?> readExitTime, Action release)
        {
            // A restart may beat the old process's watcher. Do not count the gap.
            Collect(now);
            var session = new Session(game, readExitTime, release);
            if (!_active.TryAdd(pid, session))
            {
                release();
                return null;
            }
            observe(game, true, now);
            return time =>
            {
                // Dispose does not cancel a queued timer callback. The PID may have been reused.
                if (!ReferenceEquals(_active.GetValueOrDefault(pid), session)) return;
                Collect(time);
                if (_active.ContainsKey(pid)) observe(game, true, time);
            };
        }

        internal void Collect(DateTime now, bool stopTracking = false)
        {
            Dictionary<string, DateTime> ended = null;
            foreach (var (pid, session) in _active)
            {
                var exit = session.ReadExitTime();
                if (!exit.HasValue && !stopTracking) continue;
                var end = exit.HasValue && exit.Value < now ? exit.Value : now;
                ended ??= new();
                if (!ended.TryGetValue(session.Game, out var previous) || previous < end)
                    ended[session.Game] = end;
                _active.Remove(pid);
                session.Release();
            }
            if (ended == null) return;
            // Overlapping processes of one game form one session, ending at the latest actual exit.
            foreach (var (game, end) in ended)
                if (!_active.Values.Any(session => session.Game == game))
                    observe(game, false, end);
        }
    }

    private static void Observe(string game, bool running, DateTime now)
    {
        lock (Sync)
        {
            var crossedMidnight = false;
            if (Last.TryGetValue(game, out var previous))
            {
                // Do not count sleep, suspended monitoring, or launcher downtime.
                if ((now - previous).TotalSeconds is > 0 and < 10)
                {
                    if (!Data.TryGetValue(game, out var days)) Data[game] = days = new();
                    crossedMidnight = previous.Date != now.Date;
                    while (previous < now)
                    {
                        var end = previous.Date.AddDays(1) < now ? previous.Date.AddDays(1) : now;
                        var key = previous.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                        days[key] = days.GetValueOrDefault(key) + (end - previous).TotalSeconds;
                        previous = end;
                    }
                    SummaryCache.Remove(game);
                    _dirty = true;
                }
            }
            if (running) Last[game] = now; else Last.Remove(game);
            if (_dirty && (!running || crossedMidnight || (DateTime.UtcNow - _lastPersistUtc) >= PersistInterval))
            {
                PersistLocked();
            }
        }
    }

    public static void Flush(bool stopTracking = false)
    {
        lock (Sync)
        {
            Monitors.Collect(DateTime.Now, stopTracking);
            if (_dirty)
                PersistLocked();
        }
    }

    public static void Reload()
    {
        lock (Sync)
        {
            Data = LoadFromDisk(FilePath);
            SummaryCache.Clear();
            _dirty = false;
            _lastPersistUtc = DateTime.UtcNow;
        }
    }

    private static void PersistLocked()
    {
        try
        {
            SaveToDisk(FilePath, Data);
            _dirty = false;
            _lastPersistUtc = DateTime.UtcNow;
        }
        catch (Exception ex)
        {
            _dirty = true;
            LogHelper.LogError(ex, "Save game playtime");
        }
    }

    // Include active sessions that have not reached the 30-second disk flush.
    internal static Dictionary<string, Dictionary<string, double>> Snapshot()
    {
        lock (Sync)
        {
            // The status monitor may announce an exit before the process watcher runs.
            Monitors.Collect(DateTime.Now);
            return Data.ToDictionary(pair => pair.Key, pair => new Dictionary<string, double>(pair.Value));
        }
    }

    // The dashboard and history must count the same set of local calendar days.
    // Leave unknown legacy keys on disk, but never assign them a made-up date.
    internal static (double Week, double Month, double Total) Calculate(
        Dictionary<string, double> days, DateOnly today, double[] daily = null)
    {
        if (days == null) return default;
        var monday = today.AddDays(-((int)today.DayOfWeek + 6) % 7);
        var month = new DateOnly(today.Year, today.Month, 1);
        double week = 0, thisMonth = 0, total = 0;
        foreach (var (key, seconds) in days)
        {
            if (!double.IsFinite(seconds) || seconds <= 0 ||
                !DateOnly.TryParseExact(key, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) ||
                day > today)
                continue;

            total += seconds;
            if (day >= month) thisMonth += seconds;
            if (day >= monday) week += seconds;
            var daysAgo = today.DayNumber - day.DayNumber;
            if (daily != null && daysAgo < daily.Length)
                daily[daily.Length - 1 - daysAgo] = seconds;
        }
        return (week, thisMonth, total);
    }

    public static string GetText(string game)
    {
        lock (Sync)
        {
            // Status and download progress can request this many times per second.
            var today = DateOnly.FromDateTime(DateTime.Today);
            if (!SummaryCache.TryGetValue(game, out var summary) || summary.Date != today)
            {
                var totals = Calculate(Data.GetValueOrDefault(game), today);
                SummaryCache[game] = summary = (today, totals.Week, totals.Total);
            }
            return string.Format(Localizer.GetRequiredString("App.Game.Dashboard.WeeklyPlaytime"), summary.Week / 3600)
                + "    " + string.Format(Localizer.GetRequiredString("App.Game.Dashboard.TotalPlaytime"), summary.Total / 3600);
        }
    }
}
