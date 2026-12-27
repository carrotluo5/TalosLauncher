using System;
using System.IO;
using System.Runtime.CompilerServices;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services
{
    /// <summary>
    /// Centralizes isolated filesystem paths for TalosLauncher and guarantees
    /// upstream ConfigHelper reads/writes %LocalAppData%\TalosLauncher rather than
    /// the legacy XelLauncher config directory.
    /// </summary>
    public static class LauncherPaths
    {
        public const string ConfigDirEnvVar = "XELLAUNCHER_CONFIG_DIR";

        public static string DefaultConfigDir { get; private set; } = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "TalosLauncher");

        public static string LegacyXelConfigDir { get; private set; } = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "XelLauncher");

        public static string AppBaseDir => AppContext.BaseDirectory;

        public static string PayloadRootDir => Path.Combine(AppBaseDir, "load");

        public static string IconsDir => Path.Combine(AppBaseDir, "Resources", "Icon");

        public static string WebView2UserDataDir => Path.Combine(DefaultConfigDir, "WebView2");

        public static string CustomMediaDir => Path.Combine(DefaultConfigDir, "CustomMedia");

        public static string CustomToolIconsDir => ConfigHelper.CustomToolIconDir;

        public static string GameCoversDir => Path.Combine(DefaultConfigDir, "GameCovers");

        public static string BiliAccountVaultDir => Path.Combine(DefaultConfigDir, "BiliAccountVault");

        public static string LogsDir { get; private set; } = Path.Combine(
            Path.GetDirectoryName(Environment.ProcessPath ?? AppBaseDir) ?? AppBaseDir,
            "logs");

        public static string TalosUiPrefsFile => Path.Combine(DefaultConfigDir, "talos-ui.json");

        // Called once by the test assembly before upstream helpers cache any paths.
        internal static void UseIsolatedDataRoot(string root)
        {
            DefaultConfigDir = Path.Combine(root, "TalosLauncher");
            LegacyXelConfigDir = Path.Combine(root, "XelLauncher");
            LogsDir = Path.Combine(root, "logs");
            Environment.SetEnvironmentVariable(ConfigDirEnvVar, DefaultConfigDir);
        }

#pragma warning disable CA2255
        [ModuleInitializer]
        internal static void EnsureIsolatedConfigDir()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(ConfigDirEnvVar)))
            {
                Environment.SetEnvironmentVariable(ConfigDirEnvVar, DefaultConfigDir);
            }
        }
#pragma warning restore CA2255
    }
}
