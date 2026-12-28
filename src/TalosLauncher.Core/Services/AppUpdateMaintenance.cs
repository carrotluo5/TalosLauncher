using System;
using System.Collections.Generic;
using KitUpdateService = LauncherKit.Core.Updates.AppUpdateService;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        private const string LegacyCleanupMarker = ".talos-legacy-v0.1.0-cleaned";

        // SHA-256 digests of retired symbols and WebView2 documentation in the v0.1.0 GitHub update archive.
        private static readonly IReadOnlyDictionary<string, string> LegacyReleaseFiles =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["Hi3Helper.Hypergryph.Shared.pdb"] = "EE3F265A9EB42FDDFE2EA817FEF5DBBBAF170971FF5238E7A790CB874CF70F11",
                ["libSkiaSharp.pdb"] = "992AB90AA04BA7B53D2397EA76704E23163CA3816EAA423D7AB8B6AF59B4695C",
                ["Microsoft.Web.WebView2.Core.xml"] = "367EA5A977ABEF83000C46E993AC984D7DF2F7FADA0A73B868CD8E28D3B27392",
                ["Microsoft.Web.WebView2.WinForms.xml"] = "6A8EC199373824FDEBCEDA7B3D780D0B31C82EDCEAE04D92391027C971DEA6C2",
                ["Microsoft.Web.WebView2.Wpf.xml"] = "0EFF898556C2010AD07F29D9ADA70FB1E14255C6AE574DF8BE4396DE0F397C3A",
                ["SevenZipExtractor.pdb"] = "B08ABEFB69B0ED3A8C86C2B2C9EDB2CA2DA453699F330D4DCA49641A61CE40A3",
                ["SharpHDiffPatch.Core.pdb"] = "7F192C1B82B23D1DEC1590CAE1777CC7A5D45666835534B56D666C41889C7880",
                ["TalosLauncher.Core.pdb"] = "12D423FC2F39A69B1413D9534A4BA57E662DDCC1B4883BFDCE98DFBCA942D3CF",
                ["TalosLauncher.pdb"] = "330B3332BA05D012EDDD6B0CB5FE0AECF81078BCA116D481F07CFF474DDA5902",
            };

        public void CompleteSuccessfulStartup() => _inner.CompleteSuccessfulStartup();

        internal static int RetireLegacyAssets(
            string installation,
            IReadOnlyDictionary<string, string> currentManifest,
            IReadOnlyDictionary<string, string> legacyFiles,
            out bool retry) =>
            KitUpdateService.RetireLegacyAssets(installation, currentManifest, legacyFiles, DefaultOptions, out retry);

        internal static bool WriteUpdateLog(string installation, string message, Exception error = null) =>
            KitUpdateService.WriteUpdateLog(installation, message, DefaultOptions, error);
    }
}
