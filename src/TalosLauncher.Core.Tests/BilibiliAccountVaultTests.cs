using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using TalosLauncher.Core.Services;
using XelLauncher.Models;
using Xunit;

namespace TalosLauncher.Core.Tests
{
    public class BilibiliAccountVaultTests
    {
        [Fact]
        public void TryInspectAccountDb_ParsesEmptyPopulatedInteriorWalAndCorruptFiles()
        {
            var root = CreateTempRoot();
            try
            {
                var emptyDb = WriteSqliteDb(root, "empty.db", CreateUserInfoDb(rowCount: 0));
                Assert.True(BilibiliAccountVaultService.TryInspectAccountDb(emptyDb, out var emptyRows, out var emptyWal));
                Assert.Equal(0, emptyRows);
                Assert.False(emptyWal);

                var populatedDb = WriteSqliteDb(root, "two.db", CreateUserInfoDb(rowCount: 2));
                Assert.True(BilibiliAccountVaultService.TryInspectAccountDb(populatedDb, out var twoRows, out var twoWal));
                Assert.Equal(2, twoRows);
                Assert.False(twoWal);

                var interiorDb = WriteSqliteDb(root, "interior.db", CreateUserInfoInteriorDb(leftRows: 2, rightRows: 3));
                Assert.True(BilibiliAccountVaultService.TryInspectAccountDb(interiorDb, out var interiorRows, out _));
                Assert.Equal(5, interiorRows);

                var walDb = WriteSqliteDb(root, "wal.db", CreateUserInfoDb(rowCount: 0, walMode: true));
                File.WriteAllBytes(walDb + "-wal", new byte[64]);
                Assert.True(BilibiliAccountVaultService.TryInspectAccountDb(walDb, out var walRows, out var hasWal));
                Assert.Equal(0, walRows);
                Assert.True(hasWal);

                var missingTableDb = WriteSqliteDb(root, "other.db", CreateSqliteDbWithTable("other_table", rowCount: 2));
                Assert.False(BilibiliAccountVaultService.TryInspectAccountDb(missingTableDb, out _, out _));

                var corruptDb = Path.Combine(root, "corrupt.db");
                File.WriteAllBytes(corruptDb, Enumerable.Repeat((byte)0xAB, 4096).ToArray());
                Assert.False(BilibiliAccountVaultService.TryInspectAccountDb(corruptDb, out _, out _));
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        [Fact]
        public void BackupThenRestoreAfterTempWipe_RestoresAccountFilesAndSkipsBrowserCache()
        {
            var root = CreateTempRoot();
            var tempDir = Path.Combine(root, "temp");
            var vaultDir = Path.Combine(root, "vault");
            try
            {
                var liveDir = Path.Combine(tempDir, "gamecache_7668");
                var dbBytes = CreateUserInfoDb(rowCount: 2);
                WriteFile(liveDir, "account.db", dbBytes);
                WriteFile(liveDir, "cache/Config.ini", "[AGREEMENT]\nagreement=true\n");
                WriteFile(liveDir, "cache/12345/UserInfo.ini", "[USER]\nnick=test\n");
                WriteFile(liveDir, "cache/12345/avatar.png", new byte[] { 1, 2, 3, 4 });
                WriteFile(liveDir, "cache/BLWebBrowser/cache/Visited Links", new byte[2048]);
                WriteFile(liveDir, "account.db-journal", new byte[] { 9, 9, 9 });
                WriteFile(liveDir, "cache/debug.log", "ignored");

                var backup = BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: true);
                Assert.Equal(BiliVaultAction.BackedUp, backup.Action);
                Assert.Equal("gamecache_7668", backup.CacheDirName);
                Assert.Equal(2, backup.AccountRowCount);

                var vaultDataDir = Path.Combine(vaultDir, "BiliEndfield", "data");
                Assert.True(File.Exists(Path.Combine(vaultDataDir, "account.db")));
                Assert.True(File.Exists(Path.Combine(vaultDataDir, "cache", "Config.ini")));
                Assert.True(File.Exists(Path.Combine(vaultDataDir, "cache", "12345", "UserInfo.ini")));
                Assert.True(File.Exists(Path.Combine(vaultDataDir, "cache", "12345", "avatar.png")));
                Assert.False(File.Exists(Path.Combine(vaultDataDir, "cache", "BLWebBrowser", "cache", "Visited Links")));
                Assert.False(File.Exists(Path.Combine(vaultDataDir, "account.db-journal")));
                Assert.False(File.Exists(Path.Combine(vaultDataDir, "cache", "debug.log")));

                // Simulate %TEMP% wipe.
                Directory.Delete(liveDir, recursive: true);

                var restored = BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: true);
                Assert.Equal(BiliVaultAction.Restored, restored.Action);
                Assert.Equal(2, restored.AccountRowCount);
                Assert.Equal(dbBytes, File.ReadAllBytes(Path.Combine(liveDir, "account.db")));
                Assert.True(File.Exists(Path.Combine(liveDir, "cache", "Config.ini")));
                Assert.True(File.Exists(Path.Combine(liveDir, "cache", "12345", "UserInfo.ini")));
                Assert.True(File.Exists(Path.Combine(liveDir, "cache", "12345", "avatar.png")));
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        [Fact]
        public void PrepareBeforeLaunch_RestoresWhenLiveDbRecreatedEmptyAndPreservesBrowserCache()
        {
            var root = CreateTempRoot();
            var tempDir = Path.Combine(root, "temp");
            var vaultDir = Path.Combine(root, "vault");
            try
            {
                var liveDir = Path.Combine(tempDir, "gamecache_7668");
                var populatedBytes = CreateUserInfoDb(rowCount: 2);
                WriteFile(liveDir, "account.db", populatedBytes);
                BilibiliAccountVaultService.BackupKnownOnStartup(tempDir, vaultDir, enabled: true);

                // Replace live DB with empty DB while keeping browser cache intact.
                WriteFile(liveDir, "account.db", CreateUserInfoDb(rowCount: 0));
                WriteFile(liveDir, "cache/BLWebBrowser/cache/LocalPrefs.json", "{\"keep\":true}");

                var result = BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: true);
                Assert.Equal(BiliVaultAction.Restored, result.Action);
                Assert.Equal(2, result.AccountRowCount);
                Assert.Equal(populatedBytes, File.ReadAllBytes(Path.Combine(liveDir, "account.db")));
                Assert.Equal("{\"keep\":true}", File.ReadAllText(Path.Combine(liveDir, "cache", "BLWebBrowser", "cache", "LocalPrefs.json")));
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        [Fact]
        public void EmptyOrCorruptLiveDb_NeverOverwritesValidVaultBackup()
        {
            var root = CreateTempRoot();
            var tempDir = Path.Combine(root, "temp");
            var vaultDir = Path.Combine(root, "vault");
            try
            {
                var liveDir = Path.Combine(tempDir, "gamecache_7668");
                var validBytes = CreateUserInfoDb(rowCount: 2);
                WriteFile(liveDir, "account.db", validBytes);
                BilibiliAccountVaultService.BackupKnownOnStartup(tempDir, vaultDir, enabled: true);

                WriteFile(liveDir, "account.db", CreateUserInfoDb(rowCount: 0));
                Assert.Equal(BiliVaultAction.None, BilibiliAccountVaultService.BackupAfterExit("BiliEndfield", null, tempDir, vaultDir, enabled: true).Action);
                Assert.Equal(validBytes, File.ReadAllBytes(Path.Combine(vaultDir, "BiliEndfield", "data", "account.db")));

                WriteFile(liveDir, "account.db", Enumerable.Repeat((byte)0xFF, 4096).ToArray());
                Assert.Equal(BiliVaultAction.None, BilibiliAccountVaultService.BackupAfterExit("BiliEndfield", null, tempDir, vaultDir, enabled: true).Action);
                Assert.Equal(validBytes, File.ReadAllBytes(Path.Combine(vaultDir, "BiliEndfield", "data", "account.db")));
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        [Fact]
        public void LivePopulatedDb_IsNeverOverwrittenByOlderVaultAndUpdatesVault()
        {
            var root = CreateTempRoot();
            var tempDir = Path.Combine(root, "temp");
            var vaultDir = Path.Combine(root, "vault");
            try
            {
                var liveDir = Path.Combine(tempDir, "gamecache_7668");
                WriteFile(liveDir, "account.db", CreateUserInfoDb(rowCount: 1));
                Assert.Equal(BiliVaultAction.BackedUp, BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: true).Action);

                // Newer populated DB (e.g. second account added in-game) must update vault, never revert to 1 row.
                var newerBytes = CreateUserInfoDb(rowCount: 3);
                WriteFile(liveDir, "account.db", newerBytes);
                var result = BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: true);
                Assert.Equal(BiliVaultAction.BackedUp, result.Action);
                Assert.Equal(3, result.AccountRowCount);
                Assert.Equal(newerBytes, File.ReadAllBytes(Path.Combine(liveDir, "account.db")));
                Assert.Equal(newerBytes, File.ReadAllBytes(Path.Combine(vaultDir, "BiliEndfield", "data", "account.db")));

                // Unchanged live DB skips rewriting vault.
                Assert.Equal(BiliVaultAction.None, BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: true).Action);
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        [Fact]
        public void DynamicDiscovery_DetectsAndRestoresUnknownBiliChannelCache()
        {
            var root = CreateTempRoot();
            var tempDir = Path.Combine(root, "temp");
            var vaultDir = Path.Combine(root, "vault");
            try
            {
                var endfieldDir = Path.Combine(tempDir, "gamecache_7668");
                WriteFile(endfieldDir, "account.db", CreateUserInfoDb(rowCount: 2));
                var baseline = BilibiliAccountVaultService.CaptureTempBaseline(tempDir);

                var arkDir = Path.Combine(tempDir, "gamecache_9999");
                var arkBytes = CreateUserInfoDb(rowCount: 1);
                WriteFile(arkDir, "account.db", arkBytes);

                var backedUp = BilibiliAccountVaultService.BackupAfterExit("BiliArknights", baseline, tempDir, vaultDir, enabled: true);
                Assert.Equal(BiliVaultAction.BackedUp, backedUp.Action);
                Assert.Equal("gamecache_9999", backedUp.CacheDirName);

                Directory.Delete(arkDir, recursive: true);
                var restored = BilibiliAccountVaultService.PrepareBeforeLaunch("BiliArknights", tempDir, vaultDir, enabled: true);
                Assert.Equal(BiliVaultAction.Restored, restored.Action);
                Assert.Equal("gamecache_9999", restored.CacheDirName);
                Assert.Equal(arkBytes, File.ReadAllBytes(Path.Combine(arkDir, "account.db")));
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        [Fact]
        public void DisabledProtection_SkipsBackupAndRestore()
        {
            var root = CreateTempRoot();
            var tempDir = Path.Combine(root, "temp");
            var vaultDir = Path.Combine(root, "vault");
            try
            {
                var liveDir = Path.Combine(tempDir, "gamecache_7668");
                WriteFile(liveDir, "account.db", CreateUserInfoDb(rowCount: 2));

                Assert.Equal(BiliVaultAction.None, BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: false).Action);
                Assert.False(Directory.Exists(vaultDir));

                // Even with an existing vault backup, restore is skipped when disabled.
                Assert.Equal(BiliVaultAction.BackedUp, BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: true).Action);
                Directory.Delete(liveDir, recursive: true);
                Assert.Equal(BiliVaultAction.None, BilibiliAccountVaultService.PrepareBeforeLaunch("BiliEndfield", tempDir, vaultDir, enabled: false).Action);
                Assert.False(Directory.Exists(liveDir));
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        [Fact]
        public void SettingsService_DefaultsProtectBiliAccountCacheToTrue()
        {
            var settings = SettingsService.GetSettings(isElevated: false, new AppConfig(), new TalosUiPreferencesData());
            Assert.True(settings.ProtectBiliAccountCache);
        }

        private static string CreateTempRoot()
        {
            var dir = Path.Combine(TestDataDirectory.Root, "bili-vault-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            return dir;
        }

        private static string WriteSqliteDb(string root, string fileName, byte[] bytes)
        {
            var path = Path.Combine(root, fileName);
            File.WriteAllBytes(path, bytes);
            return path;
        }

        private static void WriteFile(string root, string relative, string content) =>
            WriteFile(root, relative, Encoding.UTF8.GetBytes(content));

        private static void WriteFile(string root, string relative, byte[] bytes)
        {
            var path = Path.Combine(root, relative.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, bytes);
        }

        private static byte[] CreateUserInfoDb(int rowCount, bool walMode = false) =>
            CreateSqliteDbWithTable("user_info", rowCount, walMode);

        private static byte[] CreateSqliteDbWithTable(string tableName, int rowCount, bool walMode = false)
        {
            const int pageSize = 4096;
            var db = new byte[pageSize * 2];
            WriteSqliteHeader(db, pageSize, pageCount: 2, walMode);
            WriteSchemaLeafPage(db, pageOffset: 0, headerOffset: 100, tableName, rootPage: 2);
            WriteTableLeafPage(db, pageOffset: pageSize, rowCount);
            return db;
        }

        private static byte[] CreateUserInfoInteriorDb(int leftRows, int rightRows)
        {
            const int pageSize = 4096;
            var db = new byte[pageSize * 4];
            WriteSqliteHeader(db, pageSize, pageCount: 4, walMode: false);
            WriteSchemaLeafPage(db, pageOffset: 0, headerOffset: 100, "user_info", rootPage: 2);

            // Page 2: interior table page pointing left->page 3, right->page 4
            var p2 = pageSize;
            db[p2] = 0x05;
            WriteUInt16BE(db, p2 + 3, 1);
            WriteUInt32BE(db, p2 + 8, 4);
            var cellOffset = p2 + 4000;
            WriteUInt16BE(db, p2 + 12, cellOffset - p2);
            WriteUInt32BE(db, cellOffset, 3);
            db[cellOffset + 4] = 10; // key varint

            WriteTableLeafPage(db, pageOffset: pageSize * 2, leftRows);
            WriteTableLeafPage(db, pageOffset: pageSize * 3, rightRows);
            return db;
        }

        private static void WriteSqliteHeader(byte[] db, int pageSize, int pageCount, bool walMode)
        {
            Encoding.ASCII.GetBytes("SQLite format 3\0").CopyTo(db, 0);
            WriteUInt16BE(db, 16, pageSize);
            db[18] = walMode ? (byte)2 : (byte)1;
            db[19] = walMode ? (byte)2 : (byte)1;
            WriteUInt32BE(db, 28, (uint)pageCount);
        }

        private static void WriteSchemaLeafPage(byte[] db, int pageOffset, int headerOffset, string tableName, int rootPage)
        {
            db[headerOffset] = 0x0D;
            WriteUInt16BE(db, headerOffset + 3, 1);

            var typeBytes = Encoding.UTF8.GetBytes("table");
            var nameBytes = Encoding.UTF8.GetBytes(tableName);
            var sqlBytes = Encoding.UTF8.GetBytes($"CREATE TABLE {tableName}(a)");

            var header = new List<byte>();
            header.Add(0); // placeholder for header size
            WriteVarint(header, 13 + 2 * typeBytes.Length);
            WriteVarint(header, 13 + 2 * nameBytes.Length);
            WriteVarint(header, 13 + 2 * nameBytes.Length);
            WriteVarint(header, 1); // 1-byte BE signed int for rootPage
            WriteVarint(header, 13 + 2 * sqlBytes.Length);
            header[0] = (byte)header.Count;

            var payload = new List<byte>();
            payload.AddRange(header);
            payload.AddRange(typeBytes);
            payload.AddRange(nameBytes);
            payload.AddRange(nameBytes);
            payload.Add((byte)rootPage);
            payload.AddRange(sqlBytes);

            var cell = new List<byte>();
            WriteVarint(cell, payload.Count);
            WriteVarint(cell, 1); // rowid
            cell.AddRange(payload);

            var cellOffset = pageOffset + 4096 - cell.Count;
            cell.CopyTo(db, cellOffset);
            WriteUInt16BE(db, headerOffset + 8, cellOffset - pageOffset);
        }

        private static void WriteTableLeafPage(byte[] db, int pageOffset, int rowCount)
        {
            db[pageOffset] = 0x0D;
            WriteUInt16BE(db, pageOffset + 3, rowCount);
            var writePos = pageOffset + 4096;
            for (var i = 0; i < rowCount; i++)
            {
                // Minimal 1-column record with NULL value
                byte[] cell = [2, (byte)(i + 1), 2, 0];
                writePos -= cell.Length;
                cell.CopyTo(db, writePos);
                WriteUInt16BE(db, pageOffset + 8 + 2 * i, writePos - pageOffset);
            }
        }

        private static void WriteVarint(List<byte> target, int value)
        {
            if (value < 0x80)
            {
                target.Add((byte)value);
                return;
            }
            target.Add((byte)(0x80 | (value >> 7)));
            target.Add((byte)(value & 0x7F));
        }

        private static void WriteUInt16BE(byte[] buf, int offset, int value)
        {
            buf[offset] = (byte)((value >> 8) & 0xFF);
            buf[offset + 1] = (byte)(value & 0xFF);
        }

        private static void WriteUInt32BE(byte[] buf, int offset, uint value)
        {
            buf[offset] = (byte)((value >> 24) & 0xFF);
            buf[offset + 1] = (byte)((value >> 16) & 0xFF);
            buf[offset + 2] = (byte)((value >> 8) & 0xFF);
            buf[offset + 3] = (byte)(value & 0xFF);
        }
    }
}
