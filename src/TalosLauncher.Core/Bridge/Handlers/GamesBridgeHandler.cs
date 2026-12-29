using System;
using System.Text.Json;
using System.Threading.Tasks;
using LauncherKit.Core.Bridge;
using TalosLauncher.Core.Services;

namespace TalosLauncher.Core.Bridge.Handlers
{
    public sealed class GamesBridgeHandler : IBridgeMethodHandler<BridgeExecutionContext>
    {
        public bool CanHandle(string method) =>
            method.StartsWith("games.", StringComparison.Ordinal);

        public async Task<object> HandleAsync(string method, JsonElement? args, BridgeExecutionContext ctx)
        {
            switch (method)
            {
                case "games.list":
                    return await Task.Run(GameCatalogService.ListConfiguredGames).ConfigureAwait(false);

                case "games.listChannels":
                    return await Task.Run(GameCatalogService.ListAvailableChannels).ConfigureAwait(false);

                case "games.select":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    await ctx.RunPreferenceAsync(() =>
                    {
                        ctx.SelectedIconName = iconName;
                        TalosUiPreferences.Update(p => p.SelectedIconName = iconName);
                    }).ConfigureAwait(false);
                    return iconName;
                }

                case "games.add":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    return await ctx.RunPreferenceAsync(() =>
                    {
                        var added = GameCatalogService.AddGame(iconName);
                        ctx.SelectedIconName = added.IconName;
                        return added;
                    }).ConfigureAwait(false);
                }

                case "games.remove":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    return await ctx.RunPreferenceAsync(() =>
                    {
                        GameCatalogService.RemoveGame(iconName);
                        return GameCatalogService.ListConfiguredGames();
                    }).ConfigureAwait(false);
                }

                case "games.reorder":
                {
                    var iconNames = BridgeArgReader.GetStringList(args, "iconNames");
                    return await ctx.RunPreferenceAsync(() =>
                    {
                        GameCatalogService.ReorderGames(iconNames);
                        return GameCatalogService.ListConfiguredGames();
                    }).ConfigureAwait(false);
                }

                case "games.getStatus":
                    return await Task.Run(() => GameStatusService.GetCachedStatus(BridgeArgReader.RequireString(args, "iconName"))).ConfigureAwait(false);

                case "games.refreshStatus":
                    return await Task.Run(() => GameStatusService.RefreshStatusAsync(BridgeArgReader.RequireString(args, "iconName"))).ConfigureAwait(false);

                case "games.updateSettings":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    return await ctx.RunPreferenceAsync(() => GameCatalogService.UpdateGameSettings(
                        iconName,
                        BridgeArgReader.GetString(args, "rootPath"),
                        BridgeArgReader.GetBool(args, "accountSwitchEnabled"),
                        BridgeArgReader.GetBool(args, "customLaunchArgsEnabled"),
                        BridgeArgReader.GetString(args, "customLaunchArgs"),
                        BridgeArgReader.GetBool(args, "independentChannelClient"))).ConfigureAwait(false);
                }

                case "games.launch":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var accountId = BridgeArgReader.GetString(args, "accountId");
                    await GameLifecycleService.LaunchAsync(
                        iconName,
                        accountId,
                        ctx.PickFolderAsync,
                        isElevated: ctx.IsElevated)
                        .ConfigureAwait(false);
                    return true;
                }

                case "games.stop":
                    return await GameLifecycleService.StopAsync(BridgeArgReader.RequireString(args, "iconName")).ConfigureAwait(false);

                case "games.startUpdate":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var cancelled = false;
                    await GameLifecycleService.StartInstallOrUpdateAsync(
                        iconName,
                        async title =>
                        {
                            var directory = await ctx.PickFolderAsync(title).ConfigureAwait(false);
                            cancelled = string.IsNullOrWhiteSpace(directory);
                            return directory;
                        })
                        .ConfigureAwait(false);
                    return !cancelled;
                }

                case "games.pauseUpdate":
                    return GameLifecycleService.PauseUpdate(BridgeArgReader.RequireString(args, "iconName"));

                case "games.startPreload":
                    await GameLifecycleService.StartPreloadAsync(BridgeArgReader.RequireString(args, "iconName")).ConfigureAwait(false);
                    return true;

                case "games.startRepair":
                    await GameLifecycleService.StartRepairAsync(BridgeArgReader.RequireString(args, "iconName")).ConfigureAwait(false);
                    return true;

                case "games.clearCache":
                    return await Task.Run(() => GameLifecycleService.ClearDownloadCache(BridgeArgReader.RequireString(args, "iconName"))).ConfigureAwait(false);

                default:
                    throw new NotSupportedException($"Unknown RPC method: {method}");
            }
        }
    }
}
