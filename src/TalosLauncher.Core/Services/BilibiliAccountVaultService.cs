using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using LauncherKit.Core.Bilibili;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services
{
    public enum BiliVaultAction
    {
        None,
        BackedUp,
        Restored
    }

    public sealed record BiliVaultResult(BiliVaultAction Action, string CacheDirName, int AccountRowCount);

    public sealed class BiliCacheSession
    {
        internal BiliCacheSession(IReadOnlyDictionary<string, string> baselineFingerprints) =>
            BaselineFingerprints = baselineFingerprints;

        internal IReadOnlyDictionary<string, string> BaselineFingerprints { get; }
    }

    public static class BilibiliAccountVaultService
    {
        private const string VaultFileName = "vault.json";
        private const string DataDirName = "data";
        private const string AccountDbName = "account.db";
        private static readonly object SyncLock = new();
        private static readonly JsonSerializerOptions JsonOptions = new()
        {
            WriteIndented = true,
            PropertyNameCaseInsensitive = true
        };

        private static readonly IReadOnlyDictionary<string, string> DefaultCacheDirs =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["BiliEndfield"] = "gamecache_7668"
            };

        private static readonly HashSet<string> AllowedFileNames = new(StringComparer.OrdinalIgnoreCase)
        {
            "account.db", "account.db-wal", "account.db-shm",
            "Config.ini", "UserInfo.ini", "BiliGameSDK.ini"
        };

        internal sealed class BiliVaultMetadata
        {
            public int SchemaVersion { get; set; } = 1;
            public string IconName { get; set; } = "";
            public string CacheDirName { get; set; } = "";
            public string AccountDbSha256 { get; set; } = "";
            public long AccountDbBytes { get; set; }
            public int AccountRowCount { get; set; }
            public DateTimeOffset SavedAtUtc { get; set; }
            public Dictionary<string, string> Files { get; set; } = new(StringComparer.OrdinalIgnoreCase);
        }

        public static bool IsSupportedChannel(string iconName) =>
            string.Equals(GameChannelCatalog.Get(iconName)?.Channel, "Bilibili", StringComparison.OrdinalIgnoreCase);

        public static BiliCacheSession CaptureTempBaseline() =>
            CaptureTempBaseline(Path.GetTempPath());

        internal static BiliCacheSession CaptureTempBaseline(string tempRoot)
        {
            var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrWhiteSpace(tempRoot) || !Directory.Exists(tempRoot))
                return new BiliCacheSession(map);

            foreach (var dir in Directory.EnumerateDirectories(tempRoot, "gamecache_*"))
            {
                var name = Path.GetFileName(dir);
                if (!BilibiliCacheSafety.IsValidCacheDirName(name) || BilibiliCacheSafety.IsReparsePoint(dir))
                    continue;
                var dbPath = Path.Combine(dir, AccountDbName);
                if (!File.Exists(dbPath) || BilibiliCacheSafety.IsReparsePoint(dbPath))
                    continue;
                try
                {
                    var fi = new FileInfo(dbPath);
                    if (fi.Length is <= 0 or > BilibiliCacheSafety.MaxDbBytes)
                        continue;
                    var hash = BilibiliCacheSafety.ComputeSha256(dbPath);
                    map[name] = $"{fi.Length}:{fi.LastWriteTimeUtc.Ticks}:{hash}";
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    // Skip files temporarily locked by another process.
                }
            }
            return new BiliCacheSession(map);
        }

        public static BiliVaultResult PrepareBeforeLaunch(string iconName) =>
            PrepareBeforeLaunch(
                iconName,
                Path.GetTempPath(),
                LauncherPaths.BiliAccountVaultDir,
                TalosUiPreferences.Load().ProtectBiliAccountCache);

        internal static BiliVaultResult PrepareBeforeLaunch(
            string iconName,
            string tempRoot,
            string vaultRoot,
            bool enabled)
        {
            if (!enabled || !IsSupportedChannel(iconName))
                return new BiliVaultResult(BiliVaultAction.None, null, 0);

            var canonical = GameChannelCatalog.Get(iconName).IconName;
            lock (SyncLock)
            {
                var channelVaultDir = Path.Combine(vaultRoot, canonical);
                var cacheDirName = ResolveCacheDirName(canonical, channelVaultDir);
                if (cacheDirName == null)
                    return new BiliVaultResult(BiliVaultAction.None, null, 0);

                var liveDir = Path.Combine(tempRoot, cacheDirName);
                var liveDb = Path.Combine(liveDir, AccountDbName);
                var liveValid = TryInspectAccountDb(liveDb, out var liveRows, out var hasWalPendingData);
                if (liveValid && liveRows > 0)
                    return TryBackupCacheDir(canonical, cacheDirName, liveDir, channelVaultDir);

                if (hasWalPendingData)
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

                return TryRestoreFromVault(canonical, cacheDirName, liveDir, channelVaultDir);
            }
        }

        public static BiliVaultResult BackupAfterExit(string iconName, BiliCacheSession session) =>
            BackupAfterExit(
                iconName,
                session,
                Path.GetTempPath(),
                LauncherPaths.BiliAccountVaultDir,
                TalosUiPreferences.Load().ProtectBiliAccountCache);

        internal static BiliVaultResult BackupAfterExit(
            string iconName,
            BiliCacheSession session,
            string tempRoot,
            string vaultRoot,
            bool enabled)
        {
            if (!enabled || !IsSupportedChannel(iconName))
                return new BiliVaultResult(BiliVaultAction.None, null, 0);

            var canonical = GameChannelCatalog.Get(iconName).IconName;
            lock (SyncLock)
            {
                var channelVaultDir = Path.Combine(vaultRoot, canonical);
                var cacheDirName = ResolveCacheDirName(canonical, channelVaultDir)
                    ?? DiscoverChangedCacheDir(tempRoot, session);
                if (cacheDirName == null)
                    return new BiliVaultResult(BiliVaultAction.None, null, 0);

                var liveDir = Path.Combine(tempRoot, cacheDirName);
                return TryBackupCacheDir(canonical, cacheDirName, liveDir, channelVaultDir);
            }
        }

        public static void BackupKnownOnStartup() =>
            BackupKnownOnStartup(
                Path.GetTempPath(),
                LauncherPaths.BiliAccountVaultDir,
                TalosUiPreferences.Load().ProtectBiliAccountCache);

        internal static void BackupKnownOnStartup(string tempRoot, string vaultRoot, bool enabled)
        {
            if (!enabled) return;

            foreach (var channel in GameChannelCatalog.Channels)
            {
                if (!string.Equals(channel.Channel, "Bilibili", StringComparison.OrdinalIgnoreCase))
                    continue;
                lock (SyncLock)
                {
                    var channelVaultDir = Path.Combine(vaultRoot, channel.IconName);
                    var cacheDirName = ResolveCacheDirName(channel.IconName, channelVaultDir);
                    if (cacheDirName == null) continue;
                    var liveDir = Path.Combine(tempRoot, cacheDirName);
                    TryBackupCacheDir(channel.IconName, cacheDirName, liveDir, channelVaultDir);
                }
            }
        }

        internal static bool ShouldIncludeCacheFile(string relativePath, long fileLength)
        {
            if (!BilibiliCacheSafety.IsSafeRelativePath(relativePath, fileLength, maxSegments: 3))
                return false;

            var normalized = relativePath.Replace('\\', '/').TrimStart('/');
            var segments = normalized.Split('/');
            var fileName = segments[^1];

            if (segments.Length == 1)
                return AllowedFileNames.Contains(fileName);

            if (string.Equals(fileName, "Config.ini", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileName, "UserInfo.ini", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileName, "BiliGameSDK.ini", StringComparison.OrdinalIgnoreCase))
                return true;

            return BilibiliCacheSafety.IsAllowedAvatarFile(fileName);
        }

        internal static bool TryInspectAccountDb(string dbPath, out int rowCount, out bool hasWalPendingData) =>
            BilibiliSqliteAccountReader.TryCountRows(dbPath, out rowCount, out hasWalPendingData);

        private static BiliVaultResult TryBackupCacheDir(
            string canonical,
            string cacheDirName,
            string liveDir,
            string channelVaultDir)
        {
            if (!BilibiliCacheSafety.IsValidCacheDirName(cacheDirName) ||
                !Directory.Exists(liveDir) ||
                BilibiliCacheSafety.IsReparsePoint(liveDir))
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            var liveDb = Path.Combine(liveDir, AccountDbName);
            if (!TryInspectAccountDb(liveDb, out var liveRows, out _) || liveRows <= 0)
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            var capturedFiles = CaptureEligibleFiles(liveDir);
            if (!capturedFiles.TryGetValue(AccountDbName, out var dbHash))
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            var existing = TryReadVaultMetadata(channelVaultDir);
            if (existing != null &&
                string.Equals(existing.CacheDirName, cacheDirName, StringComparison.OrdinalIgnoreCase) &&
                string.Equals(existing.AccountDbSha256, dbHash, StringComparison.OrdinalIgnoreCase) &&
                MapsEqual(existing.Files, capturedFiles))
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, liveRows);

            var parent = Path.GetDirectoryName(channelVaultDir);
            if (!string.IsNullOrEmpty(parent))
                Directory.CreateDirectory(parent);

            var staging = channelVaultDir + ".staging-" + Guid.NewGuid().ToString("N");
            try
            {
                var dataDir = Path.Combine(staging, DataDirName);
                Directory.CreateDirectory(dataDir);

                var verifiedHashes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                foreach (var (relative, _) in capturedFiles)
                {
                    var src = Path.Combine(liveDir, relative.Replace('/', Path.DirectorySeparatorChar));
                    var dst = Path.Combine(dataDir, relative.Replace('/', Path.DirectorySeparatorChar));
                    BilibiliCacheSafety.CopyFileShared(src, dst, BilibiliCacheSafety.MaxFileBytes);
                    verifiedHashes[relative] = BilibiliCacheSafety.ComputeSha256(dst);
                }

                var stagedDb = Path.Combine(dataDir, AccountDbName);
                if (!TryInspectAccountDb(stagedDb, out var stagedRows, out _) || stagedRows <= 0)
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

                var meta = new BiliVaultMetadata
                {
                    SchemaVersion = 1,
                    IconName = canonical,
                    CacheDirName = cacheDirName,
                    AccountDbSha256 = verifiedHashes[AccountDbName],
                    AccountDbBytes = new FileInfo(stagedDb).Length,
                    AccountRowCount = stagedRows,
                    SavedAtUtc = DateTimeOffset.UtcNow,
                    Files = verifiedHashes
                };
                File.WriteAllText(
                    Path.Combine(staging, VaultFileName),
                    JsonSerializer.Serialize(meta, JsonOptions),
                    new UTF8Encoding(false));

                BilibiliCacheSafety.ReplaceDirectoryAtomic(staging, channelVaultDir);
                LogHelper.Log($"[BiliVault] 已备份 {canonical} 本地账号缓存（{cacheDirName}，{stagedRows} 个账号，{verifiedHashes.Count} 个文件）。");
                return new BiliVaultResult(BiliVaultAction.BackedUp, cacheDirName, stagedRows);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
            {
                LogHelper.LogError(ex, $"BiliAccountVault.Backup({canonical})");
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);
            }
            finally
            {
                BilibiliCacheSafety.TryDeleteDirectory(staging);
            }
        }

        private static BiliVaultResult TryRestoreFromVault(
            string canonical,
            string cacheDirName,
            string liveDir,
            string channelVaultDir)
        {
            var meta = TryReadVaultMetadata(channelVaultDir);
            if (meta == null ||
                !string.Equals(meta.CacheDirName, cacheDirName, StringComparison.OrdinalIgnoreCase) ||
                meta.Files == null || !meta.Files.TryGetValue(AccountDbName, out var expectedDbHash) ||
                !string.Equals(expectedDbHash, meta.AccountDbSha256, StringComparison.OrdinalIgnoreCase))
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            var dataDir = Path.Combine(channelVaultDir, DataDirName);
            if (!Directory.Exists(dataDir) || BilibiliCacheSafety.IsReparsePoint(dataDir))
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            var vaultDb = Path.Combine(dataDir, AccountDbName);
            if (!TryInspectAccountDb(vaultDb, out var vaultRows, out _) || vaultRows <= 0)
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            foreach (var (relative, expectedHash) in meta.Files)
            {
                var vaultFile = Path.Combine(dataDir, relative.Replace('/', Path.DirectorySeparatorChar));
                if (!File.Exists(vaultFile) || BilibiliCacheSafety.IsReparsePoint(vaultFile))
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);
                var fi = new FileInfo(vaultFile);
                if (!ShouldIncludeCacheFile(relative, fi.Length))
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);
                if (!string.Equals(BilibiliCacheSafety.ComputeSha256(vaultFile), expectedHash, StringComparison.OrdinalIgnoreCase))
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);
            }

            if (Directory.Exists(liveDir) && BilibiliCacheSafety.IsReparsePoint(liveDir))
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            Directory.CreateDirectory(liveDir);
            foreach (var (relative, _) in meta.Files)
            {
                var src = Path.Combine(dataDir, relative.Replace('/', Path.DirectorySeparatorChar));
                var dst = Path.Combine(liveDir, relative.Replace('/', Path.DirectorySeparatorChar));
                var dstDir = Path.GetDirectoryName(dst)!;
                if (Directory.Exists(dstDir) && BilibiliCacheSafety.IsReparsePoint(dstDir))
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);
                Directory.CreateDirectory(dstDir);
                var tempDst = dst + ".talos-tmp-" + Guid.NewGuid().ToString("N");
                try
                {
                    File.Copy(src, tempDst, overwrite: true);
                    File.Move(tempDst, dst, overwrite: true);
                }
                finally
                {
                    try { if (File.Exists(tempDst)) File.Delete(tempDst); }
                    catch (IOException) { }
                }
            }

            var liveDb = Path.Combine(liveDir, AccountDbName);
            if (!TryInspectAccountDb(liveDb, out var restoredRows, out _) || restoredRows <= 0)
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            LogHelper.Log($"[BiliVault] 已从持久化备份恢复 {canonical} 账号缓存（{cacheDirName}，{restoredRows} 个账号）。");
            return new BiliVaultResult(BiliVaultAction.Restored, cacheDirName, restoredRows);
        }

        private static string ResolveCacheDirName(string canonical, string channelVaultDir)
        {
            if (DefaultCacheDirs.TryGetValue(canonical, out var known) && BilibiliCacheSafety.IsValidCacheDirName(known))
                return known;

            var meta = TryReadVaultMetadata(channelVaultDir);
            return meta != null && BilibiliCacheSafety.IsValidCacheDirName(meta.CacheDirName) ? meta.CacheDirName : null;
        }

        private static string DiscoverChangedCacheDir(string tempRoot, BiliCacheSession session)
        {
            if (string.IsNullOrWhiteSpace(tempRoot) || !Directory.Exists(tempRoot))
                return null;

            var baseline = session?.BaselineFingerprints;
            var candidates = new List<string>();
            foreach (var dir in Directory.EnumerateDirectories(tempRoot, "gamecache_*"))
            {
                var name = Path.GetFileName(dir);
                if (!BilibiliCacheSafety.IsValidCacheDirName(name) || BilibiliCacheSafety.IsReparsePoint(dir))
                    continue;

                var dbPath = Path.Combine(dir, AccountDbName);
                if (!File.Exists(dbPath) || BilibiliCacheSafety.IsReparsePoint(dbPath))
                    continue;

                try
                {
                    var fi = new FileInfo(dbPath);
                    if (fi.Length is <= 0 or > BilibiliCacheSafety.MaxDbBytes)
                        continue;
                    var hash = BilibiliCacheSafety.ComputeSha256(dbPath);
                    var fingerprint = $"{fi.Length}:{fi.LastWriteTimeUtc.Ticks}:{hash}";
                    if (baseline != null &&
                        baseline.TryGetValue(name, out var prev) &&
                        string.Equals(prev, fingerprint, StringComparison.Ordinal))
                        continue;

                    if (TryInspectAccountDb(dbPath, out var rows, out _) && rows > 0)
                        candidates.Add(name);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                }
            }

            return candidates.Count == 1 ? candidates[0] : null;
        }

        private static Dictionary<string, string> CaptureEligibleFiles(string rootDir)
        {
            var files = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            Walk(rootDir, depth: 0);
            return files;

            void Walk(string currentDir, int depth)
            {
                if (depth > 2 || BilibiliCacheSafety.IsReparsePoint(currentDir))
                    return;

                foreach (var file in Directory.EnumerateFiles(currentDir))
                {
                    if (BilibiliCacheSafety.IsReparsePoint(file)) continue;
                    var relative = Path.GetRelativePath(rootDir, file).Replace('\\', '/');
                    long length;
                    try { length = new FileInfo(file).Length; }
                    catch (IOException) { continue; }
                    if (!ShouldIncludeCacheFile(relative, length)) continue;
                    try { files[relative] = BilibiliCacheSafety.ComputeSha256(file); }
                    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
                }

                if (depth == 2) return;
                foreach (var child in Directory.EnumerateDirectories(currentDir))
                {
                    var childName = Path.GetFileName(child);
                    if (BilibiliCacheSafety.ExcludedDirNames.Contains(childName) || BilibiliCacheSafety.IsReparsePoint(child))
                        continue;
                    Walk(child, depth + 1);
                }
            }
        }

        private static BiliVaultMetadata TryReadVaultMetadata(string channelVaultDir)
        {
            try
            {
                var vaultPath = Path.Combine(channelVaultDir, VaultFileName);
                if (!File.Exists(vaultPath) ||
                    BilibiliCacheSafety.IsReparsePoint(channelVaultDir) ||
                    BilibiliCacheSafety.IsReparsePoint(vaultPath))
                    return null;
                var meta = JsonSerializer.Deserialize<BiliVaultMetadata>(File.ReadAllText(vaultPath, Encoding.UTF8), JsonOptions);
                if (meta == null || meta.SchemaVersion != 1 || !BilibiliCacheSafety.IsValidCacheDirName(meta.CacheDirName) ||
                    meta.AccountRowCount <= 0 || string.IsNullOrWhiteSpace(meta.AccountDbSha256) || meta.Files == null)
                    return null;
                return meta;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
            {
                return null;
            }
        }

        private static bool MapsEqual(Dictionary<string, string> left, Dictionary<string, string> right) =>
            left != null && right != null && left.Count == right.Count &&
            left.All(pair => right.TryGetValue(pair.Key, out var value) &&
                             string.Equals(pair.Value, value, StringComparison.OrdinalIgnoreCase));
    }
}
