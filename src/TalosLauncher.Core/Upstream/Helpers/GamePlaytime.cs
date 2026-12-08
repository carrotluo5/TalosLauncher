using System;
using System.Collections.Generic;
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
    private static readonly Dictionary<int, (string Game, System.Threading.Timer Timer, System.Diagnostics.Process Handle)> Monitors = new();
    private static Dictionary<string, Dictionary<string, double>> Data;
    private static bool _dirty;
    private static DateTime _lastPersistUtc = DateTime.MinValue;

    static GamePlaytime()
    {
        Data = LoadFromDisk(FilePath);
        AppDomain.CurrentDomain.ProcessExit += (_, _) => Flush();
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
            if (Monitors.ContainsKey(process.Id)) return;
            var handle = System.Diagnostics.Process.GetProcessById(process.Id);
            var id = process.Id;
            Observe(game, true);
            Monitors[id] = (game, new System.Threading.Timer(_ =>
            {
                lock (Sync)
                {
                    if (!Monitors.ContainsKey(id)) return;
                    bool running;
                    try { running = !handle.HasExited; } catch { running = false; }
                    if (!running && Monitors.Remove(id, out var monitor))
                    {
                        try { monitor.Timer.Dispose(); } catch { }
                        try { monitor.Handle.Dispose(); } catch { }
                    }
                    Observe(game, running || Monitors.Values.Any(x => x.Game == game));
                }
            }, null, 5000, 5000), handle);
        }
    }

    public static void Observe(string game, bool running)
    {
        lock (Sync)
        {
            var now = DateTime.Now;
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
                        var key = previous.ToString("yyyy-MM-dd");
                        days[key] = days.GetValueOrDefault(key) + (end - previous).TotalSeconds;
                        previous = end;
                    }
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
            if (stopTracking)
            {
                foreach (var monitor in Monitors.Values.ToList())
                {
                    try { monitor.Timer.Dispose(); } catch { }
                    try { monitor.Handle.Dispose(); } catch { }
                }
                Monitors.Clear();

                foreach (var game in Last.Keys.ToList())
                    Observe(game, false);
            }

            if (_dirty)
                PersistLocked();
        }
    }

    public static void Reload()
    {
        lock (Sync)
        {
            Data = LoadFromDisk(FilePath);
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

    public static string GetText(string game)
    {
        lock (Sync)
        {
            var monday = DateTime.Today.AddDays(-((int)DateTime.Today.DayOfWeek + 6) % 7).ToString("yyyy-MM-dd");
            var days = Data.GetValueOrDefault(game) ?? new();
            var week = days.Where(x => string.CompareOrdinal(x.Key, monday) >= 0).Sum(x => x.Value);
            return string.Format(Localizer.GetRequiredString("App.Game.Dashboard.WeeklyPlaytime"), week / 3600)
                + "    " + string.Format(Localizer.GetRequiredString("App.Game.Dashboard.TotalPlaytime"), days.Values.Sum() / 3600);
        }
    }
}
