using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public static class AccountService
    {
        public static AccountStateDto GetState(string iconName) => GetState(iconName, ConfigHelper.Load());

        internal static AccountStateDto GetState(string iconName, AppConfig cfg)
        {
            var supported = Account.Supports(iconName);
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, iconName, StringComparison.OrdinalIgnoreCase));
            var enabled = entry?.AccountSwitchEnabled ?? false;

            if (!supported)
            {
                return new AccountStateDto
                {
                    IconName = iconName,
                    Supported = false,
                    Enabled = false
                };
            }

            var (accounts, order, defaultId, disabled) = SelectStore(cfg, iconName);
            var orderedIds = BuildOrderedIds(accounts, order);
            var backupRoot = GetBackupRoot(iconName);

            var list = new List<AccountInfoDto>(orderedIds.Count);
            foreach (var id in orderedIds)
            {
                if (!accounts.TryGetValue(id, out var remark)) continue;
                var snapshotMeta = Path.Combine(backupRoot, id, "snapshot.json");
                list.Add(new AccountInfoDto
                {
                    Id = id,
                    Remark = remark,
                    IsDefault = string.Equals(id, defaultId, StringComparison.Ordinal),
                    IsEnabled = !disabled.Contains(id),
                    HasSnapshot = File.Exists(snapshotMeta)
                });
            }

            bool sdkIdentified = cfg.AccountSdkDirectories != null &&
                                 cfg.AccountSdkDirectories.TryGetValue(iconName, out var sdkDir) &&
                                 !string.IsNullOrWhiteSpace(sdkDir);

            return new AccountStateDto
            {
                IconName = iconName,
                Supported = true,
                Enabled = enabled,
                SdkIdentified = sdkIdentified,
                DefaultAccountId = defaultId ?? "",
                Accounts = list
            };
        }

        public static AccountStateDto AddAccount(string iconName, string remark)
        {
            EnsureSupported(iconName);
            var trimmed = (remark ?? "").Trim();
            if (string.IsNullOrEmpty(trimmed))
                throw new ArgumentException("账号备注不能为空。", nameof(remark));

            var id = "A" + DateTime.Now.Ticks.ToString()[^6..];
            ConfigHelper.Update(cfg =>
            {
                var (accounts, order, defaultId, _) = SelectStore(cfg, iconName);
                while (accounts.ContainsKey(id))
                    id = "A" + (DateTime.Now.Ticks + Random.Shared.Next(1, 999)).ToString()[^6..];

                accounts[id] = trimmed;
                if (!order.Contains(id)) order.Add(id);
                if (string.IsNullOrEmpty(defaultId))
                    SetDefaultId(cfg, iconName, id);
            });

            return GetState(iconName);
        }

        public static async Task<AccountStateDto> BackupCurrentAccountAsync(string iconName, string accountId)
        {
            EnsureSupported(iconName);
            await Account.BackupAsync(iconName, accountId).ConfigureAwait(false);
            return GetState(iconName);
        }

        public static async Task<AccountStateDto> SwitchToAccountAsync(string iconName, string accountId)
        {
            EnsureSupported(iconName);
            await Account.RestoreAsync(iconName, accountId).ConfigureAwait(false);
            ConfigHelper.Update(cfg => SetDefaultId(cfg, iconName, accountId));
            return GetState(iconName);
        }

        public static AccountStateDto SetDefaultAccount(string iconName, string accountId)
        {
            EnsureSupported(iconName);
            ConfigHelper.Update(cfg =>
            {
                var (accounts, _, _, _) = SelectStore(cfg, iconName);
                if (!accounts.ContainsKey(accountId))
                    throw new InvalidOperationException("找不到指定的账号。");
                SetDefaultId(cfg, iconName, accountId);
            });
            return GetState(iconName);
        }

        public static AccountStateDto SetAccountEnabled(string iconName, string accountId, bool enabled)
        {
            EnsureSupported(iconName);
            ConfigHelper.Update(cfg =>
            {
                var (_, _, _, disabled) = SelectStore(cfg, iconName);
                if (enabled) disabled.Remove(accountId);
                else disabled.Add(accountId);
            });
            return GetState(iconName);
        }

        public static AccountStateDto RenameAccount(string iconName, string accountId, string newRemark)
        {
            EnsureSupported(iconName);
            var trimmed = (newRemark ?? "").Trim();
            if (string.IsNullOrEmpty(trimmed))
                throw new ArgumentException("账号备注不能为空。", nameof(newRemark));

            ConfigHelper.Update(cfg =>
            {
                var (accounts, _, _, _) = SelectStore(cfg, iconName);
                if (!accounts.ContainsKey(accountId))
                    throw new InvalidOperationException("找不到指定的账号。");
                accounts[accountId] = trimmed;
            });
            return GetState(iconName);
        }

        public static AccountStateDto DeleteAccount(string iconName, string accountId)
        {
            EnsureSupported(iconName);
            ConfigHelper.Update(cfg =>
            {
                var (accounts, order, defaultId, disabled) = SelectStore(cfg, iconName);
                accounts.Remove(accountId);
                order.Remove(accountId);
                disabled.Remove(accountId);
                if (string.Equals(defaultId, accountId, StringComparison.Ordinal))
                    SetDefaultId(cfg, iconName, "");
            });

            var backupDir = Path.Combine(GetBackupRoot(iconName), accountId);
            if (Directory.Exists(backupDir))
            {
                try { Directory.Delete(backupDir, true); }
                catch (Exception ex) { LogHelper.LogError(ex, $"DeleteAccountBackup({accountId})"); }
            }

            return GetState(iconName);
        }

        public static AccountStateDto ReorderAccounts(string iconName, IReadOnlyList<string> orderedIds)
        {
            EnsureSupported(iconName);
            ConfigHelper.Update(cfg =>
            {
                var list = (orderedIds ?? Array.Empty<string>()).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().ToList();
                if (iconName == "Endfield") cfg.EndfieldAccountOrder = list;
                else if (iconName == "GlobalEndfield") cfg.GlobalEndfieldAccountOrder = list;
                else cfg.AccountOrder = list;
            });
            return GetState(iconName);
        }

        private static void EnsureSupported(string iconName)
        {
            if (!Account.Supports(iconName))
                throw new NotSupportedException($"渠道 {iconName} 不支持账号无感切换。");
        }

        private static string GetBackupRoot(string iconName) => iconName switch
        {
            "Endfield" => ConfigHelper.EndAccountBackupDir,
            "GlobalEndfield" => ConfigHelper.GlobalEndAccountBackupDir,
            _ => ConfigHelper.AccountBackupDir
        };

        private static (Dictionary<string, string> accounts, List<string> order, string defaultId, HashSet<string> disabled) SelectStore(
            AppConfig cfg,
            string iconName)
        {
            return iconName switch
            {
                "Endfield" => (cfg.EndfieldAccounts, cfg.EndfieldAccountOrder, cfg.EndfieldDefaultAccount, cfg.EndfieldDisabledAccounts),
                "GlobalEndfield" => (cfg.GlobalEndfieldAccounts, cfg.GlobalEndfieldAccountOrder, cfg.GlobalEndfieldDefaultAccount, cfg.GlobalEndfieldDisabledAccounts),
                _ => (cfg.Accounts, cfg.AccountOrder, cfg.DefaultAccount, cfg.DisabledAccounts)
            };
        }

        private static void SetDefaultId(AppConfig cfg, string iconName, string accountId)
        {
            if (iconName == "Endfield") cfg.EndfieldDefaultAccount = accountId ?? "";
            else if (iconName == "GlobalEndfield") cfg.GlobalEndfieldDefaultAccount = accountId ?? "";
            else cfg.DefaultAccount = accountId ?? "";
        }

        private static List<string> BuildOrderedIds(Dictionary<string, string> accounts, List<string> order)
        {
            var ordered = order.Where(accounts.ContainsKey).ToList();
            foreach (var id in accounts.Keys)
                if (!ordered.Contains(id)) ordered.Add(id);
            return ordered;
        }
    }
}
