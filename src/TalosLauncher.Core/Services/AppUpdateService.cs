using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using XelLauncher.Helpers;
using KitUpdateInfo = LauncherKit.Core.Updates.AppUpdateInfo;
using KitUpdateOptions = LauncherKit.Core.Updates.AppUpdateOptions;
using KitUpdateService = LauncherKit.Core.Updates.AppUpdateService;

namespace TalosLauncher.Core.Services
{
    public sealed record AppUpdateInfo(
        string CurrentVersion,
        string LatestVersion,
        bool Available,
        string ReleaseUrl,
        DateTimeOffset? PublishedAtUtc,
        long DownloadBytes,
        string SourceName = null);

    public sealed partial class AppUpdateService
    {
        private const string PackageFileName = "update.zip";
        private static readonly IReadOnlySet<string> ProtectedTopLevelEntries =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "load",
                "logs",
                "unins000.exe",
                "unins000.dat",
                "unins000.msg"
            };

        private readonly KitUpdateService _inner;

        public AppUpdateService(string repository, string currentVersion)
            : this(repository, currentVersion, httpClient: null, mirrors: null, () => TalosUiPreferences.Load().UpdateMirror, stageFactory: null)
        {
        }

        internal AppUpdateService(
            string repository,
            string currentVersion,
            HttpClient httpClient,
            IReadOnlyList<UpdateMirrorEndpoint> mirrors = null,
            Func<string> mirrorModeProvider = null,
            Func<(string Id, string Directory)> stageFactory = null)
        {
            var kitMirrors = mirrors?.Select(m => m.ToKit()).ToList();
            var options = CreateOptions(kitMirrors);
            _inner = httpClient == null
                ? new KitUpdateService(repository, currentVersion, options, mirrorModeProvider)
                : new KitUpdateService(repository, currentVersion, options, httpClient, mirrorModeProvider, stageFactory);
        }

        internal static KitUpdateOptions DefaultOptions => CreateOptions();

        private static KitUpdateOptions CreateOptions(
            IReadOnlyList<LauncherKit.Core.Updates.AppUpdateMirrorEndpoint> mirrors = null) =>
            new()
            {
                AppName = "TalosLauncher",
                ExeName = LauncherFileName,
                MainAssemblyDllName = "TalosLauncher.dll",
                WorkerFiles = WorkerFiles,
                WorkerArgument = WorkerArgument,
                UpdateMutex = UpdateMutex,
                SingleInstanceMutex = LauncherMutex,
                ReadyEventPrefix = ReadyEventPrefix,
                StagePrefix = StagePrefix,
                PackageFileNamePrefix = "TalosLauncher",
                ProtectedTopLevelNames = ProtectedTopLevelEntries,
                EnableLatestJsonManifest = false,
                RequireReleaseManifest = false,
                LegacyCleanupMarker = LegacyCleanupMarker,
                LegacyCleanupMinVersion = new Version(0, 1, 0),
                LegacyReleaseFiles = LegacyReleaseFiles,
                FallbackLogDirectory = LauncherPaths.DefaultConfigDir,
                LogInfo = LogHelper.Log,
                LogError = LogHelper.LogError,
                Mirrors = mirrors
            };

        public async Task<AppUpdateInfo> CheckAsync(CancellationToken ct = default) =>
            ToLocalInfo(await _inner.CheckAsync(ct).ConfigureAwait(false));

        public async Task<AppUpdateInfo> PrepareAsync(CancellationToken ct = default) =>
            ToLocalInfo(await _inner.PrepareAsync(ct).ConfigureAwait(false));

        internal static AppUpdateInfo ReadReleaseInfo(string json, string repository, string currentVersion) =>
            ToLocalInfo(KitUpdateService.ReadReleaseInfo(json, repository, currentVersion, "TalosLauncher"));

        internal static byte[] ParseChecksum(string text, string fileName) =>
            KitUpdateService.ParseChecksum(text, fileName);

        private static AppUpdateInfo ToLocalInfo(KitUpdateInfo info) =>
            info == null
                ? null
                : new AppUpdateInfo(
                    info.CurrentVersion,
                    info.LatestVersion,
                    info.Available,
                    info.ReleaseUrl,
                    info.PublishedAtUtc,
                    info.DownloadBytes,
                    info.SourceName);
    }
}
