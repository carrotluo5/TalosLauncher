using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using XelLauncher.Models;

namespace XelLauncher.Helpers
{
    public sealed class SignProviderSpec
    {
        public string Id { get; init; } = "";
        public SignLogStore LogStore { get; init; }
        public string DecryptLogContext { get; init; } = "";
        public string StartupRegistryValueName { get; init; } = "";
        public string StartupCliFlag { get; init; } = "";
        public string AutoSignLogContext { get; init; } = "";
        public string AutoSignResourcePrefix { get; init; } = "";
        public string TokenRequiredResourceKey { get; init; } = "";
        public string SignCompleteSuccessText { get; init; } = "";
        public string SignCompletePartialText { get; init; } = "";

        public Func<AppConfig, string> GetEncryptedTokens { get; init; }
        public Action<AppConfig, string> SetEncryptedTokens { get; init; }
        public Func<AppConfig, List<string>> GetPlaintextTokens { get; init; }
        public Action<AppConfig, List<string>> SetPlaintextTokens { get; init; }
        public Func<AppConfig, bool> GetSignEnabled { get; init; }
        public Action<AppConfig, bool> SetSignEnabled { get; init; }
        public Func<AppConfig, bool> GetStartupSignEnabled { get; init; }
        public Action<AppConfig, bool> SetStartupSignEnabled { get; init; }
        public Func<AppConfig, string> GetLastAutoSignDate { get; init; }
        public Action<AppConfig, string> SetLastAutoSignDate { get; init; }
        public Func<string, List<string>> SplitTokens { get; init; }
        public Func<IEnumerable<string>, IProgress<string>, CancellationToken, Task<SignBatchResult>> SignDetailedAsync { get; init; }

        public static readonly SignProviderSpec Skyland = new()
        {
            Id = "skyland",
            LogStore = new SignLogStore("SkylandSign.log"),
            DecryptLogContext = "SkylandTokenDecrypt",
            StartupRegistryValueName = "TalosLauncherSkylandAutoSign",
            StartupCliFlag = "--skyland-auto-sign",
            AutoSignLogContext = "StartupSkylandAutoSign",
            AutoSignResourcePrefix = "App.Skyland.Auto.",
            TokenRequiredResourceKey = "App.Skyland.Error.TokenRequiredEnv",
            SignCompleteSuccessText = "森空岛全部签到完成",
            SignCompletePartialText = "森空岛签到结束（含部分失败）",
            GetEncryptedTokens = cfg => cfg.SkylandTokensEncrypted,
            SetEncryptedTokens = (cfg, value) => cfg.SkylandTokensEncrypted = value,
            GetPlaintextTokens = cfg => cfg.SkylandTokens,
            SetPlaintextTokens = (cfg, value) => cfg.SkylandTokens = value,
            GetSignEnabled = cfg => cfg.SkylandSignEnabled,
            SetSignEnabled = (cfg, value) => cfg.SkylandSignEnabled = value,
            GetStartupSignEnabled = cfg => cfg.SkylandStartupSignEnabled,
            SetStartupSignEnabled = (cfg, value) => cfg.SkylandStartupSignEnabled = value,
            GetLastAutoSignDate = cfg => cfg.SkylandLastAutoSignDate,
            SetLastAutoSignDate = (cfg, value) => cfg.SkylandLastAutoSignDate = value,
            SplitTokens = SkylandService.SplitTokens,
            SignDetailedAsync = (tokens, progress, ct) => new SkylandService().SignDetailedAsync(tokens, progress, ct)
        };

        public static readonly SignProviderSpec Skport = new()
        {
            Id = "skport",
            LogStore = new SignLogStore("SkportSign.log"),
            DecryptLogContext = "SkportTokenDecrypt",
            StartupRegistryValueName = "TalosLauncherSkportAutoSign",
            StartupCliFlag = "--skport-auto-sign",
            AutoSignLogContext = "StartupSkportAutoSign",
            AutoSignResourcePrefix = "App.Skport.Auto.",
            TokenRequiredResourceKey = "App.Skport.Error.TokenRequiredEnv",
            SignCompleteSuccessText = "SKPORT 全部签到完成",
            SignCompletePartialText = "SKPORT 签到结束（含部分失败）",
            GetEncryptedTokens = cfg => cfg.SkportTokensEncrypted,
            SetEncryptedTokens = (cfg, value) => cfg.SkportTokensEncrypted = value,
            GetPlaintextTokens = cfg => cfg.SkportTokens,
            SetPlaintextTokens = (cfg, value) => cfg.SkportTokens = value,
            GetSignEnabled = cfg => cfg.SkportSignEnabled,
            SetSignEnabled = (cfg, value) => cfg.SkportSignEnabled = value,
            GetStartupSignEnabled = cfg => cfg.SkportStartupSignEnabled,
            SetStartupSignEnabled = (cfg, value) => cfg.SkportStartupSignEnabled = value,
            GetLastAutoSignDate = cfg => cfg.SkportLastAutoSignDate,
            SetLastAutoSignDate = (cfg, value) => cfg.SkportLastAutoSignDate = value,
            SplitTokens = SkportService.SplitTokens,
            SignDetailedAsync = (tokens, progress, ct) => new SkportService().SignDetailedAsync(tokens, progress, ct)
        };

        public static readonly IReadOnlyList<SignProviderSpec> All = new[] { Skyland, Skport };
    }
}
