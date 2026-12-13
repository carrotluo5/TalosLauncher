using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services
{
    public static class GameMediaService
    {
        private static readonly SemaphoreSlim BannerSlots = new(4, 4);
        private static readonly ConcurrentDictionary<string, SemaphoreSlim> ChannelRefreshLocks =
            new(StringComparer.OrdinalIgnoreCase);

        public static event Action<GameMediaDto> MediaUpdated;

        public static GameMediaDto GetCachedMedia(string iconName) =>
            GetCachedMedia(iconName, TalosUiPreferences.Load());

        internal static GameMediaDto GetCachedMedia(string iconName, TalosUiPreferencesData prefs)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            var family = channel?.Family ?? GameFamily.Endfield;

            var coverPath = GameCoverCache.GetCachedCoverPath(canonical);
            var coverUrl = ToCoverVirtualUrl(coverPath) ?? GameCatalogService.GetFallbackCoverUrl(family);

            string videoUrl = "";
            // Report asset availability independently of the live playback toggle.
            if (prefs.CustomVideoBgPaths != null &&
                prefs.CustomVideoBgPaths.TryGetValue(canonical, out var localVideoPath) &&
                !string.IsNullOrWhiteSpace(localVideoPath))
            {
                videoUrl = ToMediaVirtualUrl(localVideoPath);
            }

            var cachedNotice = GameCoverCache.GetCachedLauncherNoticeContent(canonical);
            var banners = new List<NoticeBannerDto>();
            var notices = new List<NoticeItemDto>();

            if (cachedNotice != null)
            {
                foreach (var b in cachedNotice.Banners ?? Array.Empty<LauncherBannerItem>())
                {
                    if (string.IsNullOrWhiteSpace(b?.ImageUrl)) continue;
                    var cachedBanner = GameCoverCache.GetCachedNoticeBannerPath(canonical, b.ImageUrl);
                    banners.Add(new NoticeBannerDto
                    {
                        ImageUrl = ToCoverVirtualUrl(cachedBanner) ?? b.ImageUrl,
                        JumpUrl = b.JumpUrl ?? ""
                    });
                }

                foreach (var n in cachedNotice.Notices ?? Array.Empty<LauncherNoticeItem>())
                {
                    if (string.IsNullOrWhiteSpace(n?.Title)) continue;
                    notices.Add(new NoticeItemDto
                    {
                        Category = n.Category ?? "公告",
                        Title = n.Title,
                        Date = n.Date ?? "",
                        JumpUrl = n.JumpUrl ?? ""
                    });
                }
            }

            return new GameMediaDto
            {
                IconName = canonical,
                CoverUrl = coverUrl,
                CustomVideoUrl = videoUrl,
                IsVideoEnabled = !string.IsNullOrEmpty(videoUrl),
                Banners = banners,
                Notices = notices
            };
        }

        public static async Task<GameMediaDto> RefreshMediaAsync(
            string iconName,
            bool force = false,
            CancellationToken ct = default)
        {
            var channel = GameChannelCatalog.Get(iconName);
            var canonical = channel?.IconName ?? iconName;
            if (channel?.SupportsGameManagement != true)
                return GetCachedMedia(canonical);

            // The cache uses predictable temporary names. A forced refresh must not
            // overlap a previous refresh or its cleanup for the same channel.
            var gate = ChannelRefreshLocks.GetOrAdd(canonical, _ => new SemaphoreSlim(1, 1));
            await gate.WaitAsync(ct).ConfigureAwait(false);
            try
            {
                await Task.WhenAll(
                    RefreshCoverCoreAsync(canonical, force, ct),
                    RefreshNoticeCoreAsync(canonical, ct)).ConfigureAwait(false);

                var dto = GetCachedMedia(canonical);
                MediaUpdated?.Invoke(dto);
                return dto;
            }
            finally
            {
                gate.Release();
            }
        }

        private static async Task RefreshCoverCoreAsync(string iconName, bool force, CancellationToken ct)
        {
            bool started = false;
            bool succeeded = false;
            try
            {
                if (!force)
                {
                    started = await Task.Run(() => GameCoverCache.TryBeginDailyCoverRefresh(iconName), ct).ConfigureAwait(false);
                    if (!started) return;
                }

                using var service = new EndfieldService(iconName);
                var imageUrl = await service.GetClientCoverImageUrlAsync(ct).ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(imageUrl)) return;

                var result = await Task.Run(
                    () => GameCoverCache.UpdateAsync(iconName, imageUrl, ct: ct, forceRefresh: true),
                    ct).ConfigureAwait(false);
                succeeded = result.RefreshSucceeded;
            }
            catch (OperationCanceledException)
            {
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"GameMediaService.RefreshCoverCoreAsync({iconName})");
            }
            finally
            {
                if (started)
                {
                    await Task.Run(() => GameCoverCache.CompleteDailyCoverRefresh(iconName, succeeded), CancellationToken.None)
                        .ConfigureAwait(false);
                }
            }
        }

        private static async Task RefreshNoticeCoreAsync(string iconName, CancellationToken ct)
        {
            try
            {
                using var service = new EndfieldService(iconName);
                var content = await service.GetLauncherNoticeContentAsync(ct).ConfigureAwait(false);
                if (content == null) return;

                await GameCoverCache.SaveLauncherNoticeContentAsync(iconName, content, ct).ConfigureAwait(false);

                var bannerUrls = content.Banners?
                    .Where(b => !string.IsNullOrWhiteSpace(b?.ImageUrl))
                    .Select(b => b.ImageUrl)
                    .ToList() ?? new List<string>();

                await CacheBannersAsync(bannerUrls,
                    (url, token) => GameCoverCache.UpdateNoticeBannerAsync(iconName, url, token),
                    () => MediaUpdated?.Invoke(GetCachedMedia(iconName)), ct).ConfigureAwait(false);
                ct.ThrowIfCancellationRequested();
                GameCoverCache.CleanupNoticeBanners(iconName, bannerUrls);
            }
            catch (OperationCanceledException)
            {
            }
            catch (Exception ex)
            {
                LogHelper.LogError(ex, $"GameMediaService.RefreshNoticeCoreAsync({iconName})");
            }
        }

        internal static Task CacheBannersAsync(IEnumerable<string> urls, Func<string, CancellationToken, Task> download,
            Action firstReady, CancellationToken ct)
        {
            var unique = urls.Distinct(StringComparer.Ordinal).ToList();
            // Schedule the visible slide first and publish it before the full set.
            // The same four slots bound downloads across rapid channel switches.
            return Task.WhenAll(unique.Select(async (url, index) =>
            {
                await BannerSlots.WaitAsync(ct).ConfigureAwait(false);
                try
                {
                    await download(url, ct).ConfigureAwait(false);
                }
                finally
                {
                    BannerSlots.Release();
                }
                if (index == 0 && unique.Count > 1 && !ct.IsCancellationRequested)
                    firstReady();
            }));
        }

        private static string ToCoverVirtualUrl(string fullPath)
        {
            if (string.IsNullOrWhiteSpace(fullPath) || !File.Exists(fullPath))
                return null;

            var coversRoot = Path.GetFullPath(LauncherPaths.GameCoversDir)
                .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            var targetFull = Path.GetFullPath(fullPath);
            if (!targetFull.StartsWith(coversRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                return null;

            var relative = Path.GetRelativePath(coversRoot, targetFull)
                .Replace('\\', '/');
            var escapedSegments = string.Join("/", relative.Split('/').Select(Uri.EscapeDataString));
            var stamp = File.GetLastWriteTimeUtc(targetFull).Ticks;
            return $"https://covers.talos.local/{escapedSegments}?v={stamp}";
        }

        private static string ToMediaVirtualUrl(string fullPath)
        {
            if (string.IsNullOrWhiteSpace(fullPath) || !File.Exists(fullPath))
                return "";

            var mediaRoot = Path.GetFullPath(LauncherPaths.CustomMediaDir)
                .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            var targetFull = Path.GetFullPath(fullPath);
            if (!targetFull.StartsWith(mediaRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                return "";

            var relative = Path.GetRelativePath(mediaRoot, targetFull).Replace('\\', '/');
            var escapedSegments = string.Join("/", relative.Split('/').Select(Uri.EscapeDataString));
            var stamp = File.GetLastWriteTimeUtc(targetFull).Ticks;
            return $"https://media.talos.local/{escapedSegments}?v={stamp}";
        }
    }
}
