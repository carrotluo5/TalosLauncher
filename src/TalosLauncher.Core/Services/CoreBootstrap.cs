using System;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services
{
    public static class CoreBootstrap
    {
        private static int _initialized;

        public static void Initialize(string languageOverride = null)
        {
            LauncherPaths.EnsureIsolatedConfigDir();

            if (System.Threading.Interlocked.Exchange(ref _initialized, 1) == 0)
            {
                PluginDnsResolver.Configure();
                try
                {
                    Hi3Helper.Hypergryph.Shared.PluginDiagnostics.Initialize();
                }
                catch (Exception ex)
                {
                    LogHelper.LogError(ex, "CoreBootstrap.PluginDiagnostics.Initialize");
                }
                SevenZipLibraryHelper.EnsureAvailable();
            }

            AntdUI.Localization.DefaultLanguage = "zh-CN";
            AntdUI.Localization.Provider = new Localizer();

            var cfg = ConfigHelper.Load();
            var lang = !string.IsNullOrWhiteSpace(languageOverride)
                ? languageOverride
                : !string.IsNullOrWhiteSpace(cfg.Language)
                    ? cfg.Language
                    : "zh-CN";
            AntdUI.Localization.SetLanguage(lang);
        }

        public static void SetLanguage(string language)
        {
            var normalized = string.IsNullOrWhiteSpace(language) ? "zh-CN" : language.Trim();
            AntdUI.Localization.SetLanguage(normalized);
        }
    }
}
