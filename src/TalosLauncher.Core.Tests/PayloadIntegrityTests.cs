using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;
using Xunit;

namespace TalosLauncher.Core.Tests;

public sealed class PayloadIntegrityTests : IDisposable
{
    private readonly DirectoryInfo _temp = Directory.CreateTempSubdirectory("Talos-integrity-");
    private readonly ServerPayloadProfile _profile = ServerPayloadUpdater.GetProfile("BiliEndfield");

    private ServerPayloadState CreateSnapshot(ServerPayloadProfile profile, string directory = null)
    {
        var state = new ServerPayloadState { IconName = profile.IconName, Version = "1.2.3", Files = [] };
        foreach (var relative in profile.RequiredFiles)
        {
            var file = Path.Combine(directory ?? _temp.FullName, relative);
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            byte[] data = [1, 2, 3, 4];
            File.WriteAllBytes(file, data);
            state.Files.Add(new(relative, data.Length, Convert.ToHexString(MD5.HashData(data))));
            state.TotalBytes += data.Length;
            state.FileCount++;
        }
        return state;
    }

    [Fact]
    public async Task CheckRejectsEqualLengthCorruptionAndRoutesToPayloadRepair()
    {
        var state = CreateSnapshot(_profile);
        var valid = await PayloadIntegrityService.InspectAsync(_profile, _temp.FullName, state, "1.2.3");
        Assert.Equal("verified", valid.Status);
        Assert.Equal(state.FileCount, valid.CheckedFiles);
        File.WriteAllBytes(Path.Combine(_temp.FullName, _profile.RequiredFiles[0]), [4, 3, 2, 1]);
        var bad = await PayloadIntegrityService.InspectAsync(_profile, _temp.FullName, state);
        Assert.Equal("corrupt", bad.Status);
        var shared = new SharedRootResolution
        {
            Mode = SharedRootMode.Shared,
            Target = GameChannelCatalog.Get(_profile.IconName),
            Base = GameChannelCatalog.Get("Endfield")
        };
        var exception = Assert.Throws<MissingServerPayloadException>(() =>
            GameLifecycleService.EnsurePayloadReadyForSwitch(shared, _profile.IconName, false, true, true,
                _profile.PayloadDirectoryName, "B服", bad));
        Assert.Contains(_profile.RequiredFiles[0], exception.Message);
        GameLifecycleService.EnsurePayloadReadyForSwitch(shared, _profile.IconName, true, true, true,
            _profile.PayloadDirectoryName, "B服", bad);
    }

    [Fact]
    public async Task LegacySummariesAndVersionDifferencesNeverClaimVerifiedOrBlock()
    {
        var state = CreateSnapshot(_profile);
        var different = await PayloadIntegrityService.InspectAsync(_profile, _temp.FullName, state, "1.2.4");
        Assert.Equal("warning", different.Status);
        Assert.False(different.BlocksSwitch);
        state.Files = null;
        Assert.Equal("partial", (await PayloadIntegrityService.InspectAsync(_profile, _temp.FullName, state)).Status);
        state.TotalBytes++;
        var mismatch = await PayloadIntegrityService.InspectAsync(_profile, _temp.FullName, state);
        Assert.Equal("warning", mismatch.Status);
        Assert.False(mismatch.BlocksSwitch);
        var unreadable = await PayloadIntegrityService.InspectAsync(_profile, _temp.FullName, null, unreadableState: true);
        Assert.Equal("warning", unreadable.Status);
        Assert.False(unreadable.BlocksSwitch);
    }

    [Theory]
    [InlineData("SteamEndfield")]
    [InlineData("BiliArknights")]
    public async Task LocalImportsRequireOnlyKnownMandatoryFiles(string iconName)
    {
        var profile = ServerPayloadUpdater.GetProfile(iconName);
        CreateSnapshot(profile);
        var partial = await PayloadIntegrityService.InspectAsync(profile, _temp.FullName, null);
        Assert.Equal("partial", partial.Status);
        Assert.False(partial.BlocksSwitch);
        var path = Path.Combine(_temp.FullName, profile.RequiredFiles.Last());
        File.WriteAllBytes(path, []);
        Assert.Equal("corrupt", (await PayloadIntegrityService.InspectAsync(profile, _temp.FullName, null)).Status);
        File.Delete(path);
        var missing = await PayloadIntegrityService.InspectAsync(profile, _temp.FullName, null);
        Assert.Equal("missing", missing.Status);
        Assert.True(missing.BlocksSwitch);
    }

    [Fact]
    public async Task SameVersionUpgradeBackfillsVerifiedFilesAndDamagedFilesRequireRepair()
    {
        var state = CreateSnapshot(_profile);
        var authoritative = state.Files.ToList();
        state.Files = null;
        var path = Path.Combine(_temp.FullName, "snapshot.json");
        Task<bool> Check() => ServerPayloadUpdater.VerifyAndRefreshStateAsync(
            _profile, _temp.FullName, authoritative, state, path, null, CancellationToken.None);

        Assert.True(await Check());
        Assert.Equal(authoritative, ServerPayloadUpdater.ReadPayloadState(path).Files);
        state.Files = [new("wrong-file", 1, "")];
        Assert.True(await Check());
        Assert.Equal(authoritative, state.Files);
        File.WriteAllBytes(Path.Combine(_temp.FullName, _profile.RequiredFiles.Last()), [4, 3, 2, 1]);
        state.Files = null;
        Assert.False(await Check());
        Assert.Null(state.Files);
    }

    [Fact]
    public async Task LocalImportReplacesStaleStateAndRetainsPreviousFilesInBackup()
    {
        var source = Path.Combine(_temp.FullName, "source");
        var target = Path.Combine(_temp.FullName, "target");
        var name = _profile.PayloadDirectoryName;
        var sourceChannel = Path.Combine(source, name);
        var destination = Directory.CreateDirectory(Path.Combine(target, name));
        CreateSnapshot(_profile, sourceChannel);
        File.WriteAllText(Path.Combine(sourceChannel, "unrelated.txt"), "ignore");
        Directory.CreateDirectory(Path.Combine(source, "Unknown"));
        File.WriteAllText(Path.Combine(destination.FullName, "personal.txt"), "keep");
        var stateDir = Directory.CreateDirectory(Path.Combine(target, ".state"));
        var staleState = Path.Combine(stateDir.FullName, name + ".json");
        File.WriteAllText(staleState, "old");
        var other = Path.Combine(stateDir.FullName, "other.json");
        File.WriteAllText(other, "preserve");
        var warnings = new List<string>();

        Assert.Equal(1, await XelMigrationService.ImportPayloadDirectoryAsync(source, target, warnings));
        Assert.Empty(warnings);
        Assert.False(File.Exists(staleState));
        Assert.Equal("preserve", File.ReadAllText(other));
        Assert.False(Directory.Exists(Path.Combine(target, "Unknown")));
        Assert.False(File.Exists(Path.Combine(destination.FullName, "unrelated.txt")));
        Assert.True(File.Exists(Path.Combine(sourceChannel, "unrelated.txt")));
        var backup = Assert.Single(Directory.GetDirectories(target, $".{name}-before-import-*"));
        Assert.Equal("keep", File.ReadAllText(Path.Combine(backup, "personal.txt")));
        Assert.Equal("partial", (await PayloadIntegrityService.InspectAsync(_profile, destination.FullName, null)).Status);
    }

    [Fact]
    public async Task MultiChannelImportSkipsCorruptedFilesAndKeepsValidState()
    {
        var source = Path.Combine(_temp.FullName, "source");
        var target = Path.Combine(_temp.FullName, "target");
        var other = ServerPayloadUpdater.GetProfile("Arknights");
        var stateDir = Directory.CreateDirectory(Path.Combine(source, ".state"));
        foreach (var channel in new[] { _profile, other })
        {
            var state = CreateSnapshot(channel, Path.Combine(source, channel.PayloadDirectoryName));
            File.WriteAllText(Path.Combine(stateDir.FullName, channel.PayloadDirectoryName + ".json"),
                JsonSerializer.Serialize(state));
        }
        var name = _profile.PayloadDirectoryName;
        File.WriteAllBytes(Path.Combine(source, name, _profile.RequiredFiles[0]), [4, 3, 2, 1]);
        var destination = Directory.CreateDirectory(Path.Combine(target, name));
        var previous = Path.Combine(destination.FullName, "personal.txt");
        File.WriteAllText(previous, "keep");
        var warnings = new List<string>();
        Assert.Equal(1, await XelMigrationService.ImportPayloadDirectoryAsync(source, target, warnings));
        Assert.Contains(name, Assert.Single(warnings));
        Assert.Equal("keep", File.ReadAllText(previous));
        Assert.Empty(Directory.GetDirectories(target, ".import-*"));
        var saved = ServerPayloadUpdater.ReadPayloadState(Path.Combine(target, ".state", other.PayloadDirectoryName + ".json"));
        Assert.Equal("verified", (await PayloadIntegrityService.InspectAsync(
            other, Path.Combine(target, other.PayloadDirectoryName), saved)).Status);
    }

    [Fact]
    public async Task ImportRollsBackIfTheOldStateCannotBeCleared()
    {
        var source = Path.Combine(_temp.FullName, "source");
        var target = Path.Combine(_temp.FullName, "target");
        var name = _profile.PayloadDirectoryName;
        CreateSnapshot(_profile, Path.Combine(source, name));
        var old = Directory.CreateDirectory(Path.Combine(target, name));
        var original = Path.Combine(old.FullName, "original.txt");
        File.WriteAllText(original, "keep");
        Directory.CreateDirectory(Path.Combine(target, ".state", name + ".json"));
        var warnings = new List<string>();
        Assert.Equal(0, await XelMigrationService.ImportPayloadDirectoryAsync(source, target, warnings));
        Assert.Single(warnings);
        Assert.Equal("keep", File.ReadAllText(original));
        Assert.Empty(Directory.GetDirectories(target, ".import-*"));
        Assert.Empty(Directory.GetDirectories(target, $".{name}-before-import-*"));
    }

    [Fact]
    public async Task CompletedUpdateReportsAutomaticCheckingBeforeDownload()
    {
        var events = new System.Collections.Generic.List<Models.PayloadProgressEvent>();
        await ServerPayloadService.UpdateTargetsAsync([_profile], (_, progress, _) =>
        {
            progress.Report(new() { Stage = ServerPayloadUpdateStage.Checking });
            progress.Report(new() { Stage = ServerPayloadUpdateStage.Downloading });
            return Task.FromResult(new ServerPayloadUpdateResult());
        }, events.Add, CancellationToken.None, automatic: true);
        Assert.Equal(new[] { "Checking", "Downloading", "Completed" }, events.Select(e => e.Stage));
        Assert.All(events, ev => Assert.True(ev.Automatic));
        Assert.True(events.Last().Done);
    }

    public void Dispose() => _temp.Delete(recursive: true);
}
