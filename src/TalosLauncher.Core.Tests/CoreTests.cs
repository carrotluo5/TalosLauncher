using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Hi3Helper.Hypergryph.Core.Management;
using Hi3Helper.Plugin.Core.Management;
using LauncherKit.Core.WebView;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats.Png;
using SixLabors.ImageSharp.Formats.Webp;
using SixLabors.ImageSharp.PixelFormats;
using SkiaSharp;
using TalosLauncher.Core.Models;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;
using XelLauncher.Models;
using Xunit;

namespace TalosLauncher.Core.Tests
{
    public class CoreTests
    {
        [Fact]
        public void DefaultConfigDirectory_IsTalosLauncher()
        {
            var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            Assert.Equal(Path.Combine(localAppData, "TalosLauncher"), TestDataDirectory.ProductConfigDir);
        }

        [Fact]
        public void ModuleInitializer_IsolatesConfigAndLegacyDataInTestDirectory()
        {
            var expected = Path.Combine(TestDataDirectory.Root, "TalosLauncher");
            Assert.Equal(expected, LauncherPaths.DefaultConfigDir);
            Assert.Equal(expected, ConfigHelper.ConfigDir, ignoreCase: true);
            Assert.Equal(Path.Combine(expected, "config.json"), ConfigHelper.ConfigFile, ignoreCase: true);
            Assert.Equal(Path.Combine(expected, "talos-ui.json"), LauncherPaths.TalosUiPrefsFile);
            Assert.Equal(Path.Combine(TestDataDirectory.Root, "XelLauncher"), LauncherPaths.LegacyXelConfigDir);
            Assert.Equal(Path.Combine(TestDataDirectory.Root, "logs"), LauncherPaths.LogsDir);
        }

        [Fact]
        public void Localizer_ResolvesDistinctZhCnAndEnUsStrings()
        {
            CoreBootstrap.Initialize("zh-CN");
            var zhLoading = Localizer.GetRequiredString("App.Game.Loading");
            var zhStart = Localizer.GetRequiredString("App.Game.Start");

            CoreBootstrap.SetLanguage("en-US");
            var enLoading = Localizer.GetRequiredString("App.Game.Loading");
            var enStart = Localizer.GetRequiredString("App.Game.Start");

            // Restore default
            CoreBootstrap.SetLanguage("zh-CN");

            Assert.False(string.IsNullOrWhiteSpace(zhLoading));
            Assert.False(string.IsNullOrWhiteSpace(enLoading));
            Assert.False(string.IsNullOrWhiteSpace(zhStart));
            Assert.False(string.IsNullOrWhiteSpace(enStart));
            Assert.NotEqual(zhStart, enStart);
        }

        [Fact]
        public void GameChannelCatalog_CreatesAllManagedPresetsIncludingGooglePlay()
        {
            var channels = GameChannelCatalog.Channels;
            Assert.True(channels.Count >= 6);

            foreach (var channel in channels.Where(c => c.SupportsGameManagement && c.IsAvailable))
            {
                var preset = GameChannelCatalog.CreatePreset(channel.IconName);
                try
                {
                    Assert.NotNull(preset);
                    Assert.NotNull(preset.GameManager);
                }
                finally
                {
                    preset.Dispose();
                }
            }
        }

        [Fact]
        public void HgGameMaintenance_ReflectedMethodsExistOnHgGameManager()
        {
            var type = typeof(HgGameMaintenance);
            var initField = type.GetField("InitAsyncInnerMethod", BindingFlags.NonPublic | BindingFlags.Static);
            var baseUrlField = type.GetField("GetFullResourceBaseUrlMethod", BindingFlags.NonPublic | BindingFlags.Static);

            Assert.NotNull(initField?.GetValue(null));
            Assert.NotNull(baseUrlField?.GetValue(null));
        }

        [Fact]
        public void ServerPayloadUpdater_ExposesAllSixOfficialProfiles()
        {
            var profiles = ServerPayloadUpdater.Profiles;
            Assert.Equal(6, profiles.Count);
            Assert.Contains(profiles, p => p.IconName == "Arknights");
            Assert.Contains(profiles, p => p.IconName == "BiliArknights");
            Assert.Contains(profiles, p => p.IconName == "Endfield");
            Assert.Contains(profiles, p => p.IconName == "BiliEndfield");
            Assert.Contains(profiles, p => p.IconName == "GlobalEndfield");
            Assert.Contains(profiles, p => p.IconName == "PlayEndfield");
        }

        [Fact]
        public void XelMigrationService_DetectsLegacyInstallationWithoutMutatingIt()
        {
            var legacyCfg = Path.Combine(TestDataDirectory.Root, "XelLauncher", "config.json");
            const string legacy = """{"Games":[{"IconName":"Arknights"}]}""";
            Directory.CreateDirectory(Path.GetDirectoryName(legacyCfg));
            File.WriteAllText(legacyCfg, legacy);
            try
            {
                var beforeWrite = File.GetLastWriteTimeUtc(legacyCfg);
                var detection = XelMigrationService.DetectLegacyInstallation(new TalosUiPreferencesData(), () => "");

                Assert.True(detection.ConfigExists);
                Assert.Equal(legacyCfg, detection.ConfigPath);
                Assert.Equal(1, detection.ConfiguredGamesCount);
                Assert.True(detection.ShouldPromptImport);
                Assert.Equal(legacy, File.ReadAllText(legacyCfg));
                Assert.Equal(beforeWrite, File.GetLastWriteTimeUtc(legacyCfg));
            }
            finally
            {
                File.Delete(legacyCfg);
            }
        }

        [Fact]
        public void DashboardService_ParsesArknightsAndEndfieldMetrics()
        {
            CoreBootstrap.Initialize("zh-CN");
            var sanityLabel = Localizer.GetRequiredString("App.Game.Dashboard.Sanity");

            var endfieldDto = new GameDashboardDto();
            var endfieldRaw =
                $"管理员 Lv.58\n{sanityLabel} 176/200     每日 80/100     每周 4/5     协议 46/60     权限 8/10";
            DashboardService.ParseDashboardText(endfieldRaw, isEndfield: true, endfieldDto);

            Assert.True(endfieldDto.HasData);
            Assert.Equal("管理员", endfieldDto.PlayerName);
            Assert.Equal("Lv.58", endfieldDto.PlayerLevel);
            Assert.Equal(5, endfieldDto.Metrics.Count);
            Assert.Equal(
                new[] { "sanity", "endfield-daily", "endfield-weekly", "endfield-protocol", "endfield-authority" },
                endfieldDto.Metrics.Select(m => m.IconName).ToArray());
            Assert.NotNull(endfieldDto.Metrics[0].RatioPercent);
            Assert.Equal(88.0, endfieldDto.Metrics[0].RatioPercent!.Value, precision: 2);

            var arknightsDto = new GameDashboardDto();
            var arknightsRaw =
                $"Dr.Talos Lv.120\n{sanityLabel} 122/135     公招 4/4     每日 100/100     每周 850/1000     剿灭 1800/1800     保全 2/2";
            DashboardService.ParseDashboardText(arknightsRaw, isEndfield: false, arknightsDto);

            Assert.True(arknightsDto.HasData);
            Assert.Equal("Dr.Talos", arknightsDto.PlayerName);
            Assert.Equal("Lv.120", arknightsDto.PlayerLevel);
            Assert.Equal(6, arknightsDto.Metrics.Count);
            Assert.Equal(
                new[] { "sanity", "recruit", "daily", "weekly", "annihilation", "security" },
                arknightsDto.Metrics.Select(m => m.IconName).ToArray());
            Assert.NotNull(arknightsDto.Metrics[4].RatioPercent);
            Assert.Equal(100.0, arknightsDto.Metrics[4].RatioPercent!.Value, precision: 2);
        }

        [Fact]
        public void SignService_ManagesAndMasksTokensCleanly()
        {
            Assert.Equal("abcdef...7890", SignService.MaskToken("abcdef1234567890"));
            Assert.Equal("sh***", SignService.MaskToken("short"));
            Assert.Equal("", SignService.MaskToken("   "));

            var cfg = new AppConfig();
            var split = SkylandService.SplitTokens("token_alpha_12345,token_beta_67890\ntoken_gamma_11111;token_beta_67890");
            SignTokenStorage.SetTokens(cfg, SignProviderSpec.Skyland, split);

            var decrypted = SignTokenStorage.GetTokens(cfg, SignProviderSpec.Skyland);
            Assert.Equal(3, decrypted.Count);
            Assert.Contains("token_alpha_12345", decrypted);
            Assert.Contains("token_beta_67890", decrypted);
            Assert.Contains("token_gamma_11111", decrypted);
            Assert.False(string.IsNullOrWhiteSpace(cfg.SkylandTokensEncrypted));
            Assert.Empty(cfg.SkylandTokens);

            var skportSplit = SkportService.SplitTokens("sp_alpha_12345,sp_beta_67890;sp_alpha_12345");
            SignTokenStorage.SetTokens(cfg, SignProviderSpec.Skport, skportSplit);
            var skportDecrypted = SignTokenStorage.GetTokens(cfg, SignProviderSpec.Skport);
            Assert.Equal(2, skportDecrypted.Count);
            Assert.Contains("sp_alpha_12345", skportDecrypted);
            Assert.Contains("sp_beta_67890", skportDecrypted);
            Assert.False(string.IsNullOrWhiteSpace(cfg.SkportTokensEncrypted));
            Assert.Empty(cfg.SkportTokens);
        }

        [Fact]
        public void GameCatalogService_InsertsReAddedChannelInCanonicalOrder()
        {
            var available = GameChannelCatalog.Channels
                .Where(c => c.IsAvailable && c.ShowByDefault)
                .Select(c => c.IconName)
                .ToList();
            Assert.True(available.Count >= 3);

            var existing = new[] { available[0], available[2] };
            Assert.Equal(1, GameCatalogService.ComputeCanonicalInsertIndex(existing, available[1]));
            Assert.Equal(2, GameCatalogService.ComputeCanonicalInsertIndex(existing, available[^1]));
            Assert.Equal(0, GameCatalogService.ComputeCanonicalInsertIndex(new[] { available[1], available[2] }, available[0]));
        }

        [Fact]
        public unsafe void SharedStatic_KeepsRegisteredApiExportDelegatesRootedAcrossGc()
        {
            void* setLoggerPtr = null;
            fixed (char* name = "SetLoggerCallback")
            {
                Assert.Equal(0, Hi3Helper.Plugin.Core.SharedStatic.TryGetApiExportPointer(name, &setLoggerPtr));
            }
            Assert.True(setLoggerPtr != null);

            for (var i = 0; i < 3; i++)
            {
                GC.Collect(GC.MaxGeneration, GCCollectionMode.Forced, blocking: true, compacting: true);
                GC.WaitForPendingFinalizers();
            }

            var delegatesField = typeof(Hi3Helper.Plugin.Core.SharedStatic).GetField(
                "RegisteredApiExportDelegates",
                BindingFlags.NonPublic | BindingFlags.Static);
            var rooted = Assert.IsAssignableFrom<System.Collections.IDictionary>(delegatesField?.GetValue(null));
            Assert.True(rooted.Contains("SetLoggerCallback"));
            Assert.True(rooted.Contains("SetDnsResolverCallback"));

            // Directly invoke the raw unmanaged function pointer after full GC cycles (previously triggered CallbackOnCollectedDelegate).
            ((delegate* unmanaged[Cdecl]<nint, void>)setLoggerPtr)(nint.Zero);

            // Reset PluginDiagnostics._initialized so Initialize() genuinely executes the native registration path post-GC.
            var initializedField = typeof(Hi3Helper.Hypergryph.Shared.PluginDiagnostics).GetField(
                "_initialized",
                BindingFlags.NonPublic | BindingFlags.Static);
            Assert.NotNull(initializedField);
            initializedField!.SetValue(null, false);

            Hi3Helper.Hypergryph.Shared.PluginDiagnostics.Initialize();
        }

        [Fact]
        public void GameLifecycleService_ClearDownloadCacheRemovesPluginDownloadsAndLegacyDiffs()
        {
            var tempRoot = Path.Combine(TestDataDirectory.Root, "talos-cache-test-" + Guid.NewGuid().ToString("N"));
            var pluginDownloads = Path.Combine(tempRoot, "_Hi3_Hg", "downloads");
            var pluginDeltaTemp = Path.Combine(tempRoot, "_Hi3_Hg", "delta-temp");
            var pluginApplyStage = Path.Combine(tempRoot, "_Hi3_Hg", "apply-stage");
            var legacyDiffs = Path.Combine(tempRoot, "Diffs");
            var gameExe = Path.Combine(tempRoot, "Endfield.exe");

            Directory.CreateDirectory(pluginDownloads);
            Directory.CreateDirectory(pluginDeltaTemp);
            Directory.CreateDirectory(pluginApplyStage);
            Directory.CreateDirectory(legacyDiffs);
            File.WriteAllText(Path.Combine(pluginDownloads, "chunk.tmp"), "partial");
            File.WriteAllText(Path.Combine(legacyDiffs, "old.tmp"), "old");
            File.WriteAllText(gameExe, "keep");

            try
            {
                Assert.True(LinkedClientOperationCoordinator.TryAcquirePaths([tempRoot], out var maintenance));
                using (maintenance)
                {
                    Assert.Throws<InvalidOperationException>(() =>
                        GameLifecycleService.ClearDownloadCacheForPath(tempRoot + Path.DirectorySeparatorChar));
                    Assert.True(File.Exists(Path.Combine(pluginDownloads, "chunk.tmp")));
                }

                var deletedFirst = GameLifecycleService.ClearDownloadCacheForPath(tempRoot);
                Assert.True(deletedFirst);
                Assert.False(Directory.Exists(pluginDownloads));
                Assert.False(Directory.Exists(pluginDeltaTemp));
                Assert.False(Directory.Exists(pluginApplyStage));
                Assert.False(Directory.Exists(legacyDiffs));
                Assert.True(File.Exists(gameExe));

                var deletedSecond = GameLifecycleService.ClearDownloadCacheForPath(tempRoot);
                Assert.False(deletedSecond);
            }
            finally
            {
                if (Directory.Exists(tempRoot))
                {
                    Directory.Delete(tempRoot, recursive: true);
                }
            }
        }

        [Fact]
        public void GameLifecycleService_ResetPreloadCompletionForEveryChannelSharingTheInstall()
        {
            var installPath = Path.Combine(TestDataDirectory.Root, "talos-test-install");
            var official = new CachedGameStatus
            {
                InstallPath = installPath,
                HasPreload = true,
                PreloadCompleted = true,
                PreloadVersion = "1.2.3"
            };
            var shared = new CachedGameStatus
            {
                InstallPath = installPath + Path.DirectorySeparatorChar,
                HasPreload = true,
                PreloadCompleted = true,
                PreloadVersion = "1.2.3"
            };
            var independent = new CachedGameStatus
            {
                InstallPath = installPath + "-independent",
                HasPreload = true,
                PreloadCompleted = true,
                PreloadVersion = "1.2.3"
            };

            GameLifecycleService.ResetPreloadCompletion([official, shared, independent], installPath);

            Assert.False(official.PreloadCompleted);
            Assert.False(shared.PreloadCompleted);
            Assert.True(official.HasPreload);
            Assert.Equal("1.2.3", official.PreloadVersion);
            Assert.True(independent.PreloadCompleted);
        }

        [Fact]
        public void ActiveGameUpdate_ClosesThePauseWindowWhenTheTaskFinishes()
        {
            var installPath = Path.Combine(TestDataDirectory.Root, "talos-test-install");
            var finished = new ActiveGameUpdate("Endfield", "Endfield", installPath, null);
            finished.Report(InstallProgressState.Download, 50, 100);
            Assert.True(finished.CanPause);
            Assert.False(finished.Finish());
            Assert.False(finished.Cancel());

            var paused = new ActiveGameUpdate("Endfield", "Endfield", installPath, null);
            paused.Report(InstallProgressState.Download, 50, 100);
            Assert.True(paused.Cancel());
            Assert.True(paused.Finish());
            Assert.False(paused.CanPause);
            Assert.False(paused.Cancel());
        }

        [Fact]
        public void ImageSharpCompatShim_DecodesEncodesPngWebpAndComputesPixelRows()
        {
            var tempRoot = Path.Combine(TestDataDirectory.Root, "talos-img-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempRoot);
            var srcPng = Path.Combine(tempRoot, "src.png");
            var outPng = Path.Combine(tempRoot, "out.png");
            var outWebp = Path.Combine(tempRoot, "out.webp");

            try
            {
                const int width = 4;
                const int height = 3;
                var info = new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Unpremul);
                using (var bitmap = new SKBitmap(info))
                {
                    var expected = new byte[width * height * 4];
                    for (var y = 0; y < height; y++)
                    {
                        for (var x = 0; x < width; x++)
                        {
                            var idx = (y * width + x) * 4;
                            var pixel = (x, y) switch
                            {
                                (0, 0) => (R: (byte)255, G: (byte)20, B: (byte)40, A: (byte)255),
                                (1, 0) => (R: (byte)10, G: (byte)128, B: (byte)240, A: (byte)180),
                                (2, 1) => (R: (byte)0, G: (byte)0, B: (byte)0, A: (byte)0),
                                _ => (R: (byte)(40 + x * 30), G: (byte)(80 + y * 40), B: (byte)200, A: (byte)220)
                            };
                            expected[idx] = pixel.R;
                            expected[idx + 1] = pixel.G;
                            expected[idx + 2] = pixel.B;
                            expected[idx + 3] = pixel.A;
                        }
                    }

                    Marshal.Copy(expected, 0, bitmap.GetPixels(), expected.Length);
                    using var encodedSrc = bitmap.Encode(SKEncodedImageFormat.Png, 100);
                    Assert.NotNull(encodedSrc);
                    using var fs = File.Create(srcPng);
                    encodedSrc!.SaveTo(fs);
                }

                using (var loaded = Image.Load(srcPng))
                {
                    using (var pngStream = File.Create(outPng))
                    {
                        loaded.Save(pngStream, new PngEncoder());
                    }

                    using (var webpStream = File.Create(outWebp))
                    {
                        loaded.Save(webpStream, new WebpEncoder { Quality = 90 });
                    }
                }

                var pngBytes = File.ReadAllBytes(outPng);
                Assert.True(pngBytes.Length > 8);
                Assert.Equal(new byte[] { 0x89, 0x50, 0x4E, 0x47 }, pngBytes[..4]);

                var webpBytes = File.ReadAllBytes(outWebp);
                Assert.True(webpBytes.Length > 12);
                Assert.Equal("RIFF"u8.ToArray(), webpBytes[..4]);
                Assert.Equal("WEBP"u8.ToArray(), webpBytes[8..12]);

                static byte[] ReadAllRgbaBytes(string path, out int w, out int h)
                {
                    using var img = Image.Load<Rgba32>(path);
                    w = img.Width;
                    h = img.Height;
                    using var ms = new MemoryStream();
                    img.ProcessPixelRows(accessor =>
                    {
                        Assert.Equal(img.Height, accessor.Height);
                        for (var y = 0; y < accessor.Height; y++)
                        {
                            ms.Write(MemoryMarshal.AsBytes(accessor.GetRowSpan(y)));
                        }
                    });
                    return ms.ToArray();
                }

                var srcPixels = ReadAllRgbaBytes(srcPng, out var srcW, out var srcH);
                var outPngPixels = ReadAllRgbaBytes(outPng, out var pngW, out var pngH);
                Assert.Equal((width, height), (srcW, srcH));
                Assert.Equal((width, height), (pngW, pngH));
                Assert.Equal(srcPixels, outPngPixels);

                var outWebpPixels = ReadAllRgbaBytes(outWebp, out var webpW, out var webpH);
                Assert.Equal((width, height), (webpW, webpH));
                Assert.Equal(width * height * 4, outWebpPixels.Length);
            }
            finally
            {
                if (Directory.Exists(tempRoot))
                {
                    Directory.Delete(tempRoot, recursive: true);
                }
            }
        }

        [Fact]
        public void TalosUiPreferences_MigratesLegacyDefaultElevationToEnabledAndRespectsExplicitOptOut()
        {
            var legacy = new TalosUiPreferencesData
            {
                RequireAdminOnStartup = false,
                StartupElevationSchemaVersion = 0
            };

            Assert.True(TalosUiPreferences.ApplyMigrations(legacy));
            Assert.True(legacy.RequireAdminOnStartup);
            Assert.Equal(TalosUiPreferences.CurrentStartupElevationSchemaVersion, legacy.StartupElevationSchemaVersion);

            var explicitOptOut = new TalosUiPreferencesData
            {
                RequireAdminOnStartup = false,
                StartupElevationSchemaVersion = TalosUiPreferences.CurrentStartupElevationSchemaVersion
            };

            Assert.False(TalosUiPreferences.ApplyMigrations(explicitOptOut));
            Assert.False(explicitOptOut.RequireAdminOnStartup);
        }

        [Fact]
        public void GameLifecycleService_RequiresElevationForEndfieldDecoyParentChannelsOnly()
        {
            foreach (var channel in new[] { "Endfield", "BiliEndfield", "GlobalEndfield", "PlayEndfield" })
            {
                var ex = Assert.Throws<InvalidOperationException>(() =>
                    GameLifecycleService.EnsureElevationForLaunch(channel, isElevated: false));
                Assert.Contains("管理员权限", ex.Message);

                GameLifecycleService.EnsureElevationForLaunch(channel, isElevated: true);
            }

            GameLifecycleService.EnsureElevationForLaunch("SteamEndfield", isElevated: false);
            GameLifecycleService.EnsureElevationForLaunch("Arknights", isElevated: false);
            GameLifecycleService.EnsureElevationForLaunch("BiliArknights", isElevated: false);
        }

        [Fact]
        public async Task GameStop_RejectsSharedPeerAndLeavesSameNamedProcessAtAnotherPathRunning()
        {
            var temp = Path.Combine(TestDataDirectory.Root, "talos-stop-" + Guid.NewGuid().ToString("N"));
            var targetPath = Path.Combine(temp, "target");
            var otherPath = Path.Combine(temp, "other");
            var official = GameChannelCatalog.Get("Arknights");
            var bili = GameChannelCatalog.Get("BiliArknights");
            try
            {
                using var target = StartGameProcessFixture(targetPath);
                using var other = StartGameProcessFixture(otherPath);
                try
                {
                    var cfg = new AppConfig
                    {
                        Games = new()
                        {
                            new() { IconName = official.IconName, RootPath = targetPath },
                            new() { IconName = bili.IconName, RootPath = targetPath }
                        }
                    };
                    GameLauncher.TrackLaunchedGame(targetPath, false, official.IconName, target);
                    Assert.True(GameStatusService.IsStopTarget(cfg, official, targetPath, targetPath, target, verifySharedBase: true));
                    Assert.False(GameStatusService.IsStopTarget(cfg, bili, targetPath, targetPath, target, verifySharedBase: true));
                    await Assert.ThrowsAsync<InvalidOperationException>(() =>
                        GameLauncher.StopGameProcessAsync(targetPath, false, other));
                    using var resolved = GameLauncher.FindRunningGameProcess(targetPath, isEndfield: false);
                    Assert.NotNull(resolved);
                    Assert.Equal(target.Id, resolved.Id);
                    Assert.True(await GameLauncher.StopGameProcessAsync(targetPath, false, resolved));
                    Assert.True(target.HasExited);
                    Assert.False(other.HasExited);
                    Assert.False(await GameLauncher.StopGameProcessAsync(targetPath, false, resolved));
                    Assert.False(GameLauncher.IsGameRunningFromDirectory(targetPath, isEndfield: false));
                }
                finally
                {
                    foreach (var fixture in new[] { target, other })
                    {
                        if (!fixture.HasExited) fixture.Kill();
                        Assert.True(fixture.WaitForExit(5000), "The game process fixture did not exit.");
                    }
                }
            }
            finally
            {
                // Windows can briefly keep the executable mapped even after the
                // process has signalled exit. Retry only this fixture's directory.
                for (var attempt = 0; Directory.Exists(temp); attempt++)
                {
                    try
                    {
                        Directory.Delete(temp, recursive: true);
                        break;
                    }
                    catch (Exception ex) when (attempt < 6 && ex is IOException or UnauthorizedAccessException)
                    {
                        await Task.Delay(25 << attempt);
                    }
                }
            }
        }

        private static Process StartGameProcessFixture(string directory)
        {
            Directory.CreateDirectory(directory);
            var path = Path.Combine(directory, "Arknights.exe");
            File.Copy(Path.Combine(Environment.SystemDirectory, "cmd.exe"), path);
            return Process.Start(new ProcessStartInfo(path, "/d /q")
            {
                WorkingDirectory = directory,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            }) ?? throw new InvalidOperationException("Could not start a test process.");
        }

        [Fact]
        public void ServerPayloadService_ShouldPromptOnboardingRespectsMigrationDismissalAndExistingPayloads()
        {
            var emptyOnline = new[]
            {
                new ServerPayloadInfoDto { IconName = "Endfield", SupportsOnlineUpdate = true, DirectoryExists = false },
                new ServerPayloadInfoDto { IconName = "SteamEndfield", SupportsOnlineUpdate = false, DirectoryExists = false }
            };
            var partialReady = new[]
            {
                new ServerPayloadInfoDto { IconName = "Endfield", SupportsOnlineUpdate = true, DirectoryExists = true },
                new ServerPayloadInfoDto { IconName = "BiliEndfield", SupportsOnlineUpdate = true, DirectoryExists = false }
            };

            Assert.True(ServerPayloadService.ShouldPromptOnboarding(emptyOnline, dismissed: false, migrationPromptPending: false));
            Assert.False(ServerPayloadService.ShouldPromptOnboarding(emptyOnline, dismissed: true, migrationPromptPending: false));
            Assert.False(ServerPayloadService.ShouldPromptOnboarding(emptyOnline, dismissed: false, migrationPromptPending: true));
            Assert.False(ServerPayloadService.ShouldPromptOnboarding(partialReady, dismissed: false, migrationPromptPending: false));
        }

        [Fact]
        public void GameLifecycleService_BlocksSharedRootSwitchWhenTargetPayloadMissing()
        {
            var officialBase = GameChannelCatalog.Get("Endfield");
            var bilibiliTarget = GameChannelCatalog.Get("BiliEndfield");
            var steamTarget = GameChannelCatalog.Get("SteamEndfield");

            var sharedBili = new SharedRootResolution
            {
                Mode = SharedRootMode.Shared,
                GameId = "Endfield",
                RootPath = Path.Combine(TestDataDirectory.Root, "Games", "Endfield"),
                Base = officialBase,
                Target = bilibiliTarget
            };

            var biliMissing = Assert.Throws<MissingServerPayloadException>(() =>
                GameLifecycleService.EnsurePayloadReadyForSwitch(
                    sharedBili,
                    "BiliEndfield",
                    skipPayloadSwitch: false,
                    hasPayloadFiles: false,
                    supportsOnlineUpdate: true,
                    payloadDirectoryName: "EndBilibili",
                    targetLabel: "明日方舟：终末地（B服）"));
            Assert.Equal("BiliEndfield", biliMissing.IconName);
            Assert.Equal("EndBilibili", biliMissing.PayloadDirectoryName);
            Assert.True(biliMissing.SupportsOnlineUpdate);

            var sharedSteam = new SharedRootResolution
            {
                Mode = SharedRootMode.Shared,
                GameId = "Endfield",
                RootPath = Path.Combine(TestDataDirectory.Root, "Games", "Endfield"),
                Base = officialBase,
                Target = steamTarget
            };

            var steamMissing = Assert.Throws<MissingServerPayloadException>(() =>
                GameLifecycleService.EnsurePayloadReadyForSwitch(
                    sharedSteam,
                    "SteamEndfield",
                    skipPayloadSwitch: false,
                    hasPayloadFiles: false,
                    supportsOnlineUpdate: false,
                    payloadDirectoryName: "EndSteam",
                    targetLabel: "明日方舟：终末地（Steam）"));
            Assert.Equal("SteamEndfield", steamMissing.IconName);
            Assert.Equal("EndSteam", steamMissing.PayloadDirectoryName);
            Assert.False(steamMissing.SupportsOnlineUpdate);
        }

        [Fact]
        public void GameLifecycleService_AllowsIndependentOrBaseChannelLaunchWithoutPayloads()
        {
            var official = GameChannelCatalog.Get("Endfield");
            var bilibili = GameChannelCatalog.Get("BiliEndfield");

            var independent = new SharedRootResolution
            {
                Mode = SharedRootMode.Independent,
                GameId = "Endfield",
                RootPath = Path.Combine(TestDataDirectory.Root, "Games", "EndfieldBili"),
                Target = bilibili
            };
            GameLifecycleService.EnsurePayloadReadyForSwitch(
                independent, "BiliEndfield", skipPayloadSwitch: false, hasPayloadFiles: false,
                supportsOnlineUpdate: true, payloadDirectoryName: "EndBilibili", targetLabel: "B服");

            var sameBase = new SharedRootResolution
            {
                Mode = SharedRootMode.Shared,
                GameId = "Endfield",
                RootPath = Path.Combine(TestDataDirectory.Root, "Games", "Endfield"),
                Base = official,
                Target = official
            };
            GameLifecycleService.EnsurePayloadReadyForSwitch(
                sameBase, "Endfield", skipPayloadSwitch: false, hasPayloadFiles: false,
                supportsOnlineUpdate: true, payloadDirectoryName: "EndOfficial", targetLabel: "官服");

            var skippedShared = new SharedRootResolution
            {
                Mode = SharedRootMode.Shared,
                GameId = "Endfield",
                RootPath = Path.Combine(TestDataDirectory.Root, "Games", "Endfield"),
                Base = official,
                Target = bilibili
            };
            GameLifecycleService.EnsurePayloadReadyForSwitch(
                skippedShared, "BiliEndfield", skipPayloadSwitch: true, hasPayloadFiles: false,
                supportsOnlineUpdate: true, payloadDirectoryName: "EndBilibili", targetLabel: "B服");
        }

        [Fact]
        public void ToolCatalogService_IncludesPenguinStatsAndLubiaoWikiForArknights()
        {
            var cfg = new AppConfig();
            var prefs = new TalosUiPreferencesData();

            var arknightsState = ToolCatalogService.BuildState("Arknights", cfg, prefs);
            Assert.Equal(
                new[] { "arkntools", "prts", "ark-yituliu", "ark-penguin-stats", "ark-lubiao" },
                arknightsState.BuiltInTools.Select(t => t.Id).ToArray());

            var penguin = Assert.Single(arknightsState.ActiveTools, t => t.Id == "ark-penguin-stats");
            Assert.Equal("https://penguin-stats.cn/", penguin.Url);
            Assert.Contains("PenguinStats.png", penguin.IconUrl, StringComparison.OrdinalIgnoreCase);

            var lubiao = Assert.Single(arknightsState.ActiveTools, t => t.Id == "ark-lubiao");
            Assert.Equal("https://www.lubiao.wiki/", lubiao.Url);
            Assert.Contains("LubiaoWiki.ico", lubiao.IconUrl, StringComparison.OrdinalIgnoreCase);

            var biliArknightsState = ToolCatalogService.BuildState("BiliArknights", cfg, prefs);
            Assert.Contains(biliArknightsState.ActiveTools, t => t.Id == "ark-penguin-stats");
            Assert.Contains(biliArknightsState.ActiveTools, t => t.Id == "ark-lubiao");

            var endfieldState = ToolCatalogService.BuildState("Endfield", cfg, prefs);
            Assert.DoesNotContain(endfieldState.ActiveTools, t => t.Id == "ark-penguin-stats");
            Assert.DoesNotContain(endfieldState.ActiveTools, t => t.Id == "ark-lubiao");
        }

        [Fact]
        public void ToolCatalogService_SupportsPerChannelAddHideReorderAndReset()
        {
            var cfg = new AppConfig { CustomToolLinks = new() };
            var prefs = new TalosUiPreferencesData();

            ToolCatalogService.ApplyCustomAdd(
                "Endfield",
                "custom_maa_wiki",
                "PRTS 终末地",
                "https://prts.wiki/",
                "",
                cfg,
                prefs,
                insertIndex: 1);

            var initial = ToolCatalogService.BuildState("Endfield", cfg, prefs);
            Assert.Equal(
                new[] { "ef-yituliu", "custom_maa_wiki", "warfarin" },
                initial.ActiveTools.Select(t => t.Id).ToArray());
            Assert.Single(initial.CustomTools, t => t.Id == "custom_maa_wiki");

            // Channel isolation: BiliEndfield does not inherit Endfield's custom tool or order
            var otherChannel = ToolCatalogService.BuildState("BiliEndfield", cfg, prefs);
            Assert.Equal(new[] { "ef-yituliu", "warfarin" }, otherChannel.ActiveTools.Select(t => t.Id).ToArray());

            // Hide built-in tool and re-add at explicit slot 0
            ToolCatalogService.ApplyRemoveTool("Endfield", "warfarin", cfg, prefs);
            var afterHide = ToolCatalogService.BuildState("Endfield", cfg, prefs);
            Assert.Equal(new[] { "ef-yituliu", "custom_maa_wiki" }, afterHide.ActiveTools.Select(t => t.Id).ToArray());
            Assert.False(afterHide.BuiltInTools.First(t => t.Id == "warfarin").IsEnabled);

            ToolCatalogService.ApplyBuiltInAdd("Endfield", "warfarin", cfg, prefs, insertIndex: 0);
            var afterReadd = ToolCatalogService.BuildState("Endfield", cfg, prefs);
            Assert.Equal(
                new[] { "warfarin", "ef-yituliu", "custom_maa_wiki" },
                afterReadd.ActiveTools.Select(t => t.Id).ToArray());

            // Explicit reorder
            ToolCatalogService.ApplyReorder("Endfield", new[] { "custom_maa_wiki", "warfarin", "ef-yituliu" }, cfg, prefs);
            var afterReorder = ToolCatalogService.BuildState("Endfield", cfg, prefs);
            Assert.Equal(
                new[] { "custom_maa_wiki", "warfarin", "ef-yituliu" },
                afterReorder.ActiveTools.Select(t => t.Id).ToArray());

            // Remove custom tool and reset order
            ToolCatalogService.ApplyRemoveTool("Endfield", "custom_maa_wiki", cfg, prefs);
            ToolCatalogService.ApplyReset("Endfield", prefs);
            var afterReset = ToolCatalogService.BuildState("Endfield", cfg, prefs);
            Assert.Empty(afterReset.CustomTools);
            Assert.Equal(new[] { "ef-yituliu", "warfarin" }, afterReset.ActiveTools.Select(t => t.Id).ToArray());
        }

        [Fact]
        public void WebsiteIconService_NormalizesUrlsExtractsTitlesRanksIconsAndValidatesBytes()
        {
            Assert.Equal("https://penguin-stats.cn/", WebsiteIconService.NormalizeHttpUrl("penguin-stats.cn"));
            Assert.Equal("http://example.com/tool", WebsiteIconService.NormalizeHttpUrl("  http://example.com/tool  "));
            Assert.Throws<ArgumentException>(() => WebsiteIconService.NormalizeHttpUrl("javascript:alert(1)"));
            Assert.Throws<ArgumentException>(() => WebsiteIconService.NormalizeHttpUrl(""));

            const string html = """
                <html>
                  <head>
                    <title>  企鹅物流 &amp; 数据统计  </title>
                    <link rel="icon" type="image/png" sizes="16x16" href="/favicon/favicon-16x16.png">
                    <link rel="apple-touch-icon" href="/favicon/apple-touch-icon.png">
                    <link rel="icon" sizes="192x192" href="https://cdn.example.com/icon-192.png">
                    <link rel="mask-icon" href="/favicon/mask.svg">
                  </head>
                </html>
                """;

            Assert.Equal("企鹅物流 & 数据统计", WebsiteIconService.ExtractTitle(html));

            var candidates = WebsiteIconService.ExtractIconCandidates(html, new Uri("https://penguin-stats.cn/app"));
            Assert.Equal("https://cdn.example.com/icon-192.png", candidates[0].Uri.AbsoluteUri);
            Assert.Equal("https://penguin-stats.cn/favicon/apple-touch-icon.png", candidates[1].Uri.AbsoluteUri);
            Assert.Contains(candidates, c => c.Uri.AbsoluteUri == "https://penguin-stats.cn/favicon.ico" && c.Source == "root-favicon");

            Assert.Equal(".png", WebsiteIconService.DetectImageExtension(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }));
            Assert.Equal(".ico", WebsiteIconService.DetectImageExtension(new byte[] { 0x00, 0x00, 0x01, 0x00, 0x01, 0x00 }));
            Assert.Equal(".jpg", WebsiteIconService.DetectImageExtension(new byte[] { 0xFF, 0xD8, 0xFF, 0xE0 }));
            Assert.Equal(".webp", WebsiteIconService.DetectImageExtension("RIFF\x00\x00\x00\x00WEBP"u8));
            Assert.Equal(".svg", WebsiteIconService.DetectImageExtension("  <svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"u8));
            Assert.Null(WebsiteIconService.DetectImageExtension("<!doctype html><html>404</html>"u8));
        }

        [Fact]
        public void WebViewGhostWindowPolicy_PatchesAlphaZeroChromeGhostAndRestoresOpaqueWindows()
        {
            const uint reportGhostExStyle = 0x08280080u; // LAYERED | TOOLWINDOW | NOACTIVATE | NOREDIRECTIONBITMAP

            // 1. Exact report fingerprint -> add WS_EX_TRANSPARENT (0x082800A0) and track
            var patch = WebViewGhostWindowPolicy.EvaluateExStyleUpdate(
                "Chrome_WidgetWin_1",
                isVisible: true,
                currentExStyle: reportGhostExStyle,
                hasLayeredAttributes: true,
                alpha: 0,
                layeredFlags: WebViewGhostWindowPolicy.LwaAlpha,
                previouslyPatchedByGuard: false);

            Assert.True(patch.ShouldUpdate);
            Assert.Equal(reportGhostExStyle | WebViewGhostWindowPolicy.WsExTransparent, patch.NewExStyle);
            Assert.True(patch.TrackAsPatched);

            // 2. Already click-through -> no redundant write
            var alreadyTransparent = WebViewGhostWindowPolicy.EvaluateExStyleUpdate(
                "Chrome_WidgetWin_1",
                isVisible: true,
                currentExStyle: reportGhostExStyle | WebViewGhostWindowPolicy.WsExTransparent,
                hasLayeredAttributes: true,
                alpha: 0,
                layeredFlags: WebViewGhostWindowPolicy.LwaAlpha,
                previouslyPatchedByGuard: true);

            Assert.False(alreadyTransparent.ShouldUpdate);
            Assert.True(alreadyTransparent.TrackAsPatched);

            // 3. Previously patched window becomes opaque (alpha > 0) -> restore click handling
            var restore = WebViewGhostWindowPolicy.EvaluateExStyleUpdate(
                "Chrome_WidgetWin_1",
                isVisible: true,
                currentExStyle: reportGhostExStyle | WebViewGhostWindowPolicy.WsExTransparent,
                hasLayeredAttributes: true,
                alpha: 255,
                layeredFlags: WebViewGhostWindowPolicy.LwaAlpha,
                previouslyPatchedByGuard: true);

            Assert.True(restore.ShouldUpdate);
            Assert.Equal(reportGhostExStyle, restore.NewExStyle);
            Assert.False(restore.TrackAsPatched);

            // 4. Non-ghost windows remain untouched
            var hidden = WebViewGhostWindowPolicy.EvaluateExStyleUpdate(
                "Chrome_WidgetWin_1", false, reportGhostExStyle, true, 0, WebViewGhostWindowPolicy.LwaAlpha, false);
            var opaque = WebViewGhostWindowPolicy.EvaluateExStyleUpdate(
                "Chrome_WidgetWin_1", true, reportGhostExStyle, true, 255, WebViewGhostWindowPolicy.LwaAlpha, false);
            var nonLayered = WebViewGhostWindowPolicy.EvaluateExStyleUpdate(
                "Chrome_WidgetWin_1", true, 0x08000080u, false, 0, 0, false);
            var otherClass = WebViewGhostWindowPolicy.EvaluateExStyleUpdate(
                "HwndWrapper[TalosLauncher;;]", true, reportGhostExStyle, true, 0, WebViewGhostWindowPolicy.LwaAlpha, false);

            Assert.False(hidden.ShouldUpdate);
            Assert.False(opaque.ShouldUpdate);
            Assert.False(nonLayered.ShouldUpdate);
            Assert.False(otherClass.ShouldUpdate);
        }

        [Fact]
        public void Localizer_TotalPlaytimeLabelUsesTotalWordingInZhCnAndEnUs()
        {
            CoreBootstrap.Initialize("zh-CN");
            try
            {
                Assert.Equal("周时长：{0:0.0} 小时", Localizer.GetRequiredString("App.Game.Dashboard.WeeklyPlaytime"));
                Assert.Equal("总时长：{0:0.0} 小时", Localizer.GetRequiredString("App.Game.Dashboard.TotalPlaytime"));

                CoreBootstrap.SetLanguage("en-US");
                Assert.Equal("This week: {0:0.0} h", Localizer.GetRequiredString("App.Game.Dashboard.WeeklyPlaytime"));
                Assert.Equal("Total: {0:0.0} h", Localizer.GetRequiredString("App.Game.Dashboard.TotalPlaytime"));
            }
            finally
            {
                CoreBootstrap.SetLanguage("zh-CN");
            }
        }

        [Fact]
        public void GamePlaytime_SaveAndLoad_MaintainsBackupAndRecoversFromCorruptPrimary()
        {
            var tempDir = Path.Combine(TestDataDirectory.Root, $"TalosPlaytimeTest-{Guid.NewGuid():N}");
            var primaryPath = Path.Combine(tempDir, "playtime.json");
            var backupPath = GamePlaytime.GetBackupPath(primaryPath);

            try
            {
                Directory.CreateDirectory(tempDir);

                var v1 = new Dictionary<string, Dictionary<string, double>>
                {
                    ["Endfield"] = new() { ["2026-12-05"] = 3600.0 }
                };
                GamePlaytime.SaveToDisk(primaryPath, v1);
                Assert.True(File.Exists(primaryPath));
                Assert.False(File.Exists(backupPath));

                var v2 = new Dictionary<string, Dictionary<string, double>>
                {
                    ["Endfield"] = new() { ["2026-12-05"] = 3600.0, ["2026-12-06"] = 7200.0 }
                };
                GamePlaytime.SaveToDisk(primaryPath, v2);
                Assert.True(File.Exists(backupPath));
                Assert.True(GamePlaytime.TryReadPlaytimeFile(backupPath, out var bakAfterV2, out _));
                Assert.Equal(3600.0, bakAfterV2["Endfield"]["2026-12-05"]);
                Assert.False(bakAfterV2["Endfield"].ContainsKey("2026-12-06"));

                // Repeated replace when .bak already exists rotates .bak to v2 while primary becomes v3
                var v3 = new Dictionary<string, Dictionary<string, double>>
                {
                    ["Endfield"] = new()
                    {
                        ["2026-12-05"] = 3600.0,
                        ["2026-12-06"] = 7200.0,
                        ["2026-12-07"] = 1800.0
                    }
                };
                GamePlaytime.SaveToDisk(primaryPath, v3);
                Assert.True(GamePlaytime.TryReadPlaytimeFile(backupPath, out var bakAfterV3, out _));
                Assert.Equal(7200.0, bakAfterV3["Endfield"]["2026-12-06"]);
                Assert.False(bakAfterV3["Endfield"].ContainsKey("2026-12-07"));
                Assert.True(GamePlaytime.TryReadPlaytimeFile(primaryPath, out var priAfterV3, out _));
                Assert.Equal(1800.0, priAfterV3["Endfield"]["2026-12-07"]);

                // Simulate zero-filled power-loss corruption of primary -> recover v2 from .bak & quarantine corrupt primary
                File.WriteAllBytes(primaryPath, new byte[64]);
                var recovered = GamePlaytime.LoadFromDisk(primaryPath);
                Assert.Equal(3600.0, recovered["Endfield"]["2026-12-05"]);
                Assert.Equal(7200.0, recovered["Endfield"]["2026-12-06"]);
                Assert.False(recovered["Endfield"].ContainsKey("2026-12-07"));
                Assert.Single(Directory.GetFiles(tempDir, "playtime.json.corrupt-*"));
                Assert.True(GamePlaytime.TryReadPlaytimeFile(primaryPath, out var restoredPrimary, out _));
                Assert.Equal(7200.0, restoredPrimary["Endfield"]["2026-12-06"]);

                // Saving over a corrupt primary must preserve the healthy .bak rather than overwriting it with garbage
                File.WriteAllText(primaryPath, "{broken");
                var v4 = new Dictionary<string, Dictionary<string, double>>
                {
                    ["Endfield"] = new() { ["2026-12-08"] = 900.0 }
                };
                GamePlaytime.SaveToDisk(primaryPath, v4);
                Assert.True(GamePlaytime.TryReadPlaytimeFile(backupPath, out var intactBackup, out _));
                Assert.Equal(7200.0, intactBackup["Endfield"]["2026-12-06"]);
                Assert.False(intactBackup["Endfield"].ContainsKey("2026-12-08"));
                Assert.True(GamePlaytime.TryReadPlaytimeFile(primaryPath, out var savedV4, out _));
                Assert.Equal(900.0, savedV4["Endfield"]["2026-12-08"]);

                // Corrupt primary without .bak returns empty dictionary and quarantines corrupt file
                File.Delete(backupPath);
                File.WriteAllBytes(primaryPath, new byte[32]);
                var empty = GamePlaytime.LoadFromDisk(primaryPath);
                Assert.Empty(empty);
                Assert.Equal(2, Directory.GetFiles(tempDir, "playtime.json.corrupt-*").Length);
                Assert.False(File.Exists(primaryPath));
            }
            finally
            {
                if (Directory.Exists(tempDir))
                    Directory.Delete(tempDir, recursive: true);
            }
        }
    }
}
