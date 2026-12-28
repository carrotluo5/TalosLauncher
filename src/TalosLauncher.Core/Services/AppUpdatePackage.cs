using System.IO;
using KitUpdateService = LauncherKit.Core.Updates.AppUpdateService;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        private const string LauncherFileName = "TalosLauncher.exe";
        private static readonly string[] WorkerFiles =
        [
            LauncherFileName,
            "TalosLauncher.dll",
            "TalosLauncher.Core.dll",
            "LauncherKit.Core.dll",
            "TalosLauncher.deps.json",
            "TalosLauncher.runtimeconfig.json"
        ];

        internal static void ValidateArchive(Stream package, bool verifyManifestHashes = false) =>
            KitUpdateService.ValidateArchive(package, DefaultOptions, verifyManifestHashes);

        internal static int ReplaceInstalledFiles(string installation, string source, string backup) =>
            KitUpdateService.ReplaceInstallationFiles(installation, source, backup, DefaultOptions);
    }
}
