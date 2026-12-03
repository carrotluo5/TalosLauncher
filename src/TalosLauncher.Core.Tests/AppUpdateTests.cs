using System;
using System.IO;
using System.IO.Compression;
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
            AppUpdateService.ValidateArchive(archive);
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
                WriteFile(src, "TalosLauncher.dll", "new code");
                WriteFile(src, "wwwroot/index.html", "new index");

                if (causeFailure)
                {
                    // The package's final rename will encounter a collision after moving the DLL.
                    Directory.CreateDirectory(Path.Combine(backup, "wwwroot"));
                    Assert.ThrowsAny<IOException>(() => AppUpdateService.ReplaceInstalledFiles(root, src, backup));
                    Assert.Equal("old code", File.ReadAllText(Path.Combine(root, "TalosLauncher.dll")));
                    Assert.Equal("old index", File.ReadAllText(Path.Combine(root, "wwwroot", "index.html")));
                    Assert.True(File.Exists(Path.Combine(root, "wwwroot", "assets", "old.js")));
                }
                else
                {
                    AppUpdateService.ReplaceInstalledFiles(root, src, backup);
                    Assert.Equal("new code", File.ReadAllText(Path.Combine(root, "TalosLauncher.dll")));
                    Assert.Equal("new index", File.ReadAllText(Path.Combine(root, "wwwroot", "index.html")));
                    Assert.False(File.Exists(Path.Combine(root, "wwwroot", "assets", "old.js")));
                }
                Assert.Equal("user resources", File.ReadAllText(Path.Combine(root, "load", "resources.dat")));
                Assert.Equal("user logs", File.ReadAllText(Path.Combine(root, "logs", "app.log")));
            }
            finally
            {
                Directory.Delete(directory, recursive: true);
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
    }
}
