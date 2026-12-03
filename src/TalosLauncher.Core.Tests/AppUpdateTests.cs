using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using TalosLauncher.Core.Services;
using Xunit;

namespace TalosLauncher.Core.Tests
{
    public class AppUpdateTests
    {
        private const string Repository = "Owner/TalosLauncher";
        private const string Package = "TalosLauncher-0.2.0-win-x64-update.zip";

        [Fact]
        public void OnlyOffersNewerStableReleasesWithBothRepositoryAssets()
        {
            var info = AppUpdateService.ReadReleaseInfo(ReleaseJson("v0.2.0"), Repository, "0.1.0");
            Assert.True(info.Available);
            Assert.Equal("0.2.0", info.LatestVersion);
            Assert.Equal(1024, info.DownloadBytes);
            Assert.False(AppUpdateService.ReadReleaseInfo(ReleaseJson("v0.2.0"), Repository, "0.2.0").Available);
            Assert.False(AppUpdateService.ReadReleaseInfo(ReleaseJson("v0.2.0", preRelease: true), Repository, "0.1.0").Available);
            Assert.False(AppUpdateService.ReadReleaseInfo(ReleaseJson("v0.2.0-beta.1"), Repository, "0.1.0").Available);
            Assert.Throws<InvalidDataException>(() =>
                AppUpdateService.ReadReleaseInfo(ReleaseJson("v0.2.0", owner: "AnotherOwner"), Repository, "0.1.0"));
        }

        [Fact]
        public void ChecksumMustNameTheReleasePackage()
        {
            var hex = new string('A', 64);
            var hash = AppUpdateService.ParseChecksum($"{hex}  {Package}\n", Package);
            Assert.Equal(hex, Convert.ToHexString(hash));
            Assert.Throws<InvalidDataException>(() =>
                AppUpdateService.ParseChecksum($"{hex}  SomeOtherPackage.zip", Package));
        }

        [Fact]
        public void AllowsUpdateArchiveWithTheRequiredInstalledFiles()
        {
            using var archive = CreateArchiveWith("de/PresentationCore.resources.dll");
            AppUpdateService.ValidateArchive(archive);
        }

        [Fact]
        public void ValidatesBuiltReleaseArchive()
        {
            var path = Environment.GetEnvironmentVariable("TALOS_UPDATE_PACKAGE_TEST_PATH");
            if (string.IsNullOrWhiteSpace(path)) return;

            using var archive = File.OpenRead(path);
            AppUpdateService.ValidateArchive(archive, verifyManifestHashes: true);
        }

        [Theory]
        [InlineData(false, false)]
        [InlineData(true, false)]
        [InlineData(false, true)]
        public void ValidatesManifestCoverageAndContent(bool missingEntry, bool wrongHash)
        {
            using var archive = CreateArchiveWith("TalosLauncher.Core.pdb");
            using (var package = new ZipArchive(archive, ZipArchiveMode.Update, leaveOpen: true))
            {
                var entries = package.Entries
                    .Where(entry => !missingEntry || entry.FullName != "TalosLauncher.Core.pdb")
                    .Select(entry => new
                    {
                        path = entry.FullName,
                        sha256 = wrongHash && entry.FullName == "TalosLauncher.Core.pdb" ? new string('0', 64) :
                            Convert.ToHexString(SHA256.HashData(new byte[] { 0x42 }))
                    })
                    .ToArray();
                using var manifest = package.CreateEntry("Resources/ReleaseManifest.json").Open();
                JsonSerializer.Serialize(manifest, new { schemaVersion = 1, files = entries });
            }
            archive.Position = 0;
            if (missingEntry || wrongHash)
                Assert.Throws<InvalidDataException>(() => AppUpdateService.ValidateArchive(archive, verifyManifestHashes: true));
            else
                AppUpdateService.ValidateArchive(archive, verifyManifestHashes: true);
        }

        [Theory]
        [InlineData("wwwroot/../load/settings.json")]
        [InlineData("wwwroot/backslash\\escape")]
        [InlineData("wwwroot/asset.css:alternate")]
        [InlineData("wwwroot/COM1.js")]
        [InlineData("wwwroot/INDEX.HTML")]
        [InlineData("wwwroot/index.html/child")]
        [InlineData("load/config.json")]
        [InlineData("logs/app.log")]
        [InlineData("de/user-data.json")]
        [InlineData("unins000.exe")]
        public void RejectsUpdatePathsThatConflictOrTouchUserData(string extraEntry)
        {
            using var archive = CreateArchiveWith(extraEntry);
            Assert.Throws<InvalidDataException>(() => AppUpdateService.ValidateArchive(archive));
        }

        [Theory]
        [InlineData(false)]
        [InlineData(true)]
        public void ReplacesAppFilesAndRestoresPreviousFilesWhenAnInstallMoveFails(bool causeFailure)
        {
            var directory = Path.Combine(AppContext.BaseDirectory, "talos-app-update-" + Guid.NewGuid().ToString("N"));
            var root = Directory.CreateDirectory(Path.Combine(directory, "old")).FullName;
            var src = Directory.CreateDirectory(Path.Combine(directory, "new")).FullName;
            var backup = Path.Combine(directory, "backup");
            try
            {
                WriteFile(root, "TalosLauncher.dll", "old code");
                WriteFile(root, "wwwroot/index.html", "old index");
                WriteFile(root, "wwwroot/assets/old.js", "old asset");
                WriteFile(root, "load/resources.dat", "user resources");
                WriteFile(root, "logs/app.log", "user logs");
                WriteFile(root, "Obsolete.dll", "previous release");
                WriteFile(root, "Modified.pdb", "local changes");
                WriteFile(root, "Unknown.pdb", "local symbols");
                WriteManifest(root, ("TalosLauncher.dll", "old code"), ("Obsolete.dll", "previous release"),
                    ("Modified.pdb", "original symbols"), ("wwwroot/index.html", "old index"));
                WriteFile(src, "TalosLauncher.dll", "new code");
                WriteFile(src, "wwwroot/index.html", "new index");
                WriteManifest(src, ("TalosLauncher.dll", "new code"), ("wwwroot/index.html", "new index"));

                if (causeFailure)
                {
                    // The package's final rename will encounter a collision after moving the DLL.
                    Directory.CreateDirectory(Path.Combine(backup, "wwwroot"));
                    Assert.ThrowsAny<IOException>(() => AppUpdateService.ReplaceInstalledFiles(root, src, backup));
                    Assert.Equal("old code", File.ReadAllText(Path.Combine(root, "TalosLauncher.dll")));
                    Assert.Equal("old index", File.ReadAllText(Path.Combine(root, "wwwroot", "index.html")));
                    Assert.True(File.Exists(Path.Combine(root, "wwwroot", "assets", "old.js")));
                    Assert.Equal("previous release", File.ReadAllText(Path.Combine(root, "Obsolete.dll")));
                }
                else
                {
                    Assert.Equal(1, AppUpdateService.ReplaceInstalledFiles(root, src, backup));
                    Assert.Equal("new code", File.ReadAllText(Path.Combine(root, "TalosLauncher.dll")));
                    Assert.Equal("new index", File.ReadAllText(Path.Combine(root, "wwwroot", "index.html")));
                    Assert.False(File.Exists(Path.Combine(root, "wwwroot", "assets", "old.js")));
                    Assert.False(File.Exists(Path.Combine(root, "Obsolete.dll")));
                    Assert.Equal("previous release", File.ReadAllText(Path.Combine(backup, "Obsolete.dll")));
                }
                Assert.Equal("local changes", File.ReadAllText(Path.Combine(root, "Modified.pdb")));
                Assert.Equal("local symbols", File.ReadAllText(Path.Combine(root, "Unknown.pdb")));
                Assert.Equal("user resources", File.ReadAllText(Path.Combine(root, "load", "resources.dat")));
                Assert.Equal("user logs", File.ReadAllText(Path.Combine(root, "logs", "app.log")));
            }
            finally
            {
                Directory.Delete(directory, recursive: true);
            }
        }

        [Fact]
        public void RetiresOnlyUnchangedLegacyFilesAbsentFromTheNewRelease()
        {
            var root = Path.Combine(AppContext.BaseDirectory, "talos-app-migration-" + Guid.NewGuid().ToString("N"));
            try
            {
                WriteFile(root, "TalosLauncher.pdb", "old original");
                WriteFile(root, "Modified.pdb", "local copy");
                WriteFile(root, "Kept.pdb", "still shipped");
                WriteFile(root, "logs/app.log", "user log");
                var current = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) { ["kept.pdb"] = Hash("still shipped") };
                var previous = new Dictionary<string, string> {
                    ["TalosLauncher.pdb"] = Hash("old original"),
                    ["Modified.pdb"] = Hash("old original"),
                    ["Kept.pdb"] = Hash("still shipped"),
                    ["logs/app.log"] = Hash("user log")
                };

                Assert.Equal(1, AppUpdateService.RetireLegacyAssets(root, current, previous, out var retry));
                Assert.False(retry);
                Assert.False(File.Exists(Path.Combine(root, "TalosLauncher.pdb")));
                Assert.True(File.Exists(Path.Combine(root, "Modified.pdb")));
                Assert.True(File.Exists(Path.Combine(root, "Kept.pdb")));
                Assert.Equal("user log", File.ReadAllText(Path.Combine(root, "logs", "app.log")));
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        [Fact]
        public void UpdateDiagnosticsSurviveRemovalOfTheStagingDirectory()
        {
            var root = Path.Combine(AppContext.BaseDirectory, "talos-app-log-" + Guid.NewGuid().ToString("N"));
            var stage = Directory.CreateDirectory(Path.Combine(root, ".talos-update-fixture")).FullName;
            try
            {
                WriteFile(root, "logs/app.log", "main application log");
                Assert.True(AppUpdateService.WriteUpdateLog(root, "rollback result", new IOException("disk fixture")));
                Directory.Delete(stage);
                var log = File.ReadAllText(Path.Combine(root, "logs", "update.log"));
                Assert.Contains("rollback result", log);
                Assert.Contains("disk fixture", log);
                Assert.Equal("main application log", File.ReadAllText(Path.Combine(root, "logs", "app.log")));
            }
            finally
            {
                Directory.Delete(root, recursive: true);
            }
        }

        private static string ReleaseJson(string tag, bool preRelease = false, string owner = "Owner")
        {
            var basePath = $"https://github.com/{owner}/TalosLauncher/releases/download/{tag}";
            return JsonSerializer.Serialize(new
            {
                tag_name = tag,
                draft = false,
                prerelease = preRelease,
                assets = new[]
                {
                    new { name = Package, browser_download_url = $"{basePath}/{Package}", size = 1024 },
                    new { name = $"{Package}.sha256", browser_download_url = $"{basePath}/{Package}.sha256", size = 102 }
                }
            });
        }

        private static MemoryStream CreateArchiveWith(string extraEntry = null)
        {
            var buffer = new MemoryStream();
            using (var archive = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
            {
                foreach (var name in new[]
                {
                    "TalosLauncher.exe", "TalosLauncher.dll", "TalosLauncher.Core.dll", "TalosLauncher.deps.json",
                    "TalosLauncher.runtimeconfig.json", "wwwroot/index.html", extraEntry
                })
                {
                    if (name == null) continue;
                    using var stream = archive.CreateEntry(name).Open();
                    stream.WriteByte(0x42);
                }
            }
            buffer.Position = 0;
            return buffer;
        }

        private static void WriteFile(string root, string relative, string value)
        {
            var path = Path.Combine(root, relative);
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, value);
        }

        private static void WriteManifest(string root, params (string Path, string Content)[] files) =>
            WriteFile(root, "Resources/ReleaseManifest.json", JsonSerializer.Serialize(new
            {
                schemaVersion = 1,
                files = files.Select(file => new { path = file.Path, sha256 = Hash(file.Content) })
            }));

        private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    }
}
