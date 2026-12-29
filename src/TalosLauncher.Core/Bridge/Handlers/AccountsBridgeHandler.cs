using System;
using System.Text.Json;
using System.Threading.Tasks;
using LauncherKit.Core.Bridge;
using TalosLauncher.Core.Services;

namespace TalosLauncher.Core.Bridge.Handlers
{
    public sealed class AccountsBridgeHandler : IBridgeMethodHandler<BridgeExecutionContext>
    {
        public bool CanHandle(string method) =>
            method.StartsWith("accounts.", StringComparison.Ordinal);

        public async Task<object> HandleAsync(string method, JsonElement? args, BridgeExecutionContext ctx)
        {
            switch (method)
            {
                case "accounts.getState":
                    return await Task.Run(() => AccountService.GetState(BridgeArgReader.RequireString(args, "iconName"))).ConfigureAwait(false);

                case "accounts.add":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var remark = BridgeArgReader.RequireString(args, "remark");
                    return await ctx.RunPreferenceAsync(() => AccountService.AddAccount(iconName, remark)).ConfigureAwait(false);
                }

                case "accounts.backup":
                    return await AccountService.BackupCurrentAccountAsync(
                        BridgeArgReader.RequireString(args, "iconName"),
                        BridgeArgReader.RequireString(args, "accountId")).ConfigureAwait(false);

                case "accounts.switch":
                    return await AccountService.SwitchToAccountAsync(
                        BridgeArgReader.RequireString(args, "iconName"),
                        BridgeArgReader.RequireString(args, "accountId")).ConfigureAwait(false);

                case "accounts.setDefault":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var accountId = BridgeArgReader.RequireString(args, "accountId");
                    return await ctx.RunPreferenceAsync(() => AccountService.SetDefaultAccount(iconName, accountId)).ConfigureAwait(false);
                }

                case "accounts.setEnabled":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var accountId = BridgeArgReader.RequireString(args, "accountId");
                    var enabled = BridgeArgReader.GetBool(args, "enabled") ?? true;
                    return await ctx.RunPreferenceAsync(() => AccountService.SetAccountEnabled(iconName, accountId, enabled)).ConfigureAwait(false);
                }

                case "accounts.rename":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var accountId = BridgeArgReader.RequireString(args, "accountId");
                    var remark = BridgeArgReader.RequireString(args, "remark");
                    return await ctx.RunPreferenceAsync(() => AccountService.RenameAccount(iconName, accountId, remark)).ConfigureAwait(false);
                }

                case "accounts.delete":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var accountId = BridgeArgReader.RequireString(args, "accountId");
                    return await ctx.RunPreferenceAsync(() => AccountService.DeleteAccount(iconName, accountId)).ConfigureAwait(false);
                }

                case "accounts.reorder":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var orderedIds = BridgeArgReader.GetStringList(args, "orderedIds");
                    return await ctx.RunPreferenceAsync(() => AccountService.ReorderAccounts(iconName, orderedIds)).ConfigureAwait(false);
                }

                default:
                    throw new NotSupportedException($"Unknown RPC method: {method}");
            }
        }
    }
}
