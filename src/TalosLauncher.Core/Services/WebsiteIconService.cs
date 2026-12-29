using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using KitIconOptions = LauncherKit.Core.Icons.WebsiteIconOptions;
using KitIconService = LauncherKit.Core.Icons.WebsiteIconService;

namespace TalosLauncher.Core.Services
{
    public static class WebsiteIconService
    {
        public const string VirtualHostUrlPrefix = "https://toolicons.talos.local/";

        private static KitIconOptions CurrentOptions =>
            new(LauncherPaths.CustomToolIconsDir, VirtualHostUrlPrefix);

        public static string NormalizeHttpUrl(string rawUrl) =>
            KitIconService.NormalizeHttpUrl(rawUrl);

        public static string ExtractTitle(string html) =>
            KitIconService.ExtractTitle(html);

        public static List<(Uri Uri, int Score, string Source)> ExtractIconCandidates(string html, Uri baseUri) =>
            KitIconService.ExtractIconCandidates(html, baseUri);

        public static string DetectImageExtension(ReadOnlySpan<byte> bytes) =>
            KitIconService.DetectImageExtension(bytes);

        public static async Task<WebsiteIconProbeDto> ProbeWebsiteAsync(string rawUrl, CancellationToken ct = default)
        {
            var result = await KitIconService.ProbeWebsiteAsync(rawUrl, CurrentOptions, ct).ConfigureAwait(false);
            return new WebsiteIconProbeDto
            {
                NormalizedUrl = result.NormalizedUrl,
                SuggestedName = result.SuggestedName,
                IconUrl = result.IconUrl,
                IconPath = result.IconPath,
                Source = result.Source
            };
        }

        public static ImportedToolIconDto ImportLocalIcon(string sourceFilePath)
        {
            var result = KitIconService.ImportLocalIcon(sourceFilePath, CurrentOptions);
            return new ImportedToolIconDto
            {
                IconPath = result.IconPath,
                IconUrl = result.IconUrl
            };
        }

        public static string BuildCustomToolIconUrl(string iconPath) =>
            KitIconService.BuildIconUrl(iconPath, CurrentOptions);

        public static bool IsPathInsideCustomToolIconsDir(string filePath) =>
            KitIconService.IsPathInsideDirectory(filePath, LauncherPaths.CustomToolIconsDir);

        public static void CleanupUnusedIconFiles(
            IEnumerable<string> referencedPaths,
            IEnumerable<string> candidatePaths) =>
            KitIconService.CleanupUnusedIconFiles(LauncherPaths.CustomToolIconsDir, referencedPaths, candidatePaths);
    }
}
