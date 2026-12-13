using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;
using Xunit;

namespace TalosLauncher.Core.Tests;

public class PayloadUpdateTests
{
    [Fact]
    public async Task ReportsEachChannelOnceAndIgnoresLateProgress()
    {
        var targets = ServerPayloadUpdater.Profiles.Take(2).ToArray();
        var events = new List<PayloadProgressEvent>();
        IProgress<ServerPayloadUpdateProgress> previous = null;
        var results = await ServerPayloadService.UpdateTargetsAsync(targets, (profile, progress, _) =>
        {
            if (profile == targets[0])
            {
                // Network timeouts are failures even when the HTTP client throws a cancellation exception.
                previous = progress;
                throw new TaskCanceledException("timeout");
            }
            progress.Report(new() { Stage = ServerPayloadUpdateStage.Downloading });
            progress.Report(new() { Stage = ServerPayloadUpdateStage.Completed });
            return Task.FromResult(new ServerPayloadUpdateResult { FileCount = 2, DownloadedBytes = 384 });
        }, events.Add, CancellationToken.None);

        previous.Report(new() { Stage = ServerPayloadUpdateStage.Downloading });
        Assert.Equal(new[] { "Failed", "Downloading", "Completed" }, events.Select(e => e.Stage));
        Assert.Equal(results, events.Where(e => e.Done));
        Assert.Equal(targets.Select(p => p.IconName), results.Select(e => e.IconName));
        Assert.True(results[0].Failed);
        Assert.Equal("timeout", results[0].ErrorMessage);
        Assert.False(results[1].Failed);
        Assert.Equal(384, results[1].TotalBytes);
    }

    [Fact]
    public async Task CancellationRetainsSuccessAndFinishesActiveAndQueuedChannels()
    {
        var targets = ServerPayloadUpdater.Profiles.Take(3).ToArray();
        var events = new List<PayloadProgressEvent>();
        using var cts = new CancellationTokenSource();
        int attempts = 0;
        var results = await ServerPayloadService.UpdateTargetsAsync(targets, (profile, progress, token) =>
        {
            attempts++;
            if (profile == targets[0])
                return Task.FromResult(new ServerPayloadUpdateResult { AlreadyCurrent = true });
            progress.Report(new() { Stage = ServerPayloadUpdateStage.Comparing });
            cts.Cancel();
            return Task.FromCanceled<ServerPayloadUpdateResult>(token);
        }, events.Add, cts.Token);

        Assert.Equal(2, attempts);
        Assert.Equal(new[] { "Completed", "Cancelled", "Cancelled" }, results.Select(e => e.Stage));
        Assert.Equal(results, events.Where(e => e.Done));
        Assert.Equal(targets.Select(p => p.IconName), results.Select(e => e.IconName));
        Assert.All(results, e => Assert.False(e.Failed));
    }
}
