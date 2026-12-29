using System;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using LauncherKit.Core.Bridge;
using TalosLauncher.Core.Services;

namespace TalosLauncher.Core.Bridge.Handlers
{
    public sealed class SignDashboardBridgeHandler : IBridgeMethodHandler<BridgeExecutionContext>
    {
        public bool CanHandle(string method) =>
            method.StartsWith("sign.", StringComparison.Ordinal) ||
            method.StartsWith("playtime.", StringComparison.Ordinal) ||
            method.StartsWith("dashboard.", StringComparison.Ordinal);

        public async Task<object> HandleAsync(string method, JsonElement? args, BridgeExecutionContext ctx)
        {
            switch (method)
            {
                case "sign.getSkyland":
                    return await Task.Run(SignService.GetSkylandState).ConfigureAwait(false);

                case "sign.skylandCreateQr":
                    return await SignService.CreateSkylandQrAsync().ConfigureAwait(false);

                case "sign.skylandPollQr":
                {
                    // Finish the network attempt before the UI's 30-second RPC deadline.
                    using var poll = new CancellationTokenSource(TimeSpan.FromSeconds(25));
                    return await SignService.PollSkylandQrAsync(BridgeArgReader.RequireString(args, "scanId"), poll.Token)
                        .ConfigureAwait(false);
                }

                case "sign.skylandSendCode":
                    await SignService.SendSkylandPhoneCodeAsync(BridgeArgReader.RequireString(args, "phone")).ConfigureAwait(false);
                    return true;

                case "sign.skylandLoginCode":
                    return await SignService.LoginSkylandByPhoneCodeAsync(
                        BridgeArgReader.RequireString(args, "phone"),
                        BridgeArgReader.RequireString(args, "code")).ConfigureAwait(false);

                case "sign.skylandLoginPassword":
                    return await SignService.LoginSkylandByPasswordAsync(
                        BridgeArgReader.RequireString(args, "phone"),
                        BridgeArgReader.RequireString(args, "password")).ConfigureAwait(false);

                case "sign.skylandAddTokens":
                {
                    var tokens = BridgeArgReader.RequireString(args, "tokens");
                    return await ctx.RunPreferenceAsync(() => SignService.AppendSkylandTokens(tokens)).ConfigureAwait(false);
                }

                case "sign.skylandRemoveToken":
                {
                    var index = BridgeArgReader.GetInt(args, "index") ?? -1;
                    return await ctx.RunPreferenceAsync(() => SignService.RemoveSkylandToken(index)).ConfigureAwait(false);
                }

                case "sign.skylandClearTokens":
                    return await ctx.RunPreferenceAsync(SignService.ClearSkylandTokens).ConfigureAwait(false);

                case "sign.skylandSignNow":
                    return await SignService.SignSkylandNowAsync().ConfigureAwait(false);

                case "sign.skylandUpdateSettings":
                {
                    var signEnabled = BridgeArgReader.GetBool(args, "signEnabled");
                    var startupSignEnabled = BridgeArgReader.GetBool(args, "startupSignEnabled");
                    return await ctx.RunPreferenceAsync(() => SignService.UpdateSkylandSettings(signEnabled, startupSignEnabled)).ConfigureAwait(false);
                }

                case "sign.skylandClearLogs":
                    return await ctx.RunPreferenceAsync(SignService.ClearSkylandLogs).ConfigureAwait(false);

                case "sign.getSkport":
                    return await Task.Run(SignService.GetSkportState).ConfigureAwait(false);

                case "sign.skportLoginPassword":
                    return await SignService.LoginSkportByPasswordAsync(
                        BridgeArgReader.RequireString(args, "account"),
                        BridgeArgReader.RequireString(args, "password")).ConfigureAwait(false);

                case "sign.skportAddTokens":
                {
                    var tokens = BridgeArgReader.RequireString(args, "tokens");
                    return await ctx.RunPreferenceAsync(() => SignService.AppendSkportTokens(tokens)).ConfigureAwait(false);
                }

                case "sign.skportRemoveToken":
                {
                    var index = BridgeArgReader.GetInt(args, "index") ?? -1;
                    return await ctx.RunPreferenceAsync(() => SignService.RemoveSkportToken(index)).ConfigureAwait(false);
                }

                case "sign.skportClearTokens":
                    return await ctx.RunPreferenceAsync(SignService.ClearSkportTokens).ConfigureAwait(false);

                case "sign.skportSignNow":
                    return await SignService.SignSkportNowAsync().ConfigureAwait(false);

                case "sign.skportUpdateSettings":
                {
                    var signEnabled = BridgeArgReader.GetBool(args, "signEnabled");
                    var startupSignEnabled = BridgeArgReader.GetBool(args, "startupSignEnabled");
                    return await ctx.RunPreferenceAsync(() => SignService.UpdateSkportSettings(signEnabled, startupSignEnabled)).ConfigureAwait(false);
                }

                case "sign.skportClearLogs":
                    return await ctx.RunPreferenceAsync(SignService.ClearSkportLogs).ConfigureAwait(false);

                case "playtime.getStats":
                    return await Task.Run(PlaytimeService.GetStats).ConfigureAwait(false);

                case "dashboard.get":
                    return await Task.Run(() => DashboardService.GetCachedDashboard(BridgeArgReader.RequireString(args, "iconName"))).ConfigureAwait(false);

                case "dashboard.refresh":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var force = BridgeArgReader.GetBool(args, "force") ?? false;
                    return await Task.Run(() => DashboardService.RefreshDashboardAsync(iconName, force)).ConfigureAwait(false);
                }

                case "dashboard.switchRole":
                    return await DashboardService.SwitchRoleAsync(
                        BridgeArgReader.RequireString(args, "iconName"),
                        BridgeArgReader.GetInt(args, "direction") ?? 1).ConfigureAwait(false);

                case "dashboard.setExpanded":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var expanded = BridgeArgReader.GetBool(args, "expanded") ?? false;
                    return await ctx.RunPreferenceAsync(() => DashboardService.SetExpanded(iconName, expanded)).ConfigureAwait(false);
                }

                case "dashboard.setVisible":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var visible = BridgeArgReader.GetBool(args, "visible") ?? true;
                    return await ctx.RunPreferenceAsync(() => DashboardService.SetVisible(iconName, visible)).ConfigureAwait(false);
                }

                default:
                    throw new NotSupportedException($"Unknown RPC method: {method}");
            }
        }
    }
}
