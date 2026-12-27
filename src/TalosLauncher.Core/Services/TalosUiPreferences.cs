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
        public bool LowResourceMode { get; set; }
        public bool RequireAdminOnStartup { get; set; } = true;
        public int StartupElevationSchemaVersion { get; set; } = 0;
        public bool LegacyImportDismissed { get; set; } = false;
        public bool PayloadOnboardingDismissed { get; set; } = false;
        public string LegacyImportCompletedAtUtc { get; set; } = "";
        public string AccentMode { get; set; } = "game"; // "game" | "endfield" | "arknights"
        public string UpdateMirror { get; set; } = AppUpdateService.AutoMirrorId;
        public bool ProtectBiliAccountCache { get; set; } = true;
        public Dictionary<string, List<string>> ToolOrder { get; set; } = new(StringComparer.OrdinalIgnoreCase);
        public Dictionary<string, List<string>> HiddenBuiltInToolIds { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    }

    public static class TalosUiPreferences
    {
        internal const int CurrentStartupElevationSchemaVersion = 1;
        private static readonly object SyncLock = new();
        private static readonly JsonSerializerOptions JsonOptions = new()
        {
            WriteIndented = true,
            PropertyNameCaseInsensitive = true
        };

        internal static bool ApplyMigrations(TalosUiPreferencesData data)
        {
            if (data == null || data.StartupElevationSchemaVersion >= CurrentStartupElevationSchemaVersion)
                return false;

            data.RequireAdminOnStartup = true;
            data.StartupElevationSchemaVersion = CurrentStartupElevationSchemaVersion;
            return true;
        }

        public static TalosUiPreferencesData Load()
        {
            lock (SyncLock)
            {
                try
                {
                    var path = LauncherPaths.TalosUiPrefsFile;
                    if (!File.Exists(path))
                    {
                        return new TalosUiPreferencesData
                        {
                            RequireAdminOnStartup = true,
                            StartupElevationSchemaVersion = CurrentStartupElevationSchemaVersion
                        };
                    }

                    var json = File.ReadAllText(path, Encoding.UTF8);
                    var data = JsonSerializer.Deserialize<TalosUiPreferencesData>(json, JsonOptions)
                               ?? new TalosUiPreferencesData();
                    data.CustomVideoBgPaths ??= new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    data.ToolOrder ??= new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
                    data.HiddenBuiltInToolIds ??= new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
                    if (ApplyMigrations(data))
                    {
                        try { Save(data); }
                        catch { }
                    }
                    return data;
                }
                catch
                {
                    return new TalosUiPreferencesData
                    {
                        RequireAdminOnStartup = true,
                        StartupElevationSchemaVersion = CurrentStartupElevationSchemaVersion
                    };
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
                data.ToolOrder ??= new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
                data.HiddenBuiltInToolIds ??= new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
                if (data.StartupElevationSchemaVersion < CurrentStartupElevationSchemaVersion)
                    data.StartupElevationSchemaVersion = CurrentStartupElevationSchemaVersion;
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
