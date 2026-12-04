using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using TalosLauncher.Core.Models;

namespace TalosLauncher.Core.Services
{
    public static class WebsiteIconService
    {
        private const int MaxHtmlBytes = 128 * 1024;
        private const int MaxIconBytes = 2 * 1024 * 1024;
        private const int MaxLocalIconBytes = 5 * 1024 * 1024;
        private const int MaxCandidateAttempts = 6;

        private static readonly HttpClient Http = CreateHttpClient();

        private static readonly Regex TitleRegex = new(
            @"<title[^>]*>(.*?)</title>",
            RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.Compiled);

        private static readonly Regex LinkTagRegex = new(
            @"<link\b([^>]*?)/?>",
            RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.Compiled);

        private static readonly Regex AttrRegex = new(
            @"([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:""([^""]*)""|'([^']*)'|([^\s""'=<>`]+))",
            RegexOptions.Compiled);

        private static readonly Regex SizesRegex = new(
            @"(\d+)\s*[x×]\s*(\d+)",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static HttpClient CreateHttpClient()
        {
            var handler = new HttpClientHandler
            {
                AutomaticDecompression = DecompressionMethods.All,
                AllowAutoRedirect = true,
                MaxAutomaticRedirections = 5
            };
            var client = new HttpClient(handler)
            {
                Timeout = TimeSpan.FromSeconds(15)
            };
            client.DefaultRequestHeaders.TryAddWithoutValidation(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
            return client;
        }

        public static string NormalizeHttpUrl(string rawUrl)
        {
            var trimmed = (rawUrl ?? "").Trim();
            if (string.IsNullOrWhiteSpace(trimmed))
                throw new ArgumentException("请输入有效的网站地址（支持 http:// 或 https://）。", nameof(rawUrl));

            if (!trimmed.Contains("://", StringComparison.Ordinal))
                trimmed = "https://" + trimmed;

            if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
                string.IsNullOrWhiteSpace(uri.Host))
            {
                throw new ArgumentException("网站地址格式无效，请确认使用 http:// 或 https:// 协议。", nameof(rawUrl));
            }

            return uri.AbsoluteUri;
        }

        public static string ExtractTitle(string html)
        {
            if (string.IsNullOrWhiteSpace(html)) return "";
            var match = TitleRegex.Match(html);
            if (!match.Success) return "";

            var decoded = WebUtility.HtmlDecode(match.Groups[1].Value);
            var collapsed = Regex.Replace(decoded, @"\s+", " ").Trim();
            if (collapsed.Length > 60)
                collapsed = collapsed[..60].Trim();
            return collapsed;
        }

        public static List<(Uri Uri, int Score, string Source)> ExtractIconCandidates(string html, Uri baseUri)
        {
            var bestByUrl = new Dictionary<string, (Uri Uri, int Score, string Source, int Order)>(StringComparer.OrdinalIgnoreCase);
            int seq = 0;

            void AddCandidate(Uri candidateUri, int score, string source)
            {
                if (candidateUri == null || !candidateUri.IsAbsoluteUri) return;
                if (candidateUri.Scheme != Uri.UriSchemeHttp && candidateUri.Scheme != Uri.UriSchemeHttps) return;
                var key = candidateUri.AbsoluteUri;
                if (bestByUrl.TryGetValue(key, out var existing))
                {
                    if (score > existing.Score)
                        bestByUrl[key] = (candidateUri, score, source, existing.Order);
                }
                else
                {
                    bestByUrl[key] = (candidateUri, score, source, seq++);
                }
            }

            if (!string.IsNullOrWhiteSpace(html) && baseUri != null)
            {
                var nonMaskCandidates = new List<(Uri Uri, int Score)>();
                var maskCandidates = new List<(Uri Uri, int Score)>();

                foreach (Match linkMatch in LinkTagRegex.Matches(html))
                {
                    var attrsRaw = linkMatch.Groups[1].Value;
                    var attrs = ParseAttributes(attrsRaw);

                    if (!attrs.TryGetValue("rel", out var rel) || string.IsNullOrWhiteSpace(rel))
                        continue;

                    var relTokens = rel.Split(new[] { ' ', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                    bool isMaskIcon = relTokens.Any(t => string.Equals(t, "mask-icon", StringComparison.OrdinalIgnoreCase));
                    bool isAppleTouch = relTokens.Any(t => string.Equals(t, "apple-touch-icon", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(t, "apple-touch-icon-precomposed", StringComparison.OrdinalIgnoreCase));
                    bool isIcon = relTokens.Any(t => string.Equals(t, "icon", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(t, "shortcut", StringComparison.OrdinalIgnoreCase) && rel.Contains("icon", StringComparison.OrdinalIgnoreCase));

                    if (!isAppleTouch && !isIcon && !isMaskIcon)
                        continue;

                    if (!attrs.TryGetValue("href", out var href) || string.IsNullOrWhiteSpace(href))
                        continue;

                    if (!Uri.TryCreate(baseUri, href.Trim(), out var resolved))
                        continue;
                    if (resolved.Scheme != Uri.UriSchemeHttp && resolved.Scheme != Uri.UriSchemeHttps)
                        continue;

                    int score = isAppleTouch ? 100 : (isIcon ? 60 : 20);
                    if (attrs.TryGetValue("sizes", out var sizes) && !string.IsNullOrWhiteSpace(sizes))
                    {
                        int maxDim = 0;
                        foreach (Match sizeMatch in SizesRegex.Matches(sizes))
                        {
                            if (int.TryParse(sizeMatch.Groups[1].Value, out var w) &&
                                int.TryParse(sizeMatch.Groups[2].Value, out var h))
                            {
                                maxDim = Math.Max(maxDim, Math.Max(w, h));
                            }
                        }
                        if (maxDim > 0)
                            score += Math.Min(maxDim, 256);
                    }

                    bool isSvg = (attrs.TryGetValue("type", out var mimeType) &&
                                  mimeType.Contains("svg", StringComparison.OrdinalIgnoreCase)) ||
                                 resolved.AbsolutePath.EndsWith(".svg", StringComparison.OrdinalIgnoreCase);
                    if (isSvg)
                        score += 40;

                    if (isMaskIcon && !isAppleTouch && !isIcon)
                        maskCandidates.Add((resolved, score));
                    else
                        nonMaskCandidates.Add((resolved, score));
                }

                var htmlPicked = nonMaskCandidates.Count > 0 ? nonMaskCandidates : maskCandidates;
                foreach (var (u, score) in htmlPicked)
                    AddCandidate(u, score, "html-link");
            }

            if (baseUri != null && baseUri.IsAbsoluteUri)
            {
                var rootBase = new Uri($"{baseUri.Scheme}://{baseUri.Authority}/");
                AddCandidate(new Uri(rootBase, "apple-touch-icon.png"), 50, "root-favicon");
                AddCandidate(new Uri(rootBase, "favicon.png"), 45, "root-favicon");
                AddCandidate(new Uri(rootBase, "favicon.svg"), 40, "root-favicon");
                AddCandidate(new Uri(rootBase, "favicon.ico"), 35, "root-favicon");
            }

            return bestByUrl.Values
                .OrderByDescending(x => x.Score)
                .ThenBy(x => x.Order)
                .Select(x => (x.Uri, x.Score, x.Source))
                .ToList();
        }

        private static Dictionary<string, string> ParseAttributes(string attrsRaw)
        {
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (Match m in AttrRegex.Matches(attrsRaw ?? ""))
            {
                var key = m.Groups[1].Value;
                var val = m.Groups[2].Success ? m.Groups[2].Value
                    : m.Groups[3].Success ? m.Groups[3].Value
                    : m.Groups[4].Value;
                dict[key] = WebUtility.HtmlDecode(val);
            }
            return dict;
        }

        public static string DetectImageExtension(ReadOnlySpan<byte> bytes)
        {
            if (bytes.Length >= 8 &&
                bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47 &&
                bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A)
            {
                return ".png";
            }

            if (bytes.Length >= 4 &&
                bytes[0] == 0x00 && bytes[1] == 0x00 && bytes[2] == 0x01 && bytes[3] == 0x00)
            {
                return ".ico";
            }

            if (bytes.Length >= 3 &&
                bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
            {
                return ".jpg";
            }

            if (bytes.Length >= 12 &&
                bytes[0] == (byte)'R' && bytes[1] == (byte)'I' && bytes[2] == (byte)'F' && bytes[3] == (byte)'F' &&
                bytes[8] == (byte)'W' && bytes[9] == (byte)'E' && bytes[10] == (byte)'B' && bytes[11] == (byte)'P')
            {
                return ".webp";
            }

            if (bytes.Length >= 6 &&
                bytes[0] == (byte)'G' && bytes[1] == (byte)'I' && bytes[2] == (byte)'F' &&
                bytes[3] == (byte)'8' && (bytes[4] == (byte)'7' || bytes[4] == (byte)'9') && bytes[5] == (byte)'a')
            {
                return ".gif";
            }

            if (bytes.Length >= 4)
            {
                var sampleLen = Math.Min(bytes.Length, 512);
                var head = Encoding.UTF8.GetString(bytes[..sampleLen]).TrimStart('\uFEFF', ' ', '\t', '\r', '\n');
                if (head.StartsWith("<svg", StringComparison.OrdinalIgnoreCase) ||
                    (head.StartsWith("<?xml", StringComparison.OrdinalIgnoreCase) &&
                     head.Contains("<svg", StringComparison.OrdinalIgnoreCase)))
                {
                    return ".svg";
                }
            }

            return null;
        }

        public static async Task<WebsiteIconProbeDto> ProbeWebsiteAsync(string rawUrl, CancellationToken ct = default)
        {
            var normalized = NormalizeHttpUrl(rawUrl);
            var initialUri = new Uri(normalized);
            var defaultName = initialUri.Host.StartsWith("www.", StringComparison.OrdinalIgnoreCase)
                ? initialUri.Host[4..]
                : initialUri.Host;

            var dto = new WebsiteIconProbeDto
            {
                NormalizedUrl = normalized,
                SuggestedName = defaultName,
                IconUrl = "",
                IconPath = "",
                Source = "none"
            };

            string html = "";
            Uri effectiveUri = initialUri;

            try
            {
                using var htmlCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                htmlCts.CancelAfter(TimeSpan.FromSeconds(6));

                using var req = new HttpRequestMessage(HttpMethod.Get, initialUri);
                req.Headers.TryAddWithoutValidation("Accept", "text/html,application/xhtml+xml,*/*;q=0.8");
                using var resp = await Http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, htmlCts.Token).ConfigureAwait(false);
                if (resp.IsSuccessStatusCode)
                {
                    effectiveUri = resp.RequestMessage?.RequestUri ?? initialUri;
                    var mediaType = resp.Content.Headers.ContentType?.MediaType ?? "";
                    if (string.IsNullOrEmpty(mediaType) ||
                        mediaType.Contains("html", StringComparison.OrdinalIgnoreCase) ||
                        mediaType.Contains("xhtml", StringComparison.OrdinalIgnoreCase))
                    {
                        var bytes = await ReadBoundedBytesAsync(resp.Content, MaxHtmlBytes, htmlCts.Token).ConfigureAwait(false);
                        if (bytes.Length > 0)
                        {
                            html = Encoding.UTF8.GetString(bytes);
                            var title = ExtractTitle(html);
                            if (!string.IsNullOrWhiteSpace(title))
                                dto.SuggestedName = title;
                        }
                    }
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch
            {
                // Fall back to root favicon probes.
            }

            var candidates = ExtractIconCandidates(html, effectiveUri);
            foreach (var candidate in candidates.Take(MaxCandidateAttempts))
            {
                if (ct.IsCancellationRequested) break;
                try
                {
                    using var iconCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    iconCts.CancelAfter(TimeSpan.FromSeconds(4));

                    using var req = new HttpRequestMessage(HttpMethod.Get, candidate.Uri);
                    req.Headers.TryAddWithoutValidation("Accept", "image/avif,image/webp,image/png,image/svg+xml,image/x-icon,*/*;q=0.8");
                    using var resp = await Http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, iconCts.Token).ConfigureAwait(false);
                    if (!resp.IsSuccessStatusCode)
                        continue;

                    if (resp.Content.Headers.ContentLength is long len && len > MaxIconBytes)
                        continue;

                    var bytes = await ReadBoundedBytesAsync(resp.Content, MaxIconBytes + 1, iconCts.Token).ConfigureAwait(false);
                    if (bytes.Length == 0 || bytes.Length > MaxIconBytes)
                        continue;

                    var ext = DetectImageExtension(bytes);
                    if (string.IsNullOrEmpty(ext))
                        continue;

                    var savedPath = SaveBytesAtomically(BuildWebIconFileName(effectiveUri.Authority, ext), bytes);
                    dto.IconPath = savedPath;
                    dto.IconUrl = BuildCustomToolIconUrl(savedPath);
                    dto.Source = candidate.Source;
                    return dto;
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested)
                {
                    throw;
                }
                catch
                {
                    // Try next icon candidate.
                }
            }

            return dto;
        }

        public static ImportedToolIconDto ImportLocalIcon(string sourceFilePath)
        {
            var trimmed = (sourceFilePath ?? "").Trim();
            if (string.IsNullOrWhiteSpace(trimmed) || !File.Exists(trimmed))
                throw new FileNotFoundException("所选图标文件不存在。", trimmed);

            var info = new FileInfo(trimmed);
            if (info.Length <= 0 || info.Length > MaxLocalIconBytes)
                throw new InvalidOperationException("图标文件大小无效或超过 5 MB 限制。");

            var bytes = File.ReadAllBytes(trimmed);
            var ext = DetectImageExtension(bytes);
            if (string.IsNullOrEmpty(ext))
                throw new InvalidOperationException("不支持的图标格式，仅支持 PNG、ICO、JPG、WebP、GIF 或 SVG。");

            var hash = Convert.ToHexString(SHA256.HashData(bytes))[..12].ToLowerInvariant();
            var savedPath = SaveBytesAtomically($"local-{hash}{ext}", bytes);
            return new ImportedToolIconDto
            {
                IconPath = savedPath,
                IconUrl = BuildCustomToolIconUrl(savedPath)
            };
        }

        public static string BuildCustomToolIconUrl(string iconPath)
        {
            if (string.IsNullOrWhiteSpace(iconPath))
                return "";

            try
            {
                var full = Path.GetFullPath(iconPath.Trim());
                if (!File.Exists(full))
                    return "";

                if (!IsPathInsideCustomToolIconsDir(full))
                {
                    var imported = ImportLocalIcon(full);
                    return imported.IconUrl;
                }

                var ticks = File.GetLastWriteTimeUtc(full).Ticks;
                return $"https://toolicons.talos.local/{Uri.EscapeDataString(Path.GetFileName(full))}?v={ticks}";
            }
            catch
            {
                return "";
            }
        }

        public static bool IsPathInsideCustomToolIconsDir(string filePath)
        {
            if (string.IsNullOrWhiteSpace(filePath)) return false;
            try
            {
                var dir = Path.GetFullPath(LauncherPaths.CustomToolIconsDir)
                    .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                    + Path.DirectorySeparatorChar;
                var candidate = Path.GetFullPath(filePath);
                return candidate.StartsWith(dir, StringComparison.OrdinalIgnoreCase);
            }
            catch
            {
                return false;
            }
        }

        private static string BuildWebIconFileName(string authority, string ext)
        {
            var hash = Convert.ToHexString(
                SHA256.HashData(Encoding.UTF8.GetBytes((authority ?? "").ToLowerInvariant())))[..12]
                .ToLowerInvariant();
            return $"web-{hash}{ext}";
        }

        private static string SaveBytesAtomically(string fileName, byte[] bytes)
        {
            Directory.CreateDirectory(LauncherPaths.CustomToolIconsDir);
            var targetPath = Path.Combine(LauncherPaths.CustomToolIconsDir, fileName);
            var tempPath = targetPath + $".{Guid.NewGuid():N}.tmp";
            File.WriteAllBytes(tempPath, bytes);
            File.Move(tempPath, targetPath, overwrite: true);
            return targetPath;
        }

        private static async Task<byte[]> ReadBoundedBytesAsync(HttpContent content, int maxBytes, CancellationToken ct)
        {
            await using var stream = await content.ReadAsStreamAsync(ct).ConfigureAwait(false);
            using var ms = new MemoryStream();
            var buffer = new byte[8192];
            int remaining = maxBytes;
            while (remaining > 0)
            {
                var read = await stream.ReadAsync(buffer.AsMemory(0, Math.Min(buffer.Length, remaining)), ct).ConfigureAwait(false);
                if (read == 0) break;
                ms.Write(buffer, 0, read);
                remaining -= read;
            }
            return ms.ToArray();
        }
    }
}
