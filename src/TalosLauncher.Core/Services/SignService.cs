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
        private const string SkylandStartupValueName = "TalosLauncherSkylandAutoSign";
        private const string SkportStartupValueName = "TalosLauncherSkportAutoSign";
        private const int QrStatusWaitScan = 100;
        private const int QrStatusWaitConfirm = 101;
        private const int QrStatusExpired = 102;

        public static event Action<SignProgressEvent> SignProgress;
        public static event Action<string> SkylandTokensChanged;

        public static SignProviderStateDto GetSkylandState()
        {
            var cfg = ConfigHelper.Load();
            var tokens = SkylandTokenStorage.GetTokens(cfg);
            return new SignProviderStateDto
            {
                Provider = "skyland",
                TokenCount = tokens.Count,
                MaskedTokens = tokens.Select(MaskToken).ToList(),
                SignEnabled = cfg.SkylandSignEnabled,
                StartupSignEnabled = cfg.SkylandStartupSignEnabled,
                LastAutoSignDate = cfg.SkylandLastAutoSignDate ?? "",
                Logs = SkylandLogStore.LoadRecent().TakeLast(200).ToList()
            };
        }

        public static SignProviderStateDto GetSkportState()
        {
            var cfg = ConfigHelper.Load();
            var tokens = SkportTokenStorage.GetTokens(cfg);
            return new SignProviderStateDto
            {
                Provider = "skport",
                TokenCount = tokens.Count,
                MaskedTokens = tokens.Select(MaskToken).ToList(),
                SignEnabled = cfg.SkportSignEnabled,
                StartupSignEnabled = cfg.SkportStartupSignEnabled,
                LastAutoSignDate = cfg.SkportLastAutoSignDate ?? "",
                Logs = SkportLogStore.LoadRecent().TakeLast(200).ToList()
            };
        }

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
                SkylandLogStore.Append("森空岛扫码登录成功，已添加凭据。");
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
            SkylandLogStore.Append("已发送森空岛短信验证码。");
        }

        public static async Task<SignProviderStateDto> LoginSkylandByPhoneCodeAsync(
            string phone,
            string code,
            CancellationToken ct = default)
        {
            var token = await new SkylandService().LoginByPhoneCodeAsync(phone, code, ct).ConfigureAwait(false);
            var state = AppendSkylandTokens(token);
            SkylandLogStore.Append("森空岛验证码登录成功，已添加凭据。");
            return state;
        }

        public static async Task<SignProviderStateDto> LoginSkylandByPasswordAsync(
            string phone,
            string password,
            CancellationToken ct = default)
        {
            var token = await new SkylandService().LoginByPasswordAsync(phone, password, ct).ConfigureAwait(false);
            var state = AppendSkylandTokens(token);
            SkylandLogStore.Append("森空岛密码登录成功，已添加凭据。");
            return state;
        }

        public static SignProviderStateDto AppendSkylandTokens(string rawText)
        {
            var incoming = SkylandService.SplitTokens(rawText);
            if (incoming.Count == 0)
                throw new ArgumentException("未检测到有效的 Token。", nameof(rawText));

            ConfigHelper.Update(cfg =>
            {
                var existing = SkylandTokenStorage.GetTokens(cfg);
                var merged = existing.Concat(incoming).Distinct().ToList();
                SkylandTokenStorage.SetTokens(cfg, merged);
            });

            SkylandTokensChanged?.Invoke("skyland");
            return GetSkylandState();
        }

        public static SignProviderStateDto RemoveSkylandToken(int index)
        {
            ConfigHelper.Update(cfg =>
            {
                var tokens = SkylandTokenStorage.GetTokens(cfg);
                if (index >= 0 && index < tokens.Count)
                {
                    tokens.RemoveAt(index);
                    SkylandTokenStorage.SetTokens(cfg, tokens);
                }
            });

            SkylandTokensChanged?.Invoke("skyland");
            return GetSkylandState();
        }

        public static SignProviderStateDto ClearSkylandTokens()
        {
            ConfigHelper.Update(cfg => SkylandTokenStorage.SetTokens(cfg, Array.Empty<string>()));
            SkylandTokensChanged?.Invoke("skyland");
            return GetSkylandState();
        }

        public static SignProviderStateDto UpdateSkylandSettings(bool? signEnabled, bool? startupSignEnabled)
        {
            bool? applyStartup = null;
            ConfigHelper.Update(cfg =>
            {
                if (signEnabled.HasValue) cfg.SkylandSignEnabled = signEnabled.Value;
                if (startupSignEnabled.HasValue)
                {
                    cfg.SkylandStartupSignEnabled = startupSignEnabled.Value;
                    applyStartup = startupSignEnabled.Value;
                }
            });

            if (applyStartup.HasValue)
                ApplyStartupRegistration(SkylandStartupValueName, "--skyland-auto-sign", applyStartup.Value);

            return GetSkylandState();
        }

        public static async Task<SignRunResultDto> SignSkylandNowAsync(CancellationToken ct = default)
        {
            var cfg = ConfigHelper.Load();
            var tokens = SkylandTokenStorage.GetTokens(cfg);
            if (tokens.Count == 0)
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Skyland.Error.TokenRequiredEnv"));

            var progress = new Progress<string>(msg =>
            {
                var line = SkylandLogStore.Append(msg);
                SignProgress?.Invoke(new SignProgressEvent
                {
                    Provider = "skyland",
                    Message = line
                });
            });

            var batch = await new SkylandService().SignDetailedAsync(tokens, progress, ct).ConfigureAwait(false);
            if (batch.Success)
            {
                var today = DateTime.Now.ToString("yyyy-MM-dd");
                ConfigHelper.Update(c => c.SkylandLastAutoSignDate = today);
            }

            SignProgress?.Invoke(new SignProgressEvent
            {
                Provider = "skyland",
                Message = batch.Success ? "森空岛全部签到完成" : "森空岛签到结束（含部分失败）",
                Done = true,
                Success = batch.Success
            });

            return new SignRunResultDto
            {
                Success = batch.Success,
                Succeeded = batch.Succeeded,
                Failed = batch.Failed,
                Messages = batch.Messages,
                State = GetSkylandState()
            };
        }

        public static SignProviderStateDto ClearSkylandLogs()
        {
            SkylandLogStore.Clear();
            return GetSkylandState();
        }

        public static async Task<SignProviderStateDto> LoginSkportByPasswordAsync(
            string account,
            string password,
            CancellationToken ct = default)
        {
            var token = await new SkportService().LoginByPasswordAsync(account, password, ct).ConfigureAwait(false);
            var state = AppendSkportTokens(token);
            SkportLogStore.Append("SKPORT 账号登录成功，已添加凭据。");
            return state;
        }

        public static SignProviderStateDto AppendSkportTokens(string rawText)
        {
            var incoming = SkportService.SplitTokens(rawText);
            if (incoming.Count == 0)
                throw new ArgumentException("未检测到有效的 Token。", nameof(rawText));

            ConfigHelper.Update(cfg =>
            {
                var existing = SkportTokenStorage.GetTokens(cfg);
                var merged = existing.Concat(incoming).Distinct().ToList();
                SkportTokenStorage.SetTokens(cfg, merged);
            });

            return GetSkportState();
        }

        public static SignProviderStateDto RemoveSkportToken(int index)
        {
            ConfigHelper.Update(cfg =>
            {
                var tokens = SkportTokenStorage.GetTokens(cfg);
                if (index >= 0 && index < tokens.Count)
                {
                    tokens.RemoveAt(index);
                    SkportTokenStorage.SetTokens(cfg, tokens);
                }
            });

            return GetSkportState();
        }

        public static SignProviderStateDto ClearSkportTokens()
        {
            ConfigHelper.Update(cfg => SkportTokenStorage.SetTokens(cfg, Array.Empty<string>()));
            return GetSkportState();
        }

        public static SignProviderStateDto UpdateSkportSettings(bool? signEnabled, bool? startupSignEnabled)
        {
            bool? applyStartup = null;
            ConfigHelper.Update(cfg =>
            {
                if (signEnabled.HasValue) cfg.SkportSignEnabled = signEnabled.Value;
                if (startupSignEnabled.HasValue)
                {
                    cfg.SkportStartupSignEnabled = startupSignEnabled.Value;
                    applyStartup = startupSignEnabled.Value;
                }
            });

            if (applyStartup.HasValue)
                ApplyStartupRegistration(SkportStartupValueName, "--skport-auto-sign", applyStartup.Value);

            return GetSkportState();
        }

        public static async Task<SignRunResultDto> SignSkportNowAsync(CancellationToken ct = default)
        {
            var cfg = ConfigHelper.Load();
            var tokens = SkportTokenStorage.GetTokens(cfg);
            if (tokens.Count == 0)
                throw new InvalidOperationException(Localizer.GetRequiredString("App.Skport.Error.TokenRequiredEnv"));

            var progress = new Progress<string>(msg =>
            {
                var line = SkportLogStore.Append(msg);
                SignProgress?.Invoke(new SignProgressEvent
                {
                    Provider = "skport",
                    Message = line
                });
            });

            var batch = await new SkportService().SignDetailedAsync(tokens, progress, ct).ConfigureAwait(false);
            if (batch.Success)
            {
                var today = DateTime.Now.ToString("yyyy-MM-dd");
                ConfigHelper.Update(c => c.SkportLastAutoSignDate = today);
            }

            SignProgress?.Invoke(new SignProgressEvent
            {
                Provider = "skport",
                Message = batch.Success ? "SKPORT 全部签到完成" : "SKPORT 签到结束（含部分失败）",
                Done = true,
                Success = batch.Success
            });

            return new SignRunResultDto
            {
                Success = batch.Success,
                Succeeded = batch.Succeeded,
                Failed = batch.Failed,
                Messages = batch.Messages,
                State = GetSkportState()
            };
        }

        public static SignProviderStateDto ClearSkportLogs()
        {
            SkportLogStore.Clear();
            return GetSkportState();
        }

        public static async Task<List<(bool Success, string Message)>> RunStartupDueAutoSignsAsync(
            CancellationToken ct = default)
        {
            var notifications = new List<(bool Success, string Message)>();

            try
            {
                var r1 = await SkylandAutoSignHelper.RunIfDueAsync(
                    cfg => cfg.SkylandSignEnabled,
                    new Progress<string>(msg =>
                        SignProgress?.Invoke(new SignProgressEvent { Provider = "skyland", Message = msg })),
                    ct).ConfigureAwait(false);
                if (r1.Notify)
                    notifications.Add((r1.Success, $"{r1.Title}: {r1.Message}"));
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, "StartupSkylandAutoSign");
            }

            try
            {
                var r2 = await SkportAutoSignHelper.RunIfDueAsync(
                    cfg => cfg.SkportSignEnabled,
                    new Progress<string>(msg =>
                        SignProgress?.Invoke(new SignProgressEvent { Provider = "skport", Message = msg })),
                    ct).ConfigureAwait(false);
                if (r2.Notify)
                    notifications.Add((r2.Success, $"{r2.Title}: {r2.Message}"));
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, "StartupSkportAutoSign");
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
