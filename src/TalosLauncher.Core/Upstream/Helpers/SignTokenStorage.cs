using System;
using System.Collections.Generic;
using System.Linq;
using XelLauncher.Models;

namespace XelLauncher.Helpers
{
    public static class SignTokenStorage
    {
        public static List<string> GetTokens(AppConfig cfg, SignProviderSpec spec)
        {
            if (cfg == null) return new List<string>();
            if (spec == null) throw new ArgumentNullException(nameof(spec));

            var encrypted = spec.GetEncryptedTokens(cfg);
            if (!string.IsNullOrWhiteSpace(encrypted))
            {
                try
                {
                    return spec.SplitTokens(SecretProtector.Unprotect(encrypted));
                }
                catch (Exception ex)
                {
                    LogHelper.LogError(ex, spec.DecryptLogContext);
                    return new List<string>();
                }
            }

            return spec.SplitTokens(string.Join(";", spec.GetPlaintextTokens(cfg) ?? new List<string>()));
        }

        public static void SetTokens(AppConfig cfg, SignProviderSpec spec, IEnumerable<string> tokens)
        {
            if (cfg == null) return;
            if (spec == null) throw new ArgumentNullException(nameof(spec));

            var list = tokens?.Where(t => !string.IsNullOrWhiteSpace(t)).Distinct().ToList() ?? new List<string>();
            spec.SetEncryptedTokens(cfg, list.Count == 0 ? "" : SecretProtector.Protect(string.Join(";", list)));
            spec.SetPlaintextTokens(cfg, new List<string>());
        }

        public static void NormalizeBeforeSave(AppConfig cfg, SignProviderSpec spec)
        {
            if (cfg == null) return;
            if (spec == null) throw new ArgumentNullException(nameof(spec));

            var plaintextTokens = spec.GetPlaintextTokens(cfg) ?? new List<string>();
            if (plaintextTokens.Count > 0)
            {
                if (string.IsNullOrWhiteSpace(spec.GetEncryptedTokens(cfg)))
                    SetTokens(cfg, spec, plaintextTokens);
                else
                    spec.SetPlaintextTokens(cfg, new List<string>());
            }
        }

        public static void NormalizeAllBeforeSave(AppConfig cfg)
        {
            if (cfg == null) return;
            foreach (var spec in SignProviderSpec.All)
                NormalizeBeforeSave(cfg, spec);
        }
    }
}
