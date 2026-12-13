using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public static class XelMigrationService
    {
        private static readonly JsonSerializerOptions JsonOptions = new()
        {
            PropertyNameCaseInsensitive = true
        };

        public static LegacyDetectionDto DetectLegacyInstallation() => DetectLegacyInstallation(TalosUiPreferences.Load());

        internal static LegacyDetectionDto DetectLegacyInstallation(
            TalosUiPreferencesData prefs, Func<string> findCandidateLoadPath = null)
        {
            var legacyConfigPath = Path.Combine(LauncherPaths.LegacyXelConfigDir, "config.json");
            var configExists = File.Exists(legacyConfigPath);

            int configuredGamesCount = 0;
            int configuredInstalledGamesCount = 0;
            if (configExists)
            {
                try
                {
                    var cfg = JsonSerializer.Deserialize<AppConfig>(
                        File.ReadAllText(legacyConfigPath, Encoding.UTF8),
                        JsonOptions);
                    if (cfg?.Games != null)
                    {
                        configuredGamesCount = cfg.Games.Count;
                        configuredInstalledGamesCount = cfg.Games.Count(g => !string.IsNullOrWhiteSpace(g.RootPath));
                    }
                }
                catch
                {
                    // Keep detection resilient even if legacy config is malformed.
                }
            }

            int backupCount = CountLegacyAccountBackups();
            var hasPlaytime = File.Exists(Path.Combine(LauncherPaths.LegacyXelConfigDir, "playtime.json"));
            var legacyCovers = Path.Combine(LauncherPaths.LegacyXelConfigDir, "GameCovers");
            var hasCovers = Directory.Exists(legacyCovers) && Directory.EnumerateFiles(legacyCovers, "*", SearchOption.AllDirectories).Any();

            var loadPath = (findCandidateLoadPath ?? FindCandidateLoadPath)();
            var channels = new List<string>();
            bool hasEndSteam = false;
            if (!string.IsNullOrWhiteSpace(loadPath) && Directory.Exists(loadPath))
            {
                foreach (var dir in Directory.GetDirectories(loadPath))
                {
                    var name = Path.GetFileName(dir);
                    if (string.IsNullOrWhiteSpace(name) || name.StartsWith(".", StringComparison.Ordinal))
                        continue;
                    if (!Directory.EnumerateFileSystemEntries(dir).Any())
                        continue;
                    channels.Add(name);
                    if (string.Equals(name, "EndSteam", StringComparison.OrdinalIgnoreCase))
                        hasEndSteam = true;
                }
            }

            bool hasAnyData = configExists || backupCount > 0 || !string.IsNullOrWhiteSpace(loadPath);
            bool shouldPrompt = hasAnyData &&
                                string.IsNullOrWhiteSpace(prefs.LegacyImportCompletedAtUtc) &&
                                !prefs.LegacyImportDismissed;

            return new LegacyDetectionDto
            {
                ConfigExists = configExists,
                ConfigPath = legacyConfigPath,
                ConfiguredGamesCount = configuredGamesCount,
                ConfiguredInstalledGamesCount = configuredInstalledGamesCount,
                AccountBackupCount = backupCount,
                HasPlaytime = hasPlaytime,
                HasCovers = hasCovers,
                DetectedLoadPath = loadPath ?? "",
                DetectedLoadChannels = channels,
                HasEndSteam = hasEndSteam,
                AlreadyImportedAtUtc = prefs.LegacyImportCompletedAtUtc ?? "",
                ShouldPromptImport = shouldPrompt
            };
        }

        public static void DismissMigrationPrompt()
        {
            TalosUiPreferences.Update(p => p.LegacyImportDismissed = true);
        }

        public static Task<ImportLegacyResultDto> ImportLegacyDataAsync(
            ImportLegacyOptions options,
            CancellationToken ct = default)
        {
            options ??= new ImportLegacyOptions();
            return Task.Run(() => ImportLegacyDataCore(options, ct), ct);
        }

        private static ImportLegacyResultDto ImportLegacyDataCore(ImportLegacyOptions options, CancellationToken ct)
        {
            var result = new ImportLegacyResultDto();
            Directory.CreateDirectory(LauncherPaths.DefaultConfigDir);

            // 1. Config & accounts metadata
            if (options.ImportConfig)
            {
                var legacyConfigPath = Path.Combine(LauncherPaths.LegacyXelConfigDir, "config.json");
                if (File.Exists(legacyConfigPath))
                {
                    try
                    {
                        var legacy = JsonSerializer.Deserialize<AppConfig>(
                            File.ReadAllText(legacyConfigPath, Encoding.UTF8),
                            JsonOptions);
                        if (legacy != null)
                        {
                            ConfigHelper.Update(target =>
                            {
                                MergeGames(legacy, target, result);
                                MergeAccounts(legacy, target, result);
                                MergeSettings(legacy, target);
                            }, allowLinkedClientStateChange: true);
                        }
                    }
                    catch (Exception ex)
                    {
                        result.Warnings.Add($"导入 config.json 失败: {ex.Message}");
                    }
                }
            }

            ct.ThrowIfCancellationRequested();

            // 2. Account backup directories
            if (options.ImportAccounts)
            {
                CopyDirectoryNonDestructive(
                    Path.Combine(LauncherPaths.LegacyXelConfigDir, "AccountBackups"),
                    ConfigHelper.AccountBackupDir,
                    result.Warnings,
                    ct);
                CopyDirectoryNonDestructive(
                    Path.Combine(LauncherPaths.LegacyXelConfigDir, "EndAccountBackups"),
                    ConfigHelper.EndAccountBackupDir,
                    result.Warnings,
                    ct);
                CopyDirectoryNonDestructive(
                    Path.Combine(LauncherPaths.LegacyXelConfigDir, "GlobalEndAccountBackups"),
                    ConfigHelper.GlobalEndAccountBackupDir,
                    result.Warnings,
                    ct);
            }

            ct.ThrowIfCancellationRequested();

            // 3. Playtime
            if (options.ImportPlaytime)
            {
                var srcPlaytime = Path.Combine(LauncherPaths.LegacyXelConfigDir, "playtime.json");
                var dstPlaytime = Path.Combine(LauncherPaths.DefaultConfigDir, "playtime.json");
                if (File.Exists(srcPlaytime))
                {
                    try
                    {
                        File.Copy(srcPlaytime, dstPlaytime, overwrite: true);
                        GamePlaytime.Reload();
                        result.ImportedPlaytime = true;
                    }
                    catch (Exception ex)
                    {
                        result.Warnings.Add($"导入 playtime.json 失败: {ex.Message}");
                    }
                }
            }

            ct.ThrowIfCancellationRequested();

            // 4. Cached covers & banners
            if (options.ImportCovers)
            {
                var srcCovers = Path.Combine(LauncherPaths.LegacyXelConfigDir, "GameCovers");
                if (Directory.Exists(srcCovers))
                {
                    CopyDirectoryNonDestructive(srcCovers, LauncherPaths.GameCoversDir, result.Warnings, ct);
                    result.ImportedCovers = true;
                }
            }

            ct.ThrowIfCancellationRequested();

            // 5. Server payloads (load/)
            if (options.ImportPayloads)
            {
                var loadSource = !string.IsNullOrWhiteSpace(options.CustomLoadPath)
                    ? options.CustomLoadPath
                    : FindCandidateLoadPath();

                if (!string.IsNullOrWhiteSpace(loadSource) && Directory.Exists(loadSource))
                {
                    try
                    {
                        result.ImportedPayloadChannels = ServerPayloadService.ImportFromDirectory(loadSource, result.Warnings, ct);
                    }
                    catch (InvalidOperationException ex)
                    {
                        result.Warnings.Add($"已跳过切服资源导入。{ex.Message}");
                    }
                }
            }

            TalosUiPreferences.Update(p =>
            {
                p.LegacyImportCompletedAtUtc = DateTimeOffset.UtcNow.ToString("O");
                p.LegacyImportDismissed = true;
            });

            LogHelper.Log(
                $"Legacy migration finished: games={result.ImportedGames}, accounts={result.ImportedAccounts}, payloads={result.ImportedPayloadChannels}");
            return result;
        }

        public static int ImportPayloadDirectory(string sourceLoadDir, List<string> warnings, CancellationToken ct = default) =>
            ImportPayloadDirectoryAsync(sourceLoadDir, LauncherPaths.PayloadRootDir, warnings, ct).GetAwaiter().GetResult();

        internal static async Task<int> ImportPayloadDirectoryAsync(
            string sourceLoadDir, string destination, List<string> warnings, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(sourceLoadDir) || !Directory.Exists(sourceLoadDir))
                return 0;

            var source = Path.TrimEndingDirectorySeparator(Path.GetFullPath(sourceLoadDir));
            var target = Path.TrimEndingDirectorySeparator(Path.GetFullPath(destination));
            if (string.Equals(source, target, StringComparison.OrdinalIgnoreCase) ||
                source.StartsWith(target + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
                target.StartsWith(source + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            {
                warnings?.Add("导入目录不能与当前 load 目录重叠。");
                return 0;
            }

            int channelCount = 0;
            foreach (var profile in GameChannelCatalog.ServerPayloadProfiles)
            {
                ct.ThrowIfCancellationRequested();
                var name = profile.PayloadDirectoryName;
                var channel = Path.Combine(source, name);
                if (!Directory.Exists(channel)) continue;

                var stage = Path.Combine(target, $".import-{name}-{Guid.NewGuid():N}");
                var stageCreated = false;
                try
                {
                    RejectLinkedDirectories(channel);
                    RejectLinkedDirectories(target);
                    ServerPayloadState state = null;
                    var sourceState = Path.Combine(source, ".state", name + ".json");
                    if (ServerPayloadUpdater.IsUpdateSupported(profile.IconName) && File.Exists(sourceState))
                    {
                        RejectLinkedDirectories(Path.GetDirectoryName(sourceState));
                        state = ServerPayloadUpdater.ReadPayloadState(sourceState);
                    }

                    // Stage an independent snapshot. Never merge missing files from the old payload.
                    Directory.CreateDirectory(stage);
                    stageCreated = true;
                    var fileCount = 0;
                    long bytes = 0;
                    foreach (var (relative, file) in PayloadIntegrityService.ManagedFiles(profile, channel, ct))
                    {
                        if (++fileCount > profile.MaxFileCount || file.Length > profile.MaxSingleFileBytes ||
                            (bytes += file.Length) > profile.MaxTotalBytes)
                            throw new InvalidDataException("资源数量或大小超出该渠道的限制。");
                        var stagedFile = Path.Combine(stage, relative);
                        Directory.CreateDirectory(Path.GetDirectoryName(stagedFile)!);
                        using var input = file.OpenRead();
                        using var output = new FileStream(stagedFile, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                        await input.CopyToAsync(output, ct).ConfigureAwait(false);
                    }

                    var check = await PayloadIntegrityService.InspectAsync(profile, stage, state, ct: ct)
                        .ConfigureAwait(false);
                    if (check.Status is not ("verified" or "partial"))
                        throw new InvalidDataException(check.Message);
                    await ServerPayloadUpdater.ApplyImportedPayloadAsync(profile, stage, state, target, ct)
                        .ConfigureAwait(false);
                    stageCreated = false;
                    channelCount++;
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException or JsonException)
                {
                    warnings?.Add($"已跳过 {name}。{ex.Message}");
                }
                finally
                {
                    try
                    {
                        if (stageCreated && Directory.Exists(stage)) Directory.Delete(stage, recursive: true);
                    }
                    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                    {
                        warnings?.Add($"无法清理 {name} 的导入临时目录。{ex.Message}");
                    }
                }
            }

            return channelCount;
        }

        private static void RejectLinkedDirectories(string path)
        {
            for (var current = new DirectoryInfo(path); current != null; current = current.Parent)
                if (current.Exists && current.Attributes.HasFlag(FileAttributes.ReparsePoint))
                    throw new InvalidDataException("导入路径不能经过目录链接。");
        }

        private static void MergeGames(AppConfig legacy, AppConfig target, ImportLegacyResultDto result)
        {
            if (legacy.Games == null) return;
            target.Games ??= new List<GameEntry>();

            foreach (var g in legacy.Games)
            {
                if (string.IsNullOrWhiteSpace(g?.IconName)) continue;
                var existing = target.Games.Find(x => string.Equals(x.IconName, g.IconName, StringComparison.OrdinalIgnoreCase));
                if (existing == null)
                {
                    target.Games.Add(g);
                    result.ImportedGames++;
                }
                else
                {
                    if (string.IsNullOrWhiteSpace(existing.RootPath) && !string.IsNullOrWhiteSpace(g.RootPath))
                        existing.RootPath = g.RootPath;
                    if (!string.IsNullOrWhiteSpace(g.LocalVersion))
                        existing.LocalVersion = g.LocalVersion;
                    existing.AccountSwitchEnabled = g.AccountSwitchEnabled;
                    existing.CustomLaunchArgsEnabled = g.CustomLaunchArgsEnabled;
                    if (!string.IsNullOrWhiteSpace(g.CustomLaunchArgs))
                        existing.CustomLaunchArgs = g.CustomLaunchArgs;
                    existing.IndependentChannelClient = g.IndependentChannelClient;
                    existing.LinkedClientGroupId = g.LinkedClientGroupId ?? "";
                    existing.SyncLaunchEnabled = g.SyncLaunchEnabled;
                    if (g.SyncApps?.Count > 0 && existing.SyncApps.Count == 0)
                        existing.SyncApps = g.SyncApps;
                    if (!string.IsNullOrWhiteSpace(g.SessionToken) && string.IsNullOrWhiteSpace(existing.SessionToken))
                        existing.SessionToken = g.SessionToken;
                    result.ImportedGames++;
                }
            }

            if (legacy.SharedRoots?.Count > 0)
                target.SharedRoots = legacy.SharedRoots;
            if (legacy.GameStatusCache?.Count > 0)
            {
                foreach (var kv in legacy.GameStatusCache)
                    target.GameStatusCache[kv.Key] = kv.Value;
            }
            if (legacy.CustomToolLinks?.Count > 0)
            {
                foreach (var kv in legacy.CustomToolLinks)
                    target.CustomToolLinks[kv.Key] = kv.Value;
            }
        }

        private static void MergeAccounts(AppConfig legacy, AppConfig target, ImportLegacyResultDto result)
        {
            int count = 0;
            if (legacy.Accounts != null)
            {
                foreach (var kv in legacy.Accounts)
                {
                    target.Accounts[kv.Key] = kv.Value;
                    count++;
                }
                foreach (var id in legacy.AccountOrder ?? Enumerable.Empty<string>())
                    if (!target.AccountOrder.Contains(id)) target.AccountOrder.Add(id);
                if (string.IsNullOrWhiteSpace(target.DefaultAccount))
                    target.DefaultAccount = legacy.DefaultAccount ?? "";
                foreach (var id in legacy.DisabledAccounts ?? Enumerable.Empty<string>())
                    target.DisabledAccounts.Add(id);
            }

            if (legacy.EndfieldAccounts != null)
            {
                foreach (var kv in legacy.EndfieldAccounts)
                {
                    target.EndfieldAccounts[kv.Key] = kv.Value;
                    count++;
                }
                foreach (var id in legacy.EndfieldAccountOrder ?? Enumerable.Empty<string>())
                    if (!target.EndfieldAccountOrder.Contains(id)) target.EndfieldAccountOrder.Add(id);
                if (string.IsNullOrWhiteSpace(target.EndfieldDefaultAccount))
                    target.EndfieldDefaultAccount = legacy.EndfieldDefaultAccount ?? "";
                foreach (var id in legacy.EndfieldDisabledAccounts ?? Enumerable.Empty<string>())
                    target.EndfieldDisabledAccounts.Add(id);
            }

            if (legacy.GlobalEndfieldAccounts != null)
            {
                foreach (var kv in legacy.GlobalEndfieldAccounts)
                {
                    target.GlobalEndfieldAccounts[kv.Key] = kv.Value;
                    count++;
                }
                foreach (var id in legacy.GlobalEndfieldAccountOrder ?? Enumerable.Empty<string>())
                    if (!target.GlobalEndfieldAccountOrder.Contains(id)) target.GlobalEndfieldAccountOrder.Add(id);
                if (string.IsNullOrWhiteSpace(target.GlobalEndfieldDefaultAccount))
                    target.GlobalEndfieldDefaultAccount = legacy.GlobalEndfieldDefaultAccount ?? "";
                foreach (var id in legacy.GlobalEndfieldDisabledAccounts ?? Enumerable.Empty<string>())
                    target.GlobalEndfieldDisabledAccounts.Add(id);
            }

            if (legacy.AccountSdkDirectories != null)
            {
                foreach (var kv in legacy.AccountSdkDirectories)
                    target.AccountSdkDirectories[kv.Key] = kv.Value;
            }

            result.ImportedAccounts = count;
        }

        private static void MergeSettings(AppConfig legacy, AppConfig target)
        {
            target.CheckGameUpdates = legacy.CheckGameUpdates;
            target.UseHardLink = legacy.UseHardLink;
            target.ArchiveLauncherImages = legacy.ArchiveLauncherImages;
            target.HideToolSidebar = legacy.HideToolSidebar;
            target.CloseAfterLaunch = legacy.CloseAfterLaunch;
            target.HideToTrayOnLaunch = legacy.HideToTrayOnLaunch;
            target.ShowTrayIcon = legacy.ShowTrayIcon;
            target.MinimizeToTray = legacy.MinimizeToTray;
            if (!string.IsNullOrWhiteSpace(legacy.Language))
                target.Language = legacy.Language;
            if (legacy.ServerPayloadAutoUpdateProfiles?.Count > 0)
                target.ServerPayloadAutoUpdateProfiles = legacy.ServerPayloadAutoUpdateProfiles;
            if (!string.IsNullOrWhiteSpace(legacy.SkylandTokensEncrypted) && string.IsNullOrWhiteSpace(target.SkylandTokensEncrypted))
                target.SkylandTokensEncrypted = legacy.SkylandTokensEncrypted;
            if (!string.IsNullOrWhiteSpace(legacy.SkportTokensEncrypted) && string.IsNullOrWhiteSpace(target.SkportTokensEncrypted))
                target.SkportTokensEncrypted = legacy.SkportTokensEncrypted;
        }

        private static int CountLegacyAccountBackups()
        {
            int count = 0;
            foreach (var sub in new[] { "AccountBackups", "EndAccountBackups", "GlobalEndAccountBackups" })
            {
                var dir = Path.Combine(LauncherPaths.LegacyXelConfigDir, sub);
                if (Directory.Exists(dir))
                    count += Directory.GetDirectories(dir).Length;
            }
            return count;
        }

        private static string FindCandidateLoadPath()
        {
            var candidates = new List<string>();

            // Registry uninstall entries (Inno Setup)
            foreach (var root in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
            {
                foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
                {
                    try
                    {
                        using var baseKey = RegistryKey.OpenBaseKey(root, view);
                        using var uninstall = baseKey.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall");
                        if (uninstall == null) continue;
                        foreach (var subName in uninstall.GetSubKeyNames())
                        {
                            using var sub = uninstall.OpenSubKey(subName);
                            var name = sub?.GetValue("DisplayName") as string ?? "";
                            if (!name.Contains("Xel", StringComparison.OrdinalIgnoreCase)) continue;
                            var loc = sub?.GetValue("InstallLocation") as string;
                            if (!string.IsNullOrWhiteSpace(loc))
                                candidates.Add(Path.Combine(loc.Trim('"'), "load"));
                        }
                    }
                    catch
                    {
                        // Ignore inaccessible registry hives.
                    }
                }
            }

            // Common install paths
            candidates.Add(@"D:\Software\GameTools\XelLauncher\load");
            candidates.Add(@"D:\XelLauncher\load");
            candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "XelLauncher", "load"));
            candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "XelLauncher", "load"));
            candidates.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "XelLauncher", "load"));

            foreach (var candidate in candidates.Distinct(StringComparer.OrdinalIgnoreCase))
            {
                if (Directory.Exists(candidate) && Directory.EnumerateDirectories(candidate).Any())
                    return candidate;
            }

            return null;
        }

        private static void CopyDirectoryNonDestructive(
            string sourceDir,
            string targetDir,
            List<string> warnings,
            CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(sourceDir) || !Directory.Exists(sourceDir))
                return;

            Directory.CreateDirectory(targetDir);
            foreach (var file in Directory.GetFiles(sourceDir))
            {
                ct.ThrowIfCancellationRequested();
                var destFile = Path.Combine(targetDir, Path.GetFileName(file));
                try
                {
                    File.Copy(file, destFile, overwrite: true);
                }
                catch (Exception ex)
                {
                    warnings?.Add($"复制 {file} 失败: {ex.Message}");
                }
            }

            foreach (var dir in Directory.GetDirectories(sourceDir))
            {
                ct.ThrowIfCancellationRequested();
                var name = Path.GetFileName(dir);
                CopyDirectoryNonDestructive(dir, Path.Combine(targetDir, name), warnings, ct);
            }
        }
    }
}
