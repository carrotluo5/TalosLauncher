using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using XelLauncher.Models;

namespace XelLauncher.Helpers
{
    public sealed class SignAutoSignResult
    {
        public bool Notify { get; init; }
        public bool Success { get; init; }
        public string Title { get; init; } = "";
        public string Message { get; init; } = "";
    }

    public static class SignAutoSignHelper
    {
        public static async Task<SignAutoSignResult> RunIfDueAsync(
            SignProviderSpec spec,
            Func<AppConfig, bool> enabledSelector,
            IProgress<string> progress = null,
            CancellationToken cancellationToken = default)
        {
            if (spec == null) throw new ArgumentNullException(nameof(spec));
            if (enabledSelector == null) throw new ArgumentNullException(nameof(enabledSelector));

            var cfg = ConfigHelper.Load();
            if (!enabledSelector(cfg))
                return new SignAutoSignResult();

            var today = DateTime.Now.ToString("yyyy-MM-dd");
            if (spec.GetLastAutoSignDate(cfg) == today)
                return new SignAutoSignResult();

            var prefix = spec.AutoSignResourcePrefix;
            var tokens = SignTokenStorage.GetTokens(cfg, spec);
            if (tokens.Count == 0)
            {
                var skipped = Localizer.GetRequiredString($"{prefix}NoToken");
                spec.LogStore.Append(skipped);
                return new SignAutoSignResult
                {
                    Notify = true,
                    Success = false,
                    Title = Localizer.GetRequiredString($"{prefix}Title"),
                    Message = skipped
                };
            }

            ReportProgress(spec, progress, Localizer.GetRequiredString($"{prefix}Start"));
            var logProgress = new Progress<string>(message => ReportProgress(spec, progress, message));
            var batch = await spec.SignDetailedAsync(tokens, logProgress, cancellationToken);
            cancellationToken.ThrowIfCancellationRequested();
            var results = batch.Messages;

            if (batch.Success)
                ConfigHelper.Update(current => spec.SetLastAutoSignDate(current, today));

            var message = results.Count == 0
                ? Localizer.GetRequiredString($"{prefix}Done")
                : string.Join(Environment.NewLine, results.Take(3));
            if (results.Count > 3)
                message += Environment.NewLine + string.Format(Localizer.GetRequiredString($"{prefix}MoreResults"), results.Count - 3);
            ReportProgress(spec, progress, Localizer.GetRequiredString(batch.Success
                ? $"{prefix}Complete" : "App.Sign.Incomplete"));

            return new SignAutoSignResult
            {
                Notify = true,
                Success = batch.Success,
                Title = Localizer.GetRequiredString(batch.Success
                    ? $"{prefix}CompleteTitle" : "App.Sign.Incomplete"),
                Message = message
            };
        }

        private static void ReportProgress(SignProviderSpec spec, IProgress<string> progress, string message)
        {
            spec.LogStore.Append(message);
            progress?.Report(message);
        }
    }
}
