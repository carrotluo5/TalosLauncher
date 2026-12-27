using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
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
        private const long MaxDbBytes = 4L * 1024 * 1024;
        private const long MaxFileBytes = 4L * 1024 * 1024;
        private const int MaxSqlitePagesVisited = 1024;
        private static readonly byte[] SqliteMagic = Encoding.ASCII.GetBytes("SQLite format 3\0");
        private static readonly Regex CacheDirRegex = new(@"\Agamecache_[0-9]{1,12}\z", RegexOptions.CultureInvariant);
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

        private static readonly HashSet<string> ExcludedDirNames = new(StringComparer.OrdinalIgnoreCase)
        {
            "BLWebBrowser", "GPUCache", "Code Cache", "ShaderCache",
            "DawnCache", "Crashpad", "logs", "BiLiSDKLog"
        };

        private static readonly HashSet<string> AllowedFileNames = new(StringComparer.OrdinalIgnoreCase)
        {
            "account.db", "account.db-wal", "account.db-shm",
            "Config.ini", "UserInfo.ini", "BiliGameSDK.ini"
        };

        private static readonly HashSet<string> AllowedAvatarExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".ico"
        };

        private static readonly string[] IgnoredSuffixes = { ".db-journal", ".tmp", ".lock", ".log" };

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
                if (!IsValidCacheDirName(name) || IsReparsePoint(dir))
                    continue;
                var dbPath = Path.Combine(dir, AccountDbName);
                if (!File.Exists(dbPath) || IsReparsePoint(dbPath))
                    continue;
                try
                {
                    var fi = new FileInfo(dbPath);
                    if (fi.Length is <= 0 or > MaxDbBytes)
                        continue;
                    var hash = ComputeSha256(dbPath);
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
            if (string.IsNullOrWhiteSpace(relativePath) || fileLength <= 0 || fileLength > MaxFileBytes)
                return false;
            if (Path.IsPathRooted(relativePath))
                return false;

            var normalized = relativePath.Replace('\\', '/').TrimStart('/');
            if (normalized.Length == 0 || normalized.Length > 240)
                return false;

            var segments = normalized.Split('/');
            if (segments.Length is 0 or > 3)
                return false;

            for (var i = 0; i < segments.Length; i++)
            {
                var segment = segments[i];
                if (segment.Length == 0 || segment is "." or ".." ||
                    segment.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                    return false;
                if (i < segments.Length - 1 && ExcludedDirNames.Contains(segment))
                    return false;
            }

            var fileName = segments[^1];
            if (IgnoredSuffixes.Any(suffix => fileName.EndsWith(suffix, StringComparison.OrdinalIgnoreCase)))
                return false;

            if (segments.Length == 1)
                return AllowedFileNames.Contains(fileName);

            if (string.Equals(fileName, "Config.ini", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileName, "UserInfo.ini", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(fileName, "BiliGameSDK.ini", StringComparison.OrdinalIgnoreCase))
                return true;

            var ext = Path.GetExtension(fileName);
            return AllowedAvatarExtensions.Contains(ext);
        }

        internal static bool TryInspectAccountDb(string dbPath, out int rowCount, out bool hasWalPendingData)
        {
            rowCount = 0;
            hasWalPendingData = false;
            if (string.IsNullOrWhiteSpace(dbPath) || !File.Exists(dbPath) || IsReparsePoint(dbPath))
                return false;

            byte[] bytes;
            try
            {
                using var stream = new FileStream(dbPath, FileMode.Open, FileAccess.Read,
                    FileShare.ReadWrite | FileShare.Delete);
                if (stream.Length < 512 || stream.Length > MaxDbBytes)
                    return false;
                bytes = new byte[(int)stream.Length];
                stream.ReadExactly(bytes);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                return false;
            }

            if (!bytes.AsSpan(0, SqliteMagic.Length).SequenceEqual(SqliteMagic))
                return false;

            var rawPageSize = ReadUInt16BE(bytes, 16);
            var pageSize = rawPageSize == 1 ? 65536 : rawPageSize;
            if (pageSize < 512 || pageSize > 65536 || (pageSize & (pageSize - 1)) != 0 || bytes.Length < pageSize)
                return false;

            var walMode = bytes[18] == 2 || bytes[19] == 2;
            var walPath = dbPath + "-wal";
            if (walMode && File.Exists(walPath))
            {
                try { hasWalPendingData = new FileInfo(walPath).Length > 32; }
                catch (IOException) { hasWalPendingData = true; }
            }

            var pageCount = bytes.Length / pageSize;
            var schemaVisited = new HashSet<int>();
            if (!TryFindUserInfoRootPage(bytes, pageSize, pageCount, pageNumber: 1, schemaVisited, out var rootPage))
                return false;

            var dataVisited = new HashSet<int>();
            return TryCountTableRows(bytes, pageSize, pageCount, rootPage, dataVisited, out rowCount);
        }

        private static bool TryFindUserInfoRootPage(
            byte[] bytes,
            int pageSize,
            int pageCount,
            int pageNumber,
            HashSet<int> visited,
            out int rootPage)
        {
            rootPage = 0;
            if (pageNumber < 1 || pageNumber > pageCount || visited.Count >= MaxSqlitePagesVisited || !visited.Add(pageNumber))
                return false;

            var pageOffset = (pageNumber - 1) * pageSize;
            var pageEnd = pageOffset + pageSize;
            var hdrOffset = pageNumber == 1 ? 100 : pageOffset;
            if (hdrOffset + 8 > pageEnd)
                return false;

            var pageType = bytes[hdrOffset];
            var cellCount = ReadUInt16BE(bytes, hdrOffset + 3);
            if (pageType == 0x05)
            {
                if (hdrOffset + 12 + 2 * cellCount > pageEnd)
                    return false;
                for (var i = 0; i < cellCount; i++)
                {
                    var cellOffset = pageOffset + ReadUInt16BE(bytes, hdrOffset + 12 + 2 * i);
                    if (cellOffset < pageOffset || cellOffset + 4 > pageEnd)
                        return false;
                    var childPage = (int)ReadUInt32BE(bytes, cellOffset);
                    if (TryFindUserInfoRootPage(bytes, pageSize, pageCount, childPage, visited, out rootPage))
                        return true;
                }
                var rightMost = (int)ReadUInt32BE(bytes, hdrOffset + 8);
                return TryFindUserInfoRootPage(bytes, pageSize, pageCount, rightMost, visited, out rootPage);
            }

            if (pageType != 0x0D)
                return false;

            if (hdrOffset + 8 + 2 * cellCount > pageEnd)
                return false;

            for (var i = 0; i < cellCount; i++)
            {
                var cellOffset = pageOffset + ReadUInt16BE(bytes, hdrOffset + 8 + 2 * i);
                if (cellOffset < hdrOffset + 8 || cellOffset >= pageEnd)
                    continue;

                if (TryParseSchemaCell(bytes, cellOffset, pageEnd, out var objType, out var objName, out var candidateRoot) &&
                    string.Equals(objType, "table", StringComparison.OrdinalIgnoreCase) &&
                    string.Equals(objName, "user_info", StringComparison.OrdinalIgnoreCase) &&
                    candidateRoot >= 2 && candidateRoot <= pageCount)
                {
                    rootPage = candidateRoot;
                    return true;
                }
            }

            return false;
        }

        private static bool TryParseSchemaCell(
            byte[] bytes,
            int cellOffset,
            int pageEnd,
            out string objType,
            out string objName,
            out int rootPage)
        {
            objType = null;
            objName = null;
            rootPage = 0;

            var pos = cellOffset;
            if (!TryReadVarint(bytes, ref pos, pageEnd, out var payloadSize))
                return false;
            if (!TryReadVarint(bytes, ref pos, pageEnd, out _)) // rowid
                return false;

            var payloadStart = pos;
            var payloadEnd = payloadSize > pageEnd - payloadStart ? pageEnd : payloadStart + (int)payloadSize;
            var hdrPos = payloadStart;
            if (!TryReadVarint(bytes, ref hdrPos, payloadEnd, out var recordHeaderSize) ||
                recordHeaderSize <= 0 || recordHeaderSize > payloadEnd - payloadStart)
                return false;

            var recordHeaderEnd = payloadStart + (int)recordHeaderSize;
            var serialTypes = new List<long>(5);
            while (hdrPos < recordHeaderEnd && serialTypes.Count < 4)
            {
                if (!TryReadVarint(bytes, ref hdrPos, recordHeaderEnd, out var st))
                    return false;
                serialTypes.Add(st);
            }
            if (serialTypes.Count < 4)
                return false;

            var dataPos = recordHeaderEnd;
            if (!TryReadRecordValue(bytes, ref dataPos, payloadEnd, serialTypes[0], out objType, out _))
                return false;
            if (!TryReadRecordValue(bytes, ref dataPos, payloadEnd, serialTypes[1], out objName, out _))
                return false;
            if (!TryReadRecordValue(bytes, ref dataPos, payloadEnd, serialTypes[2], out _, out _)) // tbl_name
                return false;
            if (!TryReadRecordValue(bytes, ref dataPos, payloadEnd, serialTypes[3], out _, out var rootVal))
                return false;

            if (rootVal is <= 0 or > int.MaxValue)
                return false;
            rootPage = (int)rootVal;
            return true;
        }

        private static bool TryReadRecordValue(
            byte[] bytes,
            ref int pos,
            int end,
            long serialType,
            out string textValue,
            out long intValue)
        {
            textValue = null;
            intValue = 0;
            if (serialType < 0) return false;

            switch (serialType)
            {
                case 0:
                    return true;
                case 1:
                    if (pos + 1 > end) return false;
                    intValue = (sbyte)bytes[pos];
                    pos += 1;
                    return true;
                case 2:
                    if (pos + 2 > end) return false;
                    intValue = (short)ReadUInt16BE(bytes, pos);
                    pos += 2;
                    return true;
                case 3:
                    if (pos + 3 > end) return false;
                    var raw24 = (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
                    intValue = (raw24 & 0x800000) != 0 ? raw24 | unchecked((int)0xFF000000) : raw24;
                    pos += 3;
                    return true;
                case 4:
                    if (pos + 4 > end) return false;
                    intValue = (int)ReadUInt32BE(bytes, pos);
                    pos += 4;
                    return true;
                case 5:
                    if (pos + 6 > end) return false;
                    long raw48 = 0;
                    for (var i = 0; i < 6; i++) raw48 = (raw48 << 8) | bytes[pos + i];
                    intValue = (raw48 & 0x8000_0000_0000L) != 0 ? raw48 | unchecked((long)0xFFFF_0000_0000_0000UL) : raw48;
                    pos += 6;
                    return true;
                case 6:
                    if (pos + 8 > end) return false;
                    long raw64 = 0;
                    for (var i = 0; i < 8; i++) raw64 = (raw64 << 8) | bytes[pos + i];
                    intValue = raw64;
                    pos += 8;
                    return true;
                case 7:
                    if (pos + 8 > end) return false;
                    pos += 8;
                    return true;
                case 8:
                    intValue = 0;
                    return true;
                case 9:
                    intValue = 1;
                    return true;
                case 10:
                case 11:
                    return false;
                default:
                {
                    var len = (serialType - 12) / 2;
                    if (len < 0 || len > end - pos) return false;
                    if ((serialType & 1) == 1)
                        textValue = Encoding.UTF8.GetString(bytes, pos, (int)len);
                    pos += (int)len;
                    return true;
                }
            }
        }

        private static bool TryCountTableRows(
            byte[] bytes,
            int pageSize,
            int pageCount,
            int pageNumber,
            HashSet<int> visited,
            out int count)
        {
            count = 0;
            if (pageNumber < 1 || pageNumber > pageCount || visited.Count >= MaxSqlitePagesVisited || !visited.Add(pageNumber))
                return false;

            var pageOffset = (pageNumber - 1) * pageSize;
            var pageEnd = pageOffset + pageSize;
            if (pageOffset + 8 > pageEnd)
                return false;

            var pageType = bytes[pageOffset];
            var cellCount = ReadUInt16BE(bytes, pageOffset + 3);
            if (pageType == 0x0D)
            {
                if (pageOffset + 8 + 2 * cellCount > pageEnd)
                    return false;
                count = cellCount;
                return true;
            }

            if (pageType != 0x05)
                return false;

            if (pageOffset + 12 + 2 * cellCount > pageEnd)
                return false;

            var total = 0;
            for (var i = 0; i < cellCount; i++)
            {
                var cellOffset = pageOffset + ReadUInt16BE(bytes, pageOffset + 12 + 2 * i);
                if (cellOffset < pageOffset || cellOffset + 4 > pageEnd)
                    return false;
                var childPage = (int)ReadUInt32BE(bytes, cellOffset);
                if (!TryCountTableRows(bytes, pageSize, pageCount, childPage, visited, out var subCount))
                    return false;
                total += subCount;
            }

            var rightMost = (int)ReadUInt32BE(bytes, pageOffset + 8);
            if (!TryCountTableRows(bytes, pageSize, pageCount, rightMost, visited, out var rightCount))
                return false;

            count = total + rightCount;
            return true;
        }

        private static bool TryReadVarint(byte[] bytes, ref int pos, int end, out long value)
        {
            value = 0;
            for (var i = 0; i < 8; i++)
            {
                if (pos >= end) return false;
                var b = bytes[pos++];
                value = (value << 7) | (long)(b & 0x7F);
                if ((b & 0x80) == 0)
                    return true;
            }
            if (pos >= end) return false;
            value = (value << 8) | bytes[pos++];
            return true;
        }

        private static int ReadUInt16BE(byte[] bytes, int offset) =>
            (bytes[offset] << 8) | bytes[offset + 1];

        private static uint ReadUInt32BE(byte[] bytes, int offset) =>
            ((uint)bytes[offset] << 24) | ((uint)bytes[offset + 1] << 16) |
            ((uint)bytes[offset + 2] << 8) | bytes[offset + 3];

        private static BiliVaultResult TryBackupCacheDir(
            string canonical,
            string cacheDirName,
            string liveDir,
            string channelVaultDir)
        {
            if (!IsValidCacheDirName(cacheDirName) || !Directory.Exists(liveDir) || IsReparsePoint(liveDir))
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
                    Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
                    using (var input = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                    using (var output = new FileStream(dst, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    {
                        input.CopyTo(output);
                    }
                    verifiedHashes[relative] = ComputeSha256(dst);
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

                ReplaceDirectory(staging, channelVaultDir);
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
                TryDeleteDirectory(staging);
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
            if (!Directory.Exists(dataDir) || IsReparsePoint(dataDir))
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            var vaultDb = Path.Combine(dataDir, AccountDbName);
            if (!TryInspectAccountDb(vaultDb, out var vaultRows, out _) || vaultRows <= 0)
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            foreach (var (relative, expectedHash) in meta.Files)
            {
                var vaultFile = Path.Combine(dataDir, relative.Replace('/', Path.DirectorySeparatorChar));
                if (!File.Exists(vaultFile) || IsReparsePoint(vaultFile))
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);
                var fi = new FileInfo(vaultFile);
                if (!ShouldIncludeCacheFile(relative, fi.Length))
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);
                if (!string.Equals(ComputeSha256(vaultFile), expectedHash, StringComparison.OrdinalIgnoreCase))
                    return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);
            }

            if (Directory.Exists(liveDir) && IsReparsePoint(liveDir))
                return new BiliVaultResult(BiliVaultAction.None, cacheDirName, 0);

            Directory.CreateDirectory(liveDir);
            foreach (var (relative, _) in meta.Files)
            {
                var src = Path.Combine(dataDir, relative.Replace('/', Path.DirectorySeparatorChar));
                var dst = Path.Combine(liveDir, relative.Replace('/', Path.DirectorySeparatorChar));
                var dstDir = Path.GetDirectoryName(dst)!;
                if (Directory.Exists(dstDir) && IsReparsePoint(dstDir))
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
            if (DefaultCacheDirs.TryGetValue(canonical, out var known) && IsValidCacheDirName(known))
                return known;

            var meta = TryReadVaultMetadata(channelVaultDir);
            return meta != null && IsValidCacheDirName(meta.CacheDirName) ? meta.CacheDirName : null;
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
                if (!IsValidCacheDirName(name) || IsReparsePoint(dir))
                    continue;

                var dbPath = Path.Combine(dir, AccountDbName);
                if (!File.Exists(dbPath) || IsReparsePoint(dbPath))
                    continue;

                try
                {
                    var fi = new FileInfo(dbPath);
                    if (fi.Length is <= 0 or > MaxDbBytes)
                        continue;
                    var hash = ComputeSha256(dbPath);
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
                if (depth > 2 || IsReparsePoint(currentDir))
                    return;

                foreach (var file in Directory.EnumerateFiles(currentDir))
                {
                    if (IsReparsePoint(file)) continue;
                    var relative = Path.GetRelativePath(rootDir, file).Replace('\\', '/');
                    long length;
                    try { length = new FileInfo(file).Length; }
                    catch (IOException) { continue; }
                    if (!ShouldIncludeCacheFile(relative, length)) continue;
                    try { files[relative] = ComputeSha256(file); }
                    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
                }

                if (depth == 2) return;
                foreach (var child in Directory.EnumerateDirectories(currentDir))
                {
                    var childName = Path.GetFileName(child);
                    if (ExcludedDirNames.Contains(childName) || IsReparsePoint(child))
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
                if (!File.Exists(vaultPath) || IsReparsePoint(channelVaultDir) || IsReparsePoint(vaultPath))
                    return null;
                var meta = JsonSerializer.Deserialize<BiliVaultMetadata>(File.ReadAllText(vaultPath, Encoding.UTF8), JsonOptions);
                if (meta == null || meta.SchemaVersion != 1 || !IsValidCacheDirName(meta.CacheDirName) ||
                    meta.AccountRowCount <= 0 || string.IsNullOrWhiteSpace(meta.AccountDbSha256) || meta.Files == null)
                    return null;
                return meta;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
            {
                return null;
            }
        }

        private static bool IsValidCacheDirName(string name) =>
            !string.IsNullOrEmpty(name) && CacheDirRegex.IsMatch(name);

        private static bool IsReparsePoint(string path)
        {
            try { return (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0; }
            catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { return false; }
        }

        private static string ComputeSha256(string path)
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return Convert.ToHexString(SHA256.HashData(stream));
        }

        private static bool MapsEqual(Dictionary<string, string> left, Dictionary<string, string> right) =>
            left != null && right != null && left.Count == right.Count &&
            left.All(pair => right.TryGetValue(pair.Key, out var value) &&
                             string.Equals(pair.Value, value, StringComparison.OrdinalIgnoreCase));

        private static void ReplaceDirectory(string staging, string destination)
        {
            var rollback = destination + ".previous-" + Guid.NewGuid().ToString("N");
            var existed = Directory.Exists(destination);
            if (existed) Directory.Move(destination, rollback);
            try { Directory.Move(staging, destination); }
            catch
            {
                if (existed) Directory.Move(rollback, destination);
                throw;
            }
            if (existed) TryDeleteDirectory(rollback);
        }

        private static void TryDeleteDirectory(string path)
        {
            try
            {
                if (Directory.Exists(path))
                    Directory.Delete(path, recursive: true);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
            }
        }
    }
}
