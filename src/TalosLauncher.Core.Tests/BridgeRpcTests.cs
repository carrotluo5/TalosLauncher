using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using LauncherKit.Core.Bridge;
using TalosLauncher.Core.Bridge;
using TalosLauncher.Core.Bridge.Handlers;
using TalosLauncher.Core.Models;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;
using Xunit;

namespace TalosLauncher.Core.Tests;

[Collection("Startup and logs")]
public sealed class BridgeRpcTests
{
    private sealed class StubHandler(string prefix, Func<string, JsonElement?, BridgeExecutionContext, Task<object>> handle)
        : IBridgeMethodHandler<BridgeExecutionContext>
    {
        public bool CanHandle(string method) => method.StartsWith(prefix, StringComparison.Ordinal);
        public Task<object> HandleAsync(string method, JsonElement? args, BridgeExecutionContext ctx) =>
            handle(method, args, ctx);
    }

    private static BridgeRpcProcessor<BridgeExecutionContext> CreateCoreProcessor(BridgeExecutionContext ctx) =>
        new(ctx, new IBridgeMethodHandler<BridgeExecutionContext>[]
        {
            new GamesBridgeHandler(),
            new ToolsMediaBridgeHandler(),
            new AccountsBridgeHandler(),
            new PayloadsSettingsBridgeHandler(),
            new SignDashboardBridgeHandler()
        }, ctx.JsonOptions, LogHelper.LogError);

    [Fact]
    public void ArgReader_ParsesValidValuesAndFiltersInvalidInputs()
    {
        using var doc = JsonDocument.Parse("""
            {
              "name": "Arknights",
              "blank": "   ",
              "num": 42,
              "flagTrue": true,
              "flagFalse": false,
              "items": ["a", "  ", 123, null, "b"]
            }
            """);
        var root = doc.RootElement;

        Assert.Equal("Arknights", BridgeArgReader.RequireString(root, "name"));
        Assert.Throws<ArgumentException>(() => BridgeArgReader.RequireString(root, "missing"));
        Assert.Throws<ArgumentException>(() => BridgeArgReader.RequireString(root, "blank"));
        Assert.Throws<ArgumentException>(() => BridgeArgReader.RequireString(root, "num"));

        Assert.Equal("Arknights", BridgeArgReader.GetString(root, "name"));
        Assert.Null(BridgeArgReader.GetString(root, "num"));
        Assert.Null(BridgeArgReader.GetString(null, "name"));

        Assert.True(BridgeArgReader.GetBool(root, "flagTrue"));
        Assert.False(BridgeArgReader.GetBool(root, "flagFalse"));
        Assert.Null(BridgeArgReader.GetBool(root, "missing"));
        Assert.Null(BridgeArgReader.GetBool(root, "name"));

        Assert.Equal(42, BridgeArgReader.GetInt(root, "num"));
        Assert.Null(BridgeArgReader.GetInt(root, "name"));
        Assert.Null(BridgeArgReader.GetInt(root, "missing"));

        Assert.Equal(new[] { "a", "b" }, BridgeArgReader.GetStringList(root, "items"));
        Assert.Empty(BridgeArgReader.GetStringList(root, "name"));
        Assert.Empty(BridgeArgReader.GetStringList(null, "items"));
    }

    [Fact]
    public async Task Processor_HandlesMalformedJsonMissingMethodAndUnknownMethod()
    {
        var processor = new BridgeRpcProcessor<BridgeExecutionContext>(new BridgeExecutionContext(false), Array.Empty<IBridgeMethodHandler<BridgeExecutionContext>>(), BridgeExecutionContext.DefaultJsonOptions, LogHelper.LogError);

        Assert.Null(await processor.ProcessJsonAsync("{invalid json"));
        Assert.Null(await processor.ProcessJsonAsync("{\"id\":\"1\"}"));
        Assert.Null(await processor.ProcessJsonAsync("{\"id\":\"1\",\"method\":\"   \"}"));

        var unknown = await processor.ProcessJsonAsync("{\"id\":\"42\",\"method\":\"does.notExist\"}");
        Assert.NotNull(unknown);
        Assert.Equal("42", unknown.Id);
        Assert.False(unknown.Ok);
        Assert.Null(unknown.ErrorCode);
        Assert.Contains("Unknown RPC method: does.notExist", unknown.Error);

        var notificationError = await processor.ProcessJsonAsync("{\"method\":\"does.notExist\"}");
        Assert.Null(notificationError);
    }

    [Fact]
    public async Task Processor_MapsMissingServerPayloadExceptionWithCamelCaseErrorData()
    {
        var ctx = new BridgeExecutionContext(false);
        var processor = new BridgeRpcProcessor<BridgeExecutionContext>(ctx, new[]
        {
            new StubHandler("test.", (_, _, _) => throw new MissingServerPayloadException(
                "BilibiliEndfield",
                "终末地 B服",
                "终末地 官服",
                "EndBilibili",
                true,
                "缺少切服资源"))
        }, ctx.JsonOptions, LogHelper.LogError);

        var (response, method) = await processor.ProcessRequestAsync("{\"id\":\"req_7\",\"method\":\"test.missing\"}");
        Assert.Null(method);
        Assert.NotNull(response);
        Assert.Equal("req_7", response.Id);
        Assert.False(response.Ok);
        Assert.Equal("MISSING_SERVER_PAYLOAD", response.ErrorCode);
        Assert.Equal("缺少切服资源", response.Error);

        using var serialized = JsonDocument.Parse(processor.SerializeResponse(response));
        var errorData = serialized.RootElement.GetProperty("errorData");
        Assert.Equal("BilibiliEndfield", errorData.GetProperty("iconName").GetString());
        Assert.Equal("终末地 B服", errorData.GetProperty("targetLabel").GetString());
        Assert.Equal("终末地 官服", errorData.GetProperty("baseChannelLabel").GetString());
        Assert.Equal("EndBilibili", errorData.GetProperty("payloadDirectoryName").GetString());
        Assert.True(errorData.GetProperty("supportsOnlineUpdate").GetBoolean());

        using var evt = JsonDocument.Parse(processor.SerializeEvent("app:toast", new { kind = "info", message = "ok" }));
        Assert.Equal("app:toast", evt.RootElement.GetProperty("event").GetString());
        Assert.Equal("ok", evt.RootElement.GetProperty("payload").GetProperty("message").GetString());
    }

    [Fact]
    public async Task ExecutionContext_RunsPreferenceWritesSequentiallyInArrivalOrder()
    {
        var ctx = new BridgeExecutionContext(false);
        var order = new List<int>();
        var active = 0;
        var maxActive = 0;

        var tasks = Enumerable.Range(0, 12).Select(i => ctx.RunPreferenceAsync(() =>
        {
            var current = Interlocked.Increment(ref active);
            int seen;
            do
            {
                seen = Volatile.Read(ref maxActive);
            } while (current > seen && Interlocked.CompareExchange(ref maxActive, current, seen) != seen);

            Thread.Sleep(5);
            order.Add(i);
            Interlocked.Decrement(ref active);
        })).ToArray();

        await Task.WhenAll(tasks);

        Assert.Equal(1, maxActive);
        Assert.Equal(Enumerable.Range(0, 12), order);
    }

    [Fact]
    public async Task CoreHandlers_DispatchPlaytimeSettingsGamesPayloadsAndLogsEndToEnd()
    {
        var previousPrefs = TalosUiPreferences.Load();
        AppSettingsDto appliedSettings = null;
        var ctx = new BridgeExecutionContext(
            isElevated: false,
            applySettingsToHostAsync: updated =>
            {
                appliedSettings = updated;
                return Task.CompletedTask;
            });
        var processor = CreateCoreProcessor(ctx);

        try
        {
            var channelsRes = await processor.ProcessJsonAsync("{\"id\":\"1\",\"method\":\"games.listChannels\"}");
            Assert.True(channelsRes.Ok);
            Assert.NotEmpty(Assert.IsAssignableFrom<IEnumerable<GameChannelDto>>(channelsRes.Data));

            var selectRes = await processor.ProcessJsonAsync("{\"id\":\"2\",\"method\":\"games.select\",\"params\":{\"iconName\":\"Arknights\"}}");
            Assert.True(selectRes.Ok);
            Assert.Equal("Arknights", selectRes.Data);
            Assert.Equal("Arknights", ctx.SelectedIconName);
            Assert.Equal("Arknights", TalosUiPreferences.Load().SelectedIconName);

            var updateRes = await processor.ProcessJsonAsync("{\"id\":\"3\",\"method\":\"settings.update\",\"params\":{\"lowResourceMode\":true}}");
            Assert.True(updateRes.Ok);
            Assert.NotNull(appliedSettings);
            Assert.True(appliedSettings.LowResourceMode);
            Assert.True(TalosUiPreferences.Load().LowResourceMode);

            var getSettingsRes = await processor.ProcessJsonAsync("{\"id\":\"4\",\"method\":\"settings.get\"}");
            Assert.True(getSettingsRes.Ok);
            Assert.True(Assert.IsType<AppSettingsDto>(getSettingsRes.Data).LowResourceMode);

            var playtimeRes = await processor.ProcessJsonAsync("{\"id\":\"5\",\"method\":\"playtime.getStats\"}");
            Assert.True(playtimeRes.Ok);
            using var playtimeJson = JsonDocument.Parse(processor.SerializeResponse(playtimeRes));
            var data = playtimeJson.RootElement.GetProperty("data");
            Assert.Equal(30, data.GetProperty("dates").GetArrayLength());
            Assert.True(data.GetProperty("games").GetArrayLength() >= 2);

            var payloadsRes = await processor.ProcessJsonAsync("{\"id\":\"6\",\"method\":\"payloads.list\"}");
            Assert.True(payloadsRes.Ok);
            Assert.NotEmpty(Assert.IsAssignableFrom<IEnumerable<ServerPayloadInfoDto>>(payloadsRes.Data));

            var logsRes = await processor.ProcessJsonAsync("{\"id\":\"7\",\"method\":\"logs.get\",\"params\":{\"maxLines\":20}}");
            Assert.True(logsRes.Ok);
            Assert.IsType<string>(logsRes.Data);

            var missingLaunch = await processor.ProcessJsonAsync("{\"id\":\"8\",\"method\":\"games.launch\",\"params\":{}}");
            Assert.False(missingLaunch.Ok);
            Assert.Contains("iconName", missingLaunch.Error);

            var missingAccountRemark = await processor.ProcessJsonAsync("{\"id\":\"9\",\"method\":\"accounts.add\",\"params\":{\"iconName\":\"Arknights\"}}");
            Assert.False(missingAccountRemark.Ok);
            Assert.Contains("remark", missingAccountRemark.Error);
        }
        finally
        {
            TalosUiPreferences.Update(p =>
            {
                p.SelectedIconName = previousPrefs.SelectedIconName;
                p.LowResourceMode = previousPrefs.LowResourceMode;
            });
        }
    }
}
