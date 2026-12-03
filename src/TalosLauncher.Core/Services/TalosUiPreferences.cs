using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;

namespace TalosLauncher.Core.Services
{
    public sealed class TalosUiPreferencesData
    {
        public string SelectedIconName { get; set; } = "";
        public Dictionary<string, string> CustomVideoBgPaths { get; set; } = new(StringComparer.OrdinalIgnoreCase);
        public bool EnableVideoBackground { get; set; } = true;
        public bool RequireAdminOnStartup { get; set; } = false;
        public bool LegacyImportDismissed { get; set; } = false;
        public string LegacyImportCompletedAtUtc { get; set; } = "";
        public string AccentMode { get; set; } = "game"; // "game" | "endfield" | "arknights"
    }

    public static class TalosUiPreferences
    {
        private static readonly object SyncLock = new();
        private static readonly JsonSerializerOptions JsonOptions = new()
        {
            WriteIndented = true,
            PropertyNameCaseInsensitive = true
        };

        public static TalosUiPreferencesData Load()
        {
            lock (SyncLock)
            {
                try
                {
                    var path = LauncherPaths.TalosUiPrefsFile;
                    if (!File.Exists(path))
                        return new TalosUiPreferencesData();

                    var json = File.ReadAllText(path, Encoding.UTF8);
                    var data = JsonSerializer.Deserialize<TalosUiPreferencesData>(json, JsonOptions)
                               ?? new TalosUiPreferencesData();
                    data.CustomVideoBgPaths ??= new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    return data;
                }
                catch
                {
                    return new TalosUiPreferencesData();
                }
            }
        }

        public static void Save(TalosUiPreferencesData data)
        {
            ArgumentNullException.ThrowIfNull(data);
            lock (SyncLock)
            {
                Directory.CreateDirectory(LauncherPaths.DefaultConfigDir);
                data.CustomVideoBgPaths ??= new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                var json = JsonSerializer.Serialize(data, JsonOptions);
                var tempPath = LauncherPaths.TalosUiPrefsFile + $".{Guid.NewGuid():N}.tmp";
                File.WriteAllText(tempPath, json, new UTF8Encoding(false));
                File.Move(tempPath, LauncherPaths.TalosUiPrefsFile, overwrite: true);
            }
        }

        public static TalosUiPreferencesData Update(Action<TalosUiPreferencesData> mutate)
        {
            ArgumentNullException.ThrowIfNull(mutate);
            lock (SyncLock)
            {
                var data = Load();
                mutate(data);
                Save(data);
                return data;
            }
        }
    }
}
