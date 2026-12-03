using System;
using System.IO;
using System.Linq;
using System.Reflection;
using Hi3Helper.Hypergryph.Core.Management;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;
using Xunit;

namespace TalosLauncher.Core.Tests
{
    public class CoreTests
    {
        [Fact]
        public void ModuleInitializer_IsolatesConfigDirToTalosLauncher()
        {
            var expected = Path.GetFullPath(LauncherPaths.DefaultConfigDir);
            var actual = Path.GetFullPath(ConfigHelper.ConfigDir);

            Assert.Equal(expected, actual, ignoreCase: true);
            Assert.DoesNotContain("XelLauncher", actual, StringComparison.OrdinalIgnoreCase);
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
            var legacyCfg = Path.Combine(LauncherPaths.LegacyXelConfigDir, "config.json");
            DateTime? beforeWrite = File.Exists(legacyCfg)
                ? File.GetLastWriteTimeUtc(legacyCfg)
                : null;

            var detection = XelMigrationService.DetectLegacyInstallation();
            Assert.NotNull(detection);

            if (beforeWrite.HasValue)
            {
                Assert.True(detection.ConfigExists);
                Assert.Equal(beforeWrite.Value, File.GetLastWriteTimeUtc(legacyCfg));
            }
        }
    }
}
