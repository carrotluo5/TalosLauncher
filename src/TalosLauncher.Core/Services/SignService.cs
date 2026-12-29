using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public static class SignService
    {
        private const string StartupRunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const int QrStatusWaitScan = 100;
        private const int QrStatusWaitConfirm = 101;
        private const int QrStatusExpired = 102;

        public static event Action<SignProgressEvent> SignProgress;
        public static event Action<string> SkylandTokensChanged;

        public static SignProviderStateDto GetSkylandState() => GetState(SignProviderSpec.Skyland);
        public static SignProviderStateDto GetSkportState() => GetState(SignProviderSpec.Skport);

        public static async Task<SkylandQrLoginDto> CreateSkylandQrAsync(CancellationToken ct = default)
        {
            var login = await new SkylandService().CreateScanLoginAsync(ct).ConfigureAwait(false);
            return new SkylandQrLoginDto
            {
                ScanId = login.ScanId,
                ScanUrl = login.ScanUrl
            };
        }

        public static async Task<SkylandQrPollDto> PollSkylandQrAsync(string scanId, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(scanId))
                throw new ArgumentException("缺少扫码会话标识。", nameof(scanId));

            var svc = new SkylandService();
            var status = await svc.GetScanStatusAsync(scanId, ct).ConfigureAwait(false);
            if (!string.IsNullOrWhiteSpace(status.ScanCode))
            {
                var token = await svc.LoginByScanCodeAsync(status.ScanCode, ct).ConfigureAwait(false);
                var state = AppendSkylandTokens(token);
                SignProviderSpec.Skyland.LogStore.Append("森空岛扫码登录成功，已添加凭据。");
                return new SkylandQrPollDto
                {
                    Status = status.Status,
                    Message = "扫码登录成功",
                    Completed = true,
                    State = state
                };
            }

            if (status.Status == QrStatusExpired)
            {
                return new SkylandQrPollDto
                {
                    Status = status.Status,
                    Message = Localizer.GetRequiredString("App.Skyland.Error.QrExpired"),
                    Expired = true
                };
            }

            string msg = status.Status switch
            {
                QrStatusWaitScan => Localizer.GetRequiredString("App.Skyland.Progress.WaitScan"),
                QrStatusWaitConfirm => Localizer.GetRequiredString("App.Skyland.Progress.WaitConfirm"),
                _ => string.IsNullOrWhiteSpace(status.Message) ? "等待扫码..." : status.Message
            };

            return new SkylandQrPollDto
            {
                Status = status.Status,
                Message = msg
            };
        }

        public static async Task SendSkylandPhoneCodeAsync(string phone, CancellationToken ct = default)
        {
            await new SkylandService().SendPhoneCodeAsync(phone, ct).ConfigureAwait(false);
            SignProviderSpec.Skyland.LogStore.Append("已发送森空岛短信验证码。");
        }

        public static async Task<SignProviderStateDto> LoginSkylandByPhoneCodeAsync(
            string phone,
            string code,
            CancellationToken ct = default)
        {
            var token = await new SkylandService().LoginByPhoneCodeAsync(phone, code, ct).ConfigureAwait(false);
            var state = AppendSkylandTokens(token);
            SignProviderSpec.Skyland.LogStore.Append("森空岛验证码登录成功，已添加凭据。");
            return state;
        }

        public static async Task<SignProviderStateDto> LoginSkylandByPasswordAsync(
            string phone,
            string password,
            CancellationToken ct = default)
        {
            var token = await new SkylandService().LoginByPasswordAsync(phone, password, ct).ConfigureAwait(false);
            var state = AppendSkylandTokens(token);
            SignProviderSpec.Skyland.LogStore.Append("森空岛密码登录成功，已添加凭据。");
            return state;
        }

        public static SignProviderStateDto AppendSkylandTokens(string rawText) =>
            AppendTokens(SignProviderSpec.Skyland, rawText);

        public static SignProviderStateDto RemoveSkylandToken(int index) =>
            RemoveToken(SignProviderSpec.Skyland, index);

        public static SignProviderStateDto ClearSkylandTokens() =>
            ClearTokens(SignProviderSpec.Skyland);

        public static SignProviderStateDto UpdateSkylandSettings(bool? signEnabled, bool? startupSignEnabled) =>
            UpdateSettings(SignProviderSpec.Skyland, signEnabled, startupSignEnabled);

        public static Task<SignRunResultDto> SignSkylandNowAsync(CancellationToken ct = default) =>
            SignNowAsync(SignProviderSpec.Skyland, ct);

        public static SignProviderStateDto ClearSkylandLogs() =>
            ClearLogs(SignProviderSpec.Skyland);

        public static async Task<SignProviderStateDto> LoginSkportByPasswordAsync(
            string account,
            string password,
            CancellationToken ct = default)
        {
            var token = await new SkportService().LoginByPasswordAsync(account, password, ct).ConfigureAwait(false);
            var state = AppendSkportTokens(token);
            SignProviderSpec.Skport.LogStore.Append("SKPORT 账号登录成功，已添加凭据。");
            return state;
        }

        public static SignProviderStateDto AppendSkportTokens(string rawText) =>
            AppendTokens(SignProviderSpec.Skport, rawText);

        public static SignProviderStateDto RemoveSkportToken(int index) =>
            RemoveToken(SignProviderSpec.Skport, index);

        public static SignProviderStateDto ClearSkportTokens() =>
            ClearTokens(SignProviderSpec.Skport);

        public static SignProviderStateDto UpdateSkportSettings(bool? signEnabled, bool? startupSignEnabled) =>
            UpdateSettings(SignProviderSpec.Skport, signEnabled, startupSignEnabled);

        public static Task<SignRunResultDto> SignSkportNowAsync(CancellationToken ct = default) =>
            SignNowAsync(SignProviderSpec.Skport, ct);

        public static SignProviderStateDto ClearSkportLogs() =>
            ClearLogs(SignProviderSpec.Skport);

        public static async Task<List<(bool Success, string Message)>> RunStartupDueAutoSignsAsync(
            CancellationToken ct = default)
        {
            var notifications = new List<(bool Success, string Message)>();
            foreach (var spec in SignProviderSpec.All)
            {
                try
                {
                    var result = await SignAutoSignHelper.RunIfDueAsync(
                        spec,
                        spec.GetSignEnabled,
                        new Progress<string>(msg =>
                            SignProgress?.Invoke(new SignProgressEvent { Provider = spec.Id, Message = msg })),
                        ct).ConfigureAwait(false);
                    if (result.Notify)
                        notifications.Add((result.Success, $"{result.Title}: {result.Message}"));
                }
                catch (Exception ex)
                {
                    LogHelper.LogError(ex, spec.AutoSignLogContext);
                }
            }
            return notifications;
        }

        internal static string MaskToken(string token)
        {
            if (string.IsNullOrWhiteSpace(token)) return "";
            var trimmed = token.Trim();
            if (trimmed.Length <= 10)
                return trimmed[..Math.Min(2, trimmed.Length)] + "***";
            return $"{trimmed[..6]}...{trimmed[^4..]}";
        }

        private static SignProviderStateDto GetState(SignProviderSpec spec)
        {
            var cfg = ConfigHelper.Load();
            var tokens = SignTokenStorage.GetTokens(cfg, spec);
            return new SignProviderStateDto
            {
                Provider = spec.Id,
                TokenCount = tokens.Count,
                MaskedTokens = tokens.Select(MaskToken).ToList(),
                SignEnabled = spec.GetSignEnabled(cfg),
                StartupSignEnabled = spec.GetStartupSignEnabled(cfg),
                LastAutoSignDate = spec.GetLastAutoSignDate(cfg) ?? "",
                Logs = spec.LogStore.LoadRecent().TakeLast(200).ToList()
            };
        }

        private static SignProviderStateDto AppendTokens(SignProviderSpec spec, string rawText)
        {
            var incoming = spec.SplitTokens(rawText);
            if (incoming.Count == 0)
                throw new ArgumentException("未检测到有效的 Token。", nameof(rawText));

            ConfigHelper.Update(cfg =>
            {
                var existing = SignTokenStorage.GetTokens(cfg, spec);
                var merged = existing.Concat(incoming).Distinct().ToList();
                SignTokenStorage.SetTokens(cfg, spec, merged);
            });

            NotifyTokensChanged(spec);
            return GetState(spec);
        }

        private static SignProviderStateDto RemoveToken(SignProviderSpec spec, int index)
        {
            ConfigHelper.Update(cfg =>
            {
                var tokens = SignTokenStorage.GetTokens(cfg, spec);
                if (index >= 0 && index < tokens.Count)
                {
                    tokens.RemoveAt(index);
                    SignTokenStorage.SetTokens(cfg, spec, tokens);
                }
            });

            NotifyTokensChanged(spec);
            return GetState(spec);
        }

        private static SignProviderStateDto ClearTokens(SignProviderSpec spec)
        {
            ConfigHelper.Update(cfg => SignTokenStorage.SetTokens(cfg, spec, Array.Empty<string>()));
            NotifyTokensChanged(spec);
            return GetState(spec);
        }

        private static SignProviderStateDto UpdateSettings(SignProviderSpec spec, bool? signEnabled, bool? startupSignEnabled)
        {
            bool? applyStartup = null;
            ConfigHelper.Update(cfg =>
            {
                if (signEnabled.HasValue) spec.SetSignEnabled(cfg, signEnabled.Value);
                if (startupSignEnabled.HasValue)
                {
                    spec.SetStartupSignEnabled(cfg, startupSignEnabled.Value);
                    applyStartup = startupSignEnabled.Value;
                }
            });

            if (applyStartup.HasValue)
                ApplyStartupRegistration(spec.StartupRegistryValueName, spec.StartupCliFlag, applyStartup.Value);

            return GetState(spec);
        }

        private static async Task<SignRunResultDto> SignNowAsync(SignProviderSpec spec, CancellationToken ct)
        {
            var cfg = ConfigHelper.Load();
            var tokens = SignTokenStorage.GetTokens(cfg, spec);
            if (tokens.Count == 0)
                throw new InvalidOperationException(Localizer.GetRequiredString(spec.TokenRequiredResourceKey));

            var progress = new Progress<string>(msg =>
            {
                var line = spec.LogStore.Append(msg);
                SignProgress?.Invoke(new SignProgressEvent
                {
                    Provider = spec.Id,
                    Message = line
                });
            });

            var batch = await spec.SignDetailedAsync(tokens, progress, ct).ConfigureAwait(false);
            if (batch.Success)
            {
                var today = DateTime.Now.ToString("yyyy-MM-dd");
                ConfigHelper.Update(c => spec.SetLastAutoSignDate(c, today));
            }

            SignProgress?.Invoke(new SignProgressEvent
            {
                Provider = spec.Id,
                Message = batch.Success ? spec.SignCompleteSuccessText : spec.SignCompletePartialText,
                Done = true,
                Success = batch.Success
            });

            return new SignRunResultDto
            {
                Success = batch.Success,
                Succeeded = batch.Succeeded,
                Failed = batch.Failed,
                Messages = batch.Messages,
                State = GetState(spec)
            };
        }

        private static SignProviderStateDto ClearLogs(SignProviderSpec spec)
        {
            spec.LogStore.Clear();
            return GetState(spec);
        }

        private static void NotifyTokensChanged(SignProviderSpec spec)
        {
            if (ReferenceEquals(spec, SignProviderSpec.Skyland))
                SkylandTokensChanged?.Invoke("skyland");
        }

        private static void ApplyStartupRegistration(string valueName, string cliFlag, bool enabled)
        {
            try
            {
                using var key = Registry.CurrentUser.OpenSubKey(StartupRunKey, writable: true)
                    ?? Registry.CurrentUser.CreateSubKey(StartupRunKey, writable: true);
                if (key == null) return;

                if (!enabled)
                {
                    key.DeleteValue(valueName, throwOnMissingValue: false);
                    return;
                }

                var exe = Environment.ProcessPath ?? Process.GetCurrentProcess().MainModule?.FileName;
                if (string.IsNullOrWhiteSpace(exe))
                    exe = Path.Combine(AppContext.BaseDirectory, "TalosLauncher.exe");
                key.SetValue(valueName, $"\"{exe}\" {cliFlag}");
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"ApplyStartupRegistration({valueName})");
            }
        }
    }
}
