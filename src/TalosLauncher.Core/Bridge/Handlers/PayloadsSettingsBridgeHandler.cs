using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Threading.Tasks;
using LauncherKit.Core.Bridge;
using TalosLauncher.Core.Models;
using TalosLauncher.Core.Services;

namespace TalosLauncher.Core.Bridge.Handlers
{
    public sealed class PayloadsSettingsBridgeHandler : IBridgeMethodHandler<BridgeExecutionContext>
    {
        public bool CanHandle(string method) =>
            method.StartsWith("payloads.", StringComparison.Ordinal) ||
            method.StartsWith("migration.", StringComparison.Ordinal) ||
            method.StartsWith("settings.", StringComparison.Ordinal) ||
            method.StartsWith("logs.", StringComparison.Ordinal);

        public async Task<object> HandleAsync(string method, JsonElement? args, BridgeExecutionContext ctx)
        {
            switch (method)
            {
                case "payloads.list":
                    return await Task.Run(ServerPayloadService.ListProfiles).ConfigureAwait(false);

                case "payloads.checkIntegrity":
                    return await PayloadIntegrityService.CheckAsync(BridgeArgReader.RequireString(args, "iconName")).ConfigureAwait(false);

                case "payloads.setAutoUpdate":
                {
                    var iconName = BridgeArgReader.RequireString(args, "iconName");
                    var enabled = BridgeArgReader.GetBool(args, "enabled") ?? false;
                    return await ctx.RunPreferenceAsync(() => ServerPayloadService.SetAutoUpdate(iconName, enabled)).ConfigureAwait(false);
                }

                case "payloads.update":
                    return await ServerPayloadService.UpdateProfilesAsync(
                        BridgeArgReader.GetStringList(args, "iconNames"),
                        BridgeArgReader.GetBool(args, "force") ?? false).ConfigureAwait(false);

                case "payloads.cancel":
                    ServerPayloadService.CancelUpdate();
                    return true;

                case "payloads.importFromDir":
                {
                    var dir = BridgeArgReader.RequireString(args, "sourceDir");
                    return await Task.Run(() =>
                    {
                        var warnings = new List<string>();
                        var count = ServerPayloadService.ImportFromDirectory(dir, warnings);
                        return new { importedCount = count, profiles = ServerPayloadService.ListProfiles(), warnings };
                    }).ConfigureAwait(false);
                }

                case "migration.detect":
                    return await Task.Run(XelMigrationService.DetectLegacyInstallation).ConfigureAwait(false);

                case "migration.dismiss":
                    await ctx.RunPreferenceAsync(XelMigrationService.DismissMigrationPrompt).ConfigureAwait(false);
                    return true;

                case "migration.import":
                {
                    var opts = args.HasValue
                        ? JsonSerializer.Deserialize<ImportLegacyOptions>(args.Value.GetRawText(), ctx.JsonOptions)
                        : new ImportLegacyOptions();
                    return await XelMigrationService.ImportLegacyDataAsync(opts).ConfigureAwait(false);
                }

                case "settings.get":
                    return await ctx.RunPreferenceAsync(() => SettingsService.GetSettings(ctx.IsElevated)).ConfigureAwait(false);

                case "settings.update":
                {
                    var reqObj = args.HasValue
                        ? JsonSerializer.Deserialize<UpdateSettingsRequest>(args.Value.GetRawText(), ctx.JsonOptions)
                        : new UpdateSettingsRequest();
                    var updated = await ctx.RunPreferenceAsync(() => SettingsService.UpdateSettings(reqObj, ctx.IsElevated)).ConfigureAwait(false);
                    if (ctx.ApplySettingsToHostAsync != null)
                        await ctx.ApplySettingsToHostAsync(updated).ConfigureAwait(false);
                    return updated;
                }

                case "settings.openDir":
                {
                    var kind = BridgeArgReader.GetString(args, "kind") ?? "";
                    var path = BridgeArgReader.GetString(args, "path") ?? "";
                    var target = kind switch
                    {
                        "config" => LauncherPaths.DefaultConfigDir,
                        "payloads" => LauncherPaths.PayloadRootDir,
                        "logs" => LauncherPaths.LogsDir,
                        _ => path
                    };
                    SettingsService.OpenInExplorer(target, createIfMissing: kind is "config" or "payloads" or "logs");
                    return true;
                }

                case "logs.get":
                {
                    var maxLines = BridgeArgReader.GetInt(args, "maxLines") ?? 400;
                    return await Task.Run(() => SettingsService.GetLogsText(maxLines)).ConfigureAwait(false);
                }

                default:
                    throw new NotSupportedException($"Unknown RPC method: {method}");
            }
        }
    }
}
