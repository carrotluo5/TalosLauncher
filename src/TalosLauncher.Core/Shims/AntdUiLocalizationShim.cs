using System;

namespace AntdUI
{
    /// <summary>
    /// Minimal localization shim for upstream Xel-Launcher helpers so they compile
    /// and resolve i18n strings without depending on the WinForms AntdUI package.
    /// </summary>
    public interface ILocalization
    {
        string GetLocalizedString(string key);
    }

    public static class Localization
    {
        public static string DefaultLanguage { get; set; } = "zh-CN";
        public static string CurrentLanguage { get; set; } = "zh-CN";
        public static ILocalization Provider { get; set; }

        public static void SetLanguage(string language)
        {
            CurrentLanguage = string.IsNullOrWhiteSpace(language)
                ? DefaultLanguage
                : language.Trim();
        }

        public static string Get(string key, string fallback = null)
        {
            if (string.IsNullOrWhiteSpace(key))
                return fallback ?? string.Empty;

            try
            {
                var localized = Provider?.GetLocalizedString(key);
                if (!string.IsNullOrEmpty(localized))
                    return localized;
            }
            catch
            {
                // Fall back cleanly when localization lookup fails.
            }

            return fallback ?? key;
        }
    }
}
