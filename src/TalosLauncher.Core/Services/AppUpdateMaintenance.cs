using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        private const long UpdateLogLimit = 5 * 1024 * 1024;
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

        public void CompleteSuccessfulStartup()
        {
            try
            {
                var installation = GetInstallationDirectory();
                RecoverCompletedStages(installation);
                if (_currentVersion <= new Version(0, 1, 0)) return;

                var marker = Path.Combine(installation, LegacyCleanupMarker);
                EnsureUnlinked(marker);
                if (File.Exists(marker)) return;
                var manifest = ReadInstalledManifest(installation);
                if (manifest == null) return;

                var retired = RetireLegacyAssets(installation, manifest, LegacyReleaseFiles, out var retry);
                if (!retry)
                {
                    using var markerStream = new FileStream(marker, FileMode.CreateNew, FileAccess.Write);
                }
                if (retired > 0)
                    WriteUpdateLog(installation, $"已清理 {retired} 个 v0.1.0 发行版中的旧调试符号或 SDK 文档。");
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException or InvalidOperationException)
            {
                LogHelper.LogError(ex, "AppUpdateStartupMaintenance");
            }
        }

        internal static int RetireLegacyAssets(
            string installation,
            IReadOnlyDictionary<string, string> currentManifest,
            IReadOnlyDictionary<string, string> legacyFiles,
            out bool retry)
        {
            retry = false;
            var retired = 0;
            foreach (var (relative, hash) in legacyFiles)
            {
                if (currentManifest.ContainsKey(relative) || !IsAllowedArchivePath(relative, directory: false))
                    continue;

                var path = Path.Combine(installation, relative.Replace('/', Path.DirectorySeparatorChar));
                try
                {
                    if (ChangeMatchingReleaseFile(path, hash, () => File.Delete(path)))
                        retired++;
                }
                catch (InvalidDataException)
                {
                    // A directory link or file link remains outside the migration.
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    retry = true;
                    WriteUpdateLog(installation, $"暂时无法清理 v0.1.0 文件：{relative}", ex);
                }
            }
            return retired;
        }

        private static void RecoverCompletedStages(string installation)
        {
            foreach (var stage in Directory.EnumerateDirectories(installation, StagePrefix + "*"))
            {
                if (!Guid.TryParseExact(Path.GetFileName(stage)[StagePrefix.Length..], "N", out _)) continue;
                try
                {
                    var completed = Path.Combine(stage, CompletedMarker);
                    EnsureUnlinked(completed);
                    if (!File.Exists(completed)) continue;
                    var legacyLog = Path.Combine(stage, WorkerDirectory, "logs", "app.log");
                    EnsureUnlinked(legacyLog);
                    if (File.Exists(legacyLog) && new FileInfo(legacyLog).Length <= UpdateLogLimit)
                    {
                        if (!WriteUpdateLog(installation, "保留旧版更新程序的诊断日志：" +
                            Environment.NewLine + File.ReadAllText(legacyLog)))
                            continue;
                        File.Delete(legacyLog);
                    }
                    for (var attempt = 0; attempt < 8 && !TryDeleteStage(stage); attempt++)
                        Thread.Sleep(500);
                }
                catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException)
                {
                    WriteUpdateLog(installation, $"暂时无法清理更新暂存目录：{Path.GetFileName(stage)}", ex);
                }
            }
        }

        internal static bool WriteUpdateLog(string installation, string message, Exception error = null)
        {
            var line = $"[{DateTimeOffset.UtcNow:O}] {message}" + Environment.NewLine;
            if (error != null) line += error + Environment.NewLine;
            return TryWriteUpdateLog(installation, line) ||
                   TryWriteUpdateLog(LauncherPaths.DefaultConfigDir, line);
        }

        private static bool TryWriteUpdateLog(string root, string line)
        {
            try
            {
                var directory = Path.Combine(root, "logs");
                var logPath = Path.Combine(directory, "update.log");
                EnsureUnlinked(logPath);
                Directory.CreateDirectory(directory);
                if (File.Exists(logPath) && new FileInfo(logPath).Length + Encoding.UTF8.GetByteCount(line) > UpdateLogLimit)
                {
                    var previous = Path.Combine(directory, "update.previous.log");
                    EnsureUnlinked(previous);
                    File.Move(logPath, previous, overwrite: true);
                }
                File.AppendAllText(logPath, line, Encoding.UTF8);
                return true;
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException)
            {
                return false;
            }
        }
    }
}
