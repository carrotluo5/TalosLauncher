using System;
using System.Collections.Concurrent;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;
using XelLauncher.Models;
using Xunit;

namespace TalosLauncher.Core.Tests;

[CollectionDefinition("Startup and logs", DisableParallelization = true)]
public sealed class StartupCollection { }

[Collection("Startup and logs")]
public sealed class LauncherStartupTests
{
    [Fact]
    public void BootSnapshot_ReusesConfigAndExposesVideoAvailabilityWhilePlaybackIsDisabled()
    {
        var cfg = new AppConfig
        {
            Games = [new() { IconName = "Endfield" }, new() { IconName = "Arknights", AccountSwitchEnabled = true }],
            Accounts = { ["A1"] = "test" },
            ShowGameData = false
        };
        Directory.CreateDirectory(LauncherPaths.CustomMediaDir);
        var video = Path.Combine(LauncherPaths.CustomMediaDir, "fixture.mp4");
        File.WriteAllText(video, "fixture");
        var prefs = new TalosUiPreferencesData
        {
            SelectedIconName = "arknights",
            EnableVideoBackground = false,
            CustomVideoBgPaths = { ["Arknights"] = video }
        };
        try
        {
            var state = LauncherBootState.Create(false, cfg, prefs,
                p => ReferenceEquals(p, prefs) ? new() : throw new InvalidOperationException(),
                c => ReferenceEquals(c, cfg) ? [new() { SupportsOnlineUpdate = true }] : throw new InvalidOperationException());

            Assert.True(state.ShouldPromptPayloadOnboarding);
            Assert.Equal("Arknights", state.SelectedIconName);
            Assert.False(state.Settings.EnableVideoBackground);
            var data = state.SelectedGameData;
            Assert.Equal("Arknights", data.Status.IconName);
            Assert.True(data.Media.IsVideoEnabled);
            Assert.StartsWith("https://media.talos.local/fixture.mp4", data.Media.CustomVideoUrl);
            Assert.False(data.Dashboard.Visible);
            Assert.True(data.Accounts.Enabled);
            Assert.Equal("A1", Assert.Single(data.Accounts.Accounts).Id);
        }
        finally
        {
            File.Delete(video);
        }
    }

    [Fact]
    public void BootSnapshot_FailedMigrationAndAccountsDoNotHideGamesOrTriggerOnboarding()
    {
        var cfg = new AppConfig { Games = [new() { IconName = "Arknights" }], AccountOrder = null };
        var state = LauncherBootState.Create(false, cfg, new() { SelectedIconName = "missing" },
            _ => throw new IOException("migration unavailable"), _ => [new() { SupportsOnlineUpdate = true }]);

        Assert.False(state.Migration.ShouldPromptImport);
        Assert.False(state.ShouldPromptPayloadOnboarding);
        Assert.Equal("Arknights", state.SelectedIconName);
        Assert.NotNull(state.SelectedGameData.Media);
        Assert.NotNull(state.SelectedGameData.Dashboard);
        Assert.NotNull(state.SelectedGameData.Status);
        Assert.Null(state.SelectedGameData.Accounts);
    }

    [Fact]
    public void BootSnapshot_EmptyLibraryAndMissingPayloadDirectoryAreRecoverable()
    {
        var state = LauncherBootState.Create(false, new() { Games = [] }, new(),
            _ => new(), _ => throw new UnauthorizedAccessException());

        Assert.Empty(state.Payloads);
        Assert.False(state.ShouldPromptPayloadOnboarding);
        Assert.Empty(state.SelectedIconName);
        Assert.Null(state.SelectedGameData);
    }

    [Fact]
    public async Task BannerCache_PublishesFirstEarlyDeduplicatesUrlsAndLimitsConcurrentWork()
    {
        var started = new ConcurrentQueue<string>();
        var first = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var rest = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var visible = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var download = GameMediaService.CacheBannersAsync(["a", "b", "c", "d", "e", "a", "f"], (url, _) =>
        {
            started.Enqueue(url);
            return url == "a" ? first.Task : rest.Task;
        }, () => visible.SetResult(), default);
        try
        {
            Assert.Equal(new[] { "a", "b", "c", "d" }, started.ToArray());
            first.SetResult();
            await visible.Task.WaitAsync(TimeSpan.FromSeconds(5));
            Assert.False(download.IsCompleted);
        }
        finally
        {
            first.TrySetResult();
            rest.SetResult();
            await download;
        }
        Assert.Equal(new[] { "a", "b", "c", "d", "e", "f" }, started.Order().ToArray());
    }

    [Fact]
    public void Logs_KeepOnlyRecentEntriesAndRespectMultilineTail()
    {
        for (int i = 0; i <= 1000; i++)
            LogHelper.Log($"entry-{i}");
        var entries = LogHelper.GetAll().Split(Environment.NewLine);
        Assert.Equal(1000, entries.Length);
        Assert.EndsWith("entry-1", entries[0]);
        Assert.EndsWith("entry-1000", entries[^1]);

        LogHelper.Log("header\r\nline1\nline2");
        Assert.Equal("line1" + Environment.NewLine + "line2", SettingsService.GetLogsText(2));
        Assert.Empty(SettingsService.GetLogsText(0));
    }
}
