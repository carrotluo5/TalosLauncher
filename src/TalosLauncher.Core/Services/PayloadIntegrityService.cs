using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services;

public sealed record PayloadIntegrityDto(
    string IconName, string Status, string Message, string Version, int CheckedFiles)
{
    internal bool BlocksSwitch => Status is "missing" or "corrupt";
}

public static class PayloadIntegrityService
{
    public static Task<PayloadIntegrityDto> CheckAsync(string iconName, CancellationToken ct = default) =>
        CheckForLaunchAsync(iconName, null, ct);

    internal static Task<PayloadIntegrityDto> CheckForLaunchAsync(
        string iconName, string installPath, CancellationToken ct)
    {
        var profile = ServerPayloadUpdater.GetProfile(iconName)
            ?? throw new ArgumentException("此渠道没有切服资源。", nameof(iconName));
        return ServerPayloadUpdater.UsePayloadDirectoryAsync(profile.IconName, directory => Task.Run(() =>
        {
            installPath ??= ConfigHelper.Load().Games
                .Find(g => string.Equals(g?.IconName, profile.IconName, StringComparison.OrdinalIgnoreCase))?.RootPath;
            var installed = string.IsNullOrWhiteSpace(installPath)
                ? "" : SharedRootManager.ReadInstalledVersion(installPath);
            var state = ServerPayloadUpdater.GetState(profile.IconName);
            var unreadableState = state == null && File.Exists(ServerPayloadUpdater.GetStatePath(profile));
            return InspectAsync(profile, directory, state, installed, unreadableState, ct);
        }, ct), ct);
    }

    internal static IEnumerable<(string Relative, FileInfo File)> ManagedFiles(
        ServerPayloadProfile profile, string directory, CancellationToken ct)
    {
        var options = new EnumerationOptions
        {
            RecurseSubdirectories = true,
            IgnoreInaccessible = false,
            AttributesToSkip = FileAttributes.ReparsePoint
        };
        foreach (var file in new DirectoryInfo(directory).EnumerateFiles("*", options))
        {
            ct.ThrowIfCancellationRequested();
            var relative = Path.GetRelativePath(directory, file.FullName).Replace('\\', '/');
            if (IsManagedPath(profile, relative))
                yield return (relative, file);
        }
    }

    private static bool IsManagedPath(ServerPayloadProfile profile, string relative) =>
        !ServerPayloadUpdater.IsDeploymentExcluded(relative) &&
        !relative.Contains(':') && !relative.Split('/').Any(segment => segment is "" or "." or "..") &&
        (profile.RootFiles.Contains(relative, StringComparer.OrdinalIgnoreCase) ||
         profile.DirectoryPrefixes.Any(prefix => relative.StartsWith(prefix + "/", StringComparison.OrdinalIgnoreCase)));

    internal static async Task<PayloadIntegrityDto> InspectAsync(
        ServerPayloadProfile profile, string directory, ServerPayloadState state,
        string installedVersion = "", bool unreadableState = false, CancellationToken ct = default)
    {
        var checkedFiles = 0;
        var version = state?.Version ?? "";
        PayloadIntegrityDto Result(string status, string message) =>
            new(profile.IconName, status, message, version, checkedFiles);

        ct.ThrowIfCancellationRequested();
        try
        {
            // Only open real files found under this payload, never a path supplied by a saved manifest.
            var files = ManagedFiles(profile, directory, ct)
                .ToDictionary(x => x.Relative, x => x.File, StringComparer.OrdinalIgnoreCase);

            foreach (var path in profile.RequiredFiles)
            {
                if (!files.TryGetValue(path, out var file))
                    return Result("missing", $"缺少必需文件 {path}。");
                if (file.Length == 0)
                    return Result("corrupt", $"必需文件 {path} 为空。");
                checkedFiles++;
            }

            if (!ServerPayloadUpdater.IsUpdateSupported(profile.IconName))
                return Result("partial", $"已确认 {checkedFiles} 个本地必需文件存在且非空，无法核对内容和版本。");
            if (unreadableState)
                return Result("warning", "必需文件存在，但本地版本记录无法读取。建议检查更新。");
            if (state == null)
                return Result("partial", $"已确认 {checkedFiles} 个必需文件存在且非空，尚无本地校验清单。");
            if (!string.Equals(state.IconName, profile.IconName, StringComparison.OrdinalIgnoreCase))
                return Result("warning", "本地资源记录的渠道不匹配，无法确认文件版本。");

            var hasDigests = state.Files != null;
            if (hasDigests)
            {
                var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                if (state.Files.Count != state.FileCount || state.Files.Count > profile.MaxFileCount ||
                    state.TotalBytes > profile.MaxTotalBytes ||
                    state.Files.Any(f => f == null || f.Size < 0 || f.Size > profile.MaxSingleFileBytes ||
                        string.IsNullOrWhiteSpace(f.RelativePath) || !IsManagedPath(profile, f.RelativePath.Replace('\\', '/')) ||
                        !names.Add(f.RelativePath.Replace('\\', '/')) ||
                        f.Md5?.Length != 32 || !f.Md5.All(Uri.IsHexDigit)) ||
                    state.Files.Sum(f => f.Size) != state.TotalBytes ||
                    !profile.RequiredFiles.All(names.Contains))
                    return Result("warning", "本地校验清单不完整，无法确认文件内容。建议检查更新。");

                checkedFiles = 0;
                foreach (var item in state.Files)
                {
                    ct.ThrowIfCancellationRequested();
                    if (!files.TryGetValue(item.RelativePath.Replace('\\', '/'), out var file))
                        return Result("missing", $"缺少清单文件 {item.RelativePath}。");
                    if (file.Length != item.Size ||
                        !await ServerPayloadUpdater.HasExpectedMd5Async(file.FullName, item.Md5, ct).ConfigureAwait(false))
                        return Result("corrupt", $"文件 {item.RelativePath} 的大小或内容与清单不符。");
                    checkedFiles++;
                }
            }

            if (hasDigests && files.Count > state.FileCount)
                return Result("warning", $"清单中的 {checkedFiles} 个文件校验通过，另有 {files.Count - checkedFiles} 个未列入清单的文件。");
            if (files.Count != state.FileCount || files.Values.Sum(f => f.Length) != state.TotalBytes)
                return Result("warning", "本地文件数或总大小与上次更新记录不同。建议检查更新。");
            if (!Version.TryParse(version, out _))
                return Result("warning", "本地资源版本记录为空或格式异常。建议检查更新。");
            if (!string.IsNullOrWhiteSpace(installedVersion) &&
                !string.Equals(version, installedVersion, StringComparison.OrdinalIgnoreCase))
                return Result("warning", $"切服资源版本 {version} 与本机游戏版本 {installedVersion} 不同。建议检查更新。");
            return hasDigests
                ? Result("verified", $"已按本地清单校验 {checkedFiles} 个文件，大小和内容一致。")
                : Result("partial", "必需文件、文件数和总大小符合记录。尚无逐文件校验值，检查更新后可补齐。");
        }
        catch (DirectoryNotFoundException)
        {
            return Result("missing", $"找不到切服资源目录 load\\{profile.PayloadDirectoryName}。");
        }
        catch (FileNotFoundException)
        {
            return Result("missing", "校验期间资源文件已移除，请重新检查。");
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException)
        {
            return Result("warning", $"无法完成本地校验。{ex.Message}");
        }
    }
}
