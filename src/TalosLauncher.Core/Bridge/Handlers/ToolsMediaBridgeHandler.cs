using System;
using System.Text.Json;
using System.Threading.Tasks;
using LauncherKit.Core.Bridge;
using TalosLauncher.Core.Services;

namespace TalosLauncher.Core.Bridge.Handlers
{
    public sealed class ToolsMediaBridgeHandler : IBridgeMethodHandler<BridgeExecutionContext>
    {
        public bool CanHandle(string method) =>
            method.StartsWith("tools.", StringComparison.Ordinal) ||
            method.StartsWith("media.", StringComparison.Ordinal);

        public async Task<object> HandleAsync(string method, JsonElement? args, BridgeExecutionContext ctx)
        {
            switch (method)
            {
                case "tools.getState":
                    return await Task.Run(() => ToolCatalogService.GetState(BridgeArgReader.RequireString(args, "iconName"))).ConfigureAwait(false);

                case "tools.probeWebsite":
                    return await WebsiteIconService.ProbeWebsiteAsync(BridgeArgReader.RequireString(args, "url")).ConfigureAwait(false);

                case "tools.importIcon":
                    return await Task.Run(() => WebsiteIconService.ImportLocalIcon(BridgeArgReader.RequireString(args, "filePath"))).ConfigureAwait(false);

                case "tools.addBuiltIn":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var toolId = BridgeArgReader.RequireString(args, "toolId");
                    var insertIndex = BridgeArgReader.GetInt(args, "insertIndex");
                    return await ctx.RunPreferenceAsync(() => new
                    {
                        state = ToolCatalogService.AddBuiltInTool(iconName, toolId, insertIndex),
                        games = GameCatalogService.ListConfiguredGames()
                    }).ConfigureAwait(false);
                }

                case "tools.addCustom":
                    return new
                    {
                        state = await ToolCatalogService.AddCustomToolAsync(
                            BridgeArgReader.RequireString(args, "iconName"),
                            BridgeArgReader.RequireString(args, "name"),
                            BridgeArgReader.RequireString(args, "url"),
                            BridgeArgReader.GetString(args, "localIconPath"),
                            BridgeArgReader.GetString(args, "preFetchedIconPath"),
                            BridgeArgReader.GetInt(args, "insertIndex")).ConfigureAwait(false),
                        games = GameCatalogService.ListConfiguredGames()
                    };

                case "tools.remove":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var toolId = BridgeArgReader.RequireString(args, "toolId");
                    return await ctx.RunPreferenceAsync(() => new
                    {
                        state = ToolCatalogService.RemoveTool(iconName, toolId),
                        games = GameCatalogService.ListConfiguredGames()
                    }).ConfigureAwait(false);
                }

                case "tools.reorder":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var toolIds = BridgeArgReader.GetStringList(args, "toolIds");
                    return await ctx.RunPreferenceAsync(() => new
                    {
                        state = ToolCatalogService.ReorderTools(iconName, toolIds),
                        games = GameCatalogService.ListConfiguredGames()
                    }).ConfigureAwait(false);
                }

                case "tools.refreshCustomIcon":
                    return new
                    {
                        state = await ToolCatalogService.RefreshCustomToolIconAsync(
                            BridgeArgReader.RequireString(args, "iconName"),
                            BridgeArgReader.RequireString(args, "toolId")).ConfigureAwait(false),
                        games = GameCatalogService.ListConfiguredGames()
                    };

                case "tools.reset":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    return await ctx.RunPreferenceAsync(() => new
                    {
                        state = ToolCatalogService.ResetTools(iconName),
                        games = GameCatalogService.ListConfiguredGames()
                    }).ConfigureAwait(false);
                }

                case "media.getCached":
                    return await Task.Run(() => GameMediaService.GetCachedMedia(BridgeArgReader.RequireString(args, "iconName"))).ConfigureAwait(false);

                case "media.refresh":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var force = BridgeArgReader.GetBool(args, "force") ?? false;
                    return await Task.Run(() => GameMediaService.RefreshMediaAsync(iconName, force)).ConfigureAwait(false);
                }

                case "media.setCustomVideo":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var filePath = BridgeArgReader.GetString(args, "filePath") ?? "";
                    return await ctx.RunPreferenceAsync(() =>
                    {
                        SettingsService.SetCustomVideoBackground(iconName, filePath);
                        return GameMediaService.GetCachedMedia(iconName);
                    }).ConfigureAwait(false);
                }

                default:
                    throw new NotSupportedException($"Unknown RPC method: {method}");
            }
        }
    }
}
