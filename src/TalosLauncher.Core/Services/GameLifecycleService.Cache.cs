using System;
using System.Collections.Generic;
using System.IO;
using Hi3Helper.Hypergryph.Shared;
using XelLauncher.Helpers;
using XelLauncher.Models;

namespace TalosLauncher.Core.Services
{
    public static partial class GameLifecycleService
    {
        public static bool ClearDownloadCache(string iconName)
        {
            var cfg = ConfigHelper.Load();
            var entry = cfg.Games.Find(g => string.Equals(g.IconName, iconName, StringComparison.OrdinalIgnoreCase));
            var path = entry?.RootPath ?? "";
            if (string.IsNullOrWhiteSpace(path)) return false;

            try
            {
                return ClearDownloadCacheForPath(path, entry.IconName);
            }
            finally
            {
                GameStatusService.PublishPathStatuses(path);
            }
        }

        internal static bool ClearDownloadCacheForPath(string path, string iconName = null)
        {
            if (string.IsNullOrWhiteSpace(path)) return false;
            path = Path.GetFullPath(path);
            if (!LinkedClientOperationCoordinator.TryAcquire(iconName, path, out var lease))
                throw new InvalidOperationException("当前安装目录有正在进行的操作，请等待结束后再清理缓存。");

            using (lease)
            {
                var ancestors = new Stack<DirectoryInfo>();
                for (var directory = new DirectoryInfo(path); directory != null; directory = directory.Parent)
                    ancestors.Push(directory);
                foreach (var directory in ancestors)
                    RejectCacheDirectoryLink(directory.FullName);

                var legacyDiffs = Path.Combine(path, "Diffs");
                var legacyCollapseDiffs = Path.Combine(path, "_Collapse_Diffs");
                RejectCacheDirectoryLink(legacyDiffs);
                RejectCacheDirectoryLink(legacyCollapseDiffs);
                string[] candidateDirs =
                [
                    PluginPaths.In(path, "downloads"),
                    PluginPaths.In(path, "delta-temp"),
                    PluginPaths.In(path, "apply-stage"),
                    legacyDiffs,
                    legacyCollapseDiffs
                ];

                // Once deletion starts, even a partial failure may invalidate a preload.
                if (iconName != null)
                    ConfigHelper.Update(cfg => ResetPreloadCompletion(cfg.GameStatusCache.Values, path));

                var deleted = false;
                foreach (var dir in candidateDirs)
                {
                    if (!Directory.Exists(dir)) continue;
                    Directory.Delete(dir, recursive: true);
                    deleted = true;
                }
                GameUpdateManager.ClearPaused(path);
                return deleted;
            }
        }

        private static void RejectCacheDirectoryLink(string path)
        {
            try
            {
                if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidDataException($"下载缓存路径含有目录链接，无法清理：{path}");
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
        }

        internal static void ResetPreloadCompletion(IEnumerable<CachedGameStatus> statuses, string path)
        {
            foreach (var status in statuses)
            {
                if (status != null && status.PreloadCompleted && SharedRootManager.PathsEqual(status.InstallPath, path))
                    status.PreloadCompleted = false;
            }
        }
    }
}
