using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Services;
using XelLauncher.Models;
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
            var directory = Path.Combine(TestDataDirectory.Root, "talos-app-update-" + Guid.NewGuid().ToString("N"));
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
            var root = Path.Combine(TestDataDirectory.Root, "talos-app-migration-" + Guid.NewGuid().ToString("N"));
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
            var root = Path.Combine(TestDataDirectory.Root, "talos-app-log-" + Guid.NewGuid().ToString("N"));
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

        [Fact]
        public void ResolveEndpointsPrioritizesMirrorsAndFallsBackToGitHub()
        {
            var mirrors = new[]
            {
                new AppUpdateService.UpdateMirrorEndpoint("m1", "M1", "", "https://m1.example/", true, true),
                new AppUpdateService.UpdateMirrorEndpoint("m2", "M2", "", "https://m2.example/", true, true),
                new AppUpdateService.UpdateMirrorEndpoint("m3", "M3", "", "https://m3.example/", false, true),
            };

            Assert.Equal(["m1", "m2", "direct"],
                AppUpdateService.ResolveEndpoints("auto", forApi: true, mirrors).Select(m => m.Id));
            Assert.Equal(["m1", "m2", "m3", "direct"],
                AppUpdateService.ResolveEndpoints("auto", forApi: false, mirrors).Select(m => m.Id));
            Assert.Equal(["m2", "m1", "m3", "direct"],
                AppUpdateService.ResolveEndpoints("m2", forApi: false, mirrors).Select(m => m.Id));
            Assert.Equal(["m3", "m1", "m2", "direct"],
                AppUpdateService.ResolveEndpoints("m3", forApi: false, mirrors).Select(m => m.Id));
            Assert.Equal(["m1", "m2", "direct"],
                AppUpdateService.ResolveEndpoints("m3", forApi: true, mirrors).Select(m => m.Id));
            Assert.Equal(["m2", "m1", "m3", "direct"],
                AppUpdateService.ResolveEndpoints("auto", forApi: false, mirrors, preferredMirrorId: "m2").Select(m => m.Id));
            Assert.Equal(["direct"],
                AppUpdateService.ResolveEndpoints("direct", forApi: false, mirrors).Select(m => m.Id));
            Assert.Equal(["m1", "m2", "direct"],
                AppUpdateService.ResolveEndpoints("unknown-mirror", forApi: true, mirrors).Select(m => m.Id));
        }

        [Fact]
        public async Task CheckAsyncPrioritizesMirrorsAndFallsBackToGitHub()
        {
            var mirrors = new[]
            {
                new AppUpdateService.UpdateMirrorEndpoint("m1", "Mirror 1", "", "https://m1.example/", true, true),
                new AppUpdateService.UpdateMirrorEndpoint("m2", "Mirror 2", "", "https://m2.example/", true, true),
                new AppUpdateService.UpdateMirrorEndpoint("m3", "Mirror 3", "", "https://m3.example/", true, true),
            };
            var releaseBody = ReleaseJson("v0.2.0");

            // Case 1: m1 502, m2 HTML 200 -> m3 succeeds without hitting GitHub directly.
            var calls = new List<string>();
            using var handler1 = new StubHttpMessageHandler((req, _) =>
            {
                calls.Add(req.RequestUri.Host);
                return Task.FromResult(req.RequestUri.Host switch
                {
                    "m1.example" => TextResponse(HttpStatusCode.BadGateway, "bad gateway"),
                    "m2.example" => TextResponse(HttpStatusCode.OK, "<html>rate limited</html>", "text/html"),
                    "m3.example" => TextResponse(HttpStatusCode.OK, releaseBody, "application/json"),
                    _ => throw new InvalidOperationException($"Unexpected host: {req.RequestUri.Host}")
                });
            });
            using var client1 = new HttpClient(handler1);
            var service1 = new AppUpdateService(Repository, "0.1.0", client1, mirrors, () => "auto");
            var info1 = await service1.CheckAsync();
            Assert.True(info1.Available);
            Assert.Equal("0.2.0", info1.LatestVersion);
            Assert.Equal("Mirror 3", info1.SourceName);
            Assert.Equal(["m1.example", "m2.example", "m3.example"], calls);

            // Case 2: all mirrors fail -> GitHub Direct succeeds.
            var calls2 = new List<string>();
            using var handler2 = new StubHttpMessageHandler((req, _) =>
            {
                calls2.Add(req.RequestUri.Host);
                return Task.FromResult(req.RequestUri.Host == "api.github.com"
                    ? TextResponse(HttpStatusCode.OK, releaseBody, "application/json")
                    : TextResponse(HttpStatusCode.ServiceUnavailable, "down"));
            });
            using var client2 = new HttpClient(handler2);
            var service2 = new AppUpdateService(Repository, "0.1.0", client2, mirrors, () => "auto");
            var info2 = await service2.CheckAsync();
            Assert.True(info2.Available);
            Assert.Equal("GitHub 直连", info2.SourceName);
            Assert.Equal(["m1.example", "m2.example", "m3.example", "api.github.com"], calls2);
        }

        [Fact]
        public async Task PrepareAsyncFallsBackAcrossMirrorsAndGitHubOnBadChecksumOrCorruptPackage()
        {
            var mirrors = new[]
            {
                new AppUpdateService.UpdateMirrorEndpoint("m1", "Mirror 1", "", "https://m1.example/", true, true),
                new AppUpdateService.UpdateMirrorEndpoint("m2", "Mirror 2", "", "https://m2.example/", true, true),
            };
            using var archiveStream = CreateArchiveWith();
            var validZip = archiveStream.ToArray();
            var corruptZip = new byte[validZip.Length];
            Array.Fill(corruptZip, (byte)0x55);
            var validHex = Convert.ToHexString(SHA256.HashData(validZip));
            var validChecksum = $"{validHex}  {Package}\n";
            var releaseBody = ReleaseJson("v0.2.0", packageSize: validZip.Length, checksumSize: Encoding.UTF8.GetByteCount(validChecksum));

            var stageRoot = Path.Combine(TestDataDirectory.Root, "talos-mirror-stage-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(stageRoot);
            var calls = new List<string>();
            try
            {
                using var handler = new StubHttpMessageHandler((req, _) =>
                {
                    var uri = req.RequestUri;
                    calls.Add($"{uri.Host}{uri.AbsolutePath}");

                    if (uri.Host == "m1.example" && uri.AbsolutePath.Contains("api.github.com"))
                        return Task.FromResult(TextResponse(HttpStatusCode.OK, releaseBody, "application/json"));
                    if (uri.Host == "m1.example" && uri.AbsolutePath.EndsWith(".sha256", StringComparison.Ordinal))
                        return Task.FromResult(TextResponse(HttpStatusCode.OK, "<html>invalid checksum</html>", "text/html"));
                    if (uri.Host == "m2.example" && uri.AbsolutePath.EndsWith(".sha256", StringComparison.Ordinal))
                        return Task.FromResult(TextResponse(HttpStatusCode.OK, validChecksum));
                    if (uri.Host == "m2.example" && uri.AbsolutePath.EndsWith(".zip", StringComparison.Ordinal))
                        return Task.FromResult(BytesResponse(HttpStatusCode.OK, corruptZip));
                    if (uri.Host == "m1.example" && uri.AbsolutePath.EndsWith(".zip", StringComparison.Ordinal))
                        return Task.FromResult(BytesResponse(HttpStatusCode.BadGateway, []));
                    if (uri.Host == "github.com" && uri.AbsolutePath.EndsWith(".zip", StringComparison.Ordinal))
                    {
                        var redirect = new HttpResponseMessage(HttpStatusCode.Found);
                        redirect.Headers.Location = new Uri($"https://release-assets.githubusercontent.com/{Package}");
                        return Task.FromResult(redirect);
                    }
                    if (uri.Host == "release-assets.githubusercontent.com")
                        return Task.FromResult(BytesResponse(HttpStatusCode.OK, validZip));

                    throw new InvalidOperationException($"Unexpected request: {uri}");
                });
                using var client = new HttpClient(handler);
                var service = new AppUpdateService(
                    Repository,
                    "0.1.0",
                    client,
                    mirrors,
                    () => "auto",
                    () => ("stage1", Path.Combine(stageRoot, "stage1")));
                Directory.CreateDirectory(Path.Combine(stageRoot, "stage1"));

                var prepared = await service.PrepareAsync();
                Assert.True(prepared.Available);
                Assert.Equal("0.2.0", prepared.LatestVersion);
                Assert.Equal("GitHub 直连", prepared.SourceName);
                Assert.True(File.Exists(Path.Combine(stageRoot, "stage1", "update.zip")));
                Assert.Equal(validZip, File.ReadAllBytes(Path.Combine(stageRoot, "stage1", "update.zip")));
                Assert.Contains("m1.example/https://github.com/Owner/TalosLauncher/releases/download/v0.2.0/" + Package + ".sha256", calls);
                Assert.Contains("m2.example/https://github.com/Owner/TalosLauncher/releases/download/v0.2.0/" + Package + ".sha256", calls);
                Assert.Contains("m2.example/https://github.com/Owner/TalosLauncher/releases/download/v0.2.0/" + Package, calls);
                Assert.Contains("release-assets.githubusercontent.com/" + Package, calls);
            }
            finally
            {
                Directory.Delete(stageRoot, recursive: true);
            }
        }

        [Fact]
        public async Task RejectsUntrustedMirrorRedirectAndFallsBack()
        {
            var mirrors = new[]
            {
                new AppUpdateService.UpdateMirrorEndpoint("m1", "Mirror 1", "", "https://m1.example/", true, true),
                new AppUpdateService.UpdateMirrorEndpoint("m2", "Mirror 2", "", "https://m2.example/", true, true),
            };
            var releaseBody = ReleaseJson("v0.2.0");
            var calls = new List<string>();

            using var handler = new StubHttpMessageHandler((req, _) =>
            {
                calls.Add(req.RequestUri.Host);
                if (req.RequestUri.Host == "m1.example")
                {
                    var redirect = new HttpResponseMessage(HttpStatusCode.MovedPermanently);
                    redirect.Headers.Location = new Uri("https://untrusted.example.com/payload.json");
                    return Task.FromResult(redirect);
                }
                if (req.RequestUri.Host == "m2.example")
                    return Task.FromResult(TextResponse(HttpStatusCode.OK, releaseBody, "application/json"));
                throw new InvalidOperationException($"Unexpected host: {req.RequestUri.Host}");
            });
            using var client = new HttpClient(handler);
            var service = new AppUpdateService(Repository, "0.1.0", client, mirrors, () => "auto");

            var info = await service.CheckAsync();
            Assert.Equal("Mirror 2", info.SourceName);
            Assert.Equal(["m1.example", "m2.example"], calls);
        }

        [Fact]
        public async Task DirectModeSkipsMirrors()
        {
            var mirrors = new[]
            {
                new AppUpdateService.UpdateMirrorEndpoint("m1", "Mirror 1", "", "https://m1.example/", true, true),
            };
            var calls = new List<string>();
            using var handler = new StubHttpMessageHandler((req, _) =>
            {
                calls.Add(req.RequestUri.Host);
                return Task.FromResult(TextResponse(HttpStatusCode.OK, ReleaseJson("v0.2.0"), "application/json"));
            });
            using var client = new HttpClient(handler);
            var service = new AppUpdateService(Repository, "0.1.0", client, mirrors, () => "direct");

            var info = await service.CheckAsync();
            Assert.Equal("GitHub 直连", info.SourceName);
            Assert.Equal(["api.github.com"], calls);
        }

        [Fact]
        public void SettingsServiceExposesUpdateMirrorOptionsAndNormalizesInvalidMode()
        {
            var settings = SettingsService.GetSettings(
                isElevated: false,
                new AppConfig(),
                new TalosUiPreferencesData { UpdateMirror = "invalid-id" });

            Assert.Equal("auto", settings.UpdateMirror);
            Assert.NotEmpty(settings.UpdateMirrors);
            Assert.Equal("auto", settings.UpdateMirrors[0].Id);
            Assert.Equal("direct", settings.UpdateMirrors[^1].Id);
            Assert.Contains(settings.UpdateMirrors, m => m.Id == "edgeone");
            Assert.Contains(settings.UpdateMirrors, m => m.Id == "wget-la");
        }

        private static string ReleaseJson(
            string tag,
            bool preRelease = false,
            string owner = "Owner",
            long packageSize = 1024,
            long checksumSize = 102)
        {
            var basePath = $"https://github.com/{owner}/TalosLauncher/releases/download/{tag}";
            return JsonSerializer.Serialize(new
            {
                tag_name = tag,
                draft = false,
                prerelease = preRelease,
                assets = new[]
                {
                    new { name = Package, browser_download_url = $"{basePath}/{Package}", size = packageSize },
                    new { name = $"{Package}.sha256", browser_download_url = $"{basePath}/{Package}.sha256", size = checksumSize }
                }
            });
        }

        private static HttpResponseMessage TextResponse(HttpStatusCode status, string body, string mediaType = "text/plain") =>
            new(status) { Content = new StringContent(body, Encoding.UTF8, mediaType) };

        private static HttpResponseMessage BytesResponse(HttpStatusCode status, byte[] bytes)
        {
            var content = new ByteArrayContent(bytes);
            content.Headers.ContentLength = bytes.Length;
            return new HttpResponseMessage(status) { Content = content };
        }

        private sealed class StubHttpMessageHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> handler)
            : HttpMessageHandler
        {
            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
                handler(request, cancellationToken);
        }

        private static MemoryStream CreateArchiveWith(string extraEntry = null)
        {
            var buffer = new MemoryStream();
            using (var archive = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
            {
                foreach (var name in new[]
                {
                    "TalosLauncher.exe", "TalosLauncher.dll", "TalosLauncher.Core.dll", "LauncherKit.Core.dll",
                    "TalosLauncher.deps.json", "TalosLauncher.runtimeconfig.json", "wwwroot/index.html", extraEntry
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
