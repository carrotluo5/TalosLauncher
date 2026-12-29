using System;
using System.IO;
using System.Threading.Tasks;
using LauncherKit.Core.WebView;
using TalosLauncher.Core.Services;
using Xunit;

namespace TalosLauncher.Core.Tests;

[Collection("Startup and logs")]
public sealed class WebViewResourcePolicyTests
{
    [Fact]
    public void LowResourceMode_DefaultsOffAndPersistsAcrossUnrelatedUpdates()
    {
        var path = LauncherPaths.TalosUiPrefsFile;
        var previous = File.Exists(path) ? File.ReadAllBytes(path) : null;
        try
        {
            Directory.CreateDirectory(LauncherPaths.DefaultConfigDir);
            File.WriteAllText(path, """{"EnableVideoBackground":false}""");
            Assert.False(SettingsService.GetSettings(false).LowResourceMode);
            Assert.True(SettingsService.UpdateSettings(new() { LowResourceMode = true }, false).LowResourceMode);
            Assert.False(TalosUiPreferences.Load().EnableVideoBackground);
            SettingsService.UpdateSettings(new() { EnableVideoBackground = true }, false);
            Assert.True(SettingsService.GetSettings(false).LowResourceMode);
            SettingsService.UpdateSettings(new() { LowResourceMode = false }, false);
            Assert.False(TalosUiPreferences.Load().LowResourceMode);
        }
        finally
        {
            if (previous == null) File.Delete(path);
            else File.WriteAllBytes(path, previous);
        }
    }

    [Theory]
    [InlineData(true, false, false, false, true)]
    [InlineData(true, true, true, false, true)]
    [InlineData(false, false, true, true, false)]
    [InlineData(false, true, false, true, false)]
    [InlineData(false, true, true, false, false)]
    [InlineData(false, true, true, true, true)]
    public async Task SuspendWhenHiddenOrOptedInAndMinimizedDuringGameplay(
        bool tray, bool minimized, bool enabled, bool running, bool expected)
    {
        using var policy = new WebViewResourcePolicy();
        var attempts = 0;
        await policy.ApplyAsync(tray, minimized, enabled, running,
            () => { attempts++; return Task.FromResult(true); },
            () => throw new InvalidOperationException("Unexpected resume"));
        Assert.Equal(expected, policy.ShouldSuspend);
        Assert.Equal(expected ? 1 : 0, attempts);
    }

    [Theory]
    [InlineData(false, true, false, 1)]
    [InlineData(false, false, true, 1)]
    [InlineData(true, true, false, 0)]
    public async Task GameExitOrDisablingModeResumesUnlessHiddenToTray(
        bool tray, bool enabled, bool running, int expectedResumes)
    {
        using var policy = new WebViewResourcePolicy();
        var resumes = 0;
        Task Apply(bool mode, bool playing) =>
            policy.ApplyAsync(tray, true, mode, playing, () => Task.FromResult(true), () => resumes++);
        await Apply(true, true);
        await Apply(enabled, running);
        await Apply(enabled, running);
        Assert.Equal(expectedResumes, resumes);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task PendingSuspendIsSharedAndLateCompletionResumesOnlyAfterRestore(bool closing)
    {
        using var policy = new WebViewResourcePolicy();
        var pending = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var attempts = 0;
        var suspended = false;
        async Task<bool> Suspend()
        {
            attempts++;
            suspended = await pending.Task;
            return suspended;
        }
        Task Apply(bool minimized) =>
            policy.ApplyAsync(false, minimized, true, true, Suspend, () => suspended = false);

        var start = Apply(true);
        await Apply(true).WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal(1, attempts);
        if (closing) policy.Dispose();
        await Apply(false);
        pending.SetResult(true);
        await start;
        Assert.False(policy.ShouldSuspend);
        Assert.Equal(closing, suspended);
    }

    [Fact]
    public async Task FailedSuspendCanRetryOnNextNotification()
    {
        using var policy = new WebViewResourcePolicy();
        var attempts = 0;
        Task Apply() => policy.ApplyAsync(true, false, false, false,
            () => Task.FromResult(++attempts > 1), () => { });
        await Apply();
        await Apply();
        Assert.Equal(2, attempts);
    }
}
