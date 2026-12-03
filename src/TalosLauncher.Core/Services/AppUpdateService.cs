using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace TalosLauncher.Core.Services
{
    public sealed record AppUpdateInfo(
        string CurrentVersion,
        string LatestVersion,
        bool Available,
        string ReleaseUrl,
        DateTimeOffset? PublishedAtUtc,
        long DownloadBytes);

    public sealed partial class AppUpdateService
    {
        private const int ReleaseMetadataLimit = 2 * 1024 * 1024;
        private const int ChecksumLimit = 512;
        private const long PackageSizeLimit = 256L * 1024 * 1024;
        private static readonly HttpClient Http = CreateHttpClient();
        private readonly string _repository;
        private readonly Version _currentVersion;
        private readonly SemaphoreSlim _preparation = new(1, 1);
        private PreparedUpdate _prepared;

        public AppUpdateService(string repository, string currentVersion)
        {
            _repository = repository?.Trim() ?? "";
            if (_repository.Length > 0 && !Regex.IsMatch(_repository, @"\A[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.-]+\z"))
                throw new ArgumentException("GitHub 更新仓库应使用 owner/repository 格式。", nameof(repository));
            _currentVersion = ParseVersion(currentVersion)
                ?? throw new ArgumentException("启动器版本应使用主版本.次版本.修订号格式。", nameof(currentVersion));
        }

        public async Task<AppUpdateInfo> CheckAsync(CancellationToken ct = default) =>
            (await GetLatestReleaseAsync(ct).ConfigureAwait(false)).Info;

        public async Task<AppUpdateInfo> PrepareAsync(CancellationToken ct = default)
        {
            if (!await _preparation.WaitAsync(0, ct).ConfigureAwait(false))
                throw new InvalidOperationException("正在准备更新，请稍候。");
            string directory = null;
            try
            {
                var release = await GetLatestReleaseAsync(ct).ConfigureAwait(false);
                if (!release.Info.Available)
                {
                    ClearPrepared();
                    return release.Info;
                }

                if (_prepared?.Info.LatestVersion == release.Info.LatestVersion &&
                    File.Exists(Path.Combine(_prepared.Directory, PackageFileName)))
                    return _prepared.Info;

                ClearPrepared();
                var stage = CreateStage();
                directory = stage.Directory;

                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeout.CancelAfter(TimeSpan.FromMinutes(20));
                var checksum = await ReadSmallAssetAsync(release.ChecksumUrl, timeout.Token).ConfigureAwait(false);
                var expectedHash = ParseChecksum(checksum, release.PackageName);
                await DownloadPackageAsync(release, directory, expectedHash, timeout.Token).ConfigureAwait(false);
                var prepared = new PreparedUpdate(stage.Id, directory, expectedHash, release.Info);
                _prepared = prepared;
                directory = null;
                return prepared.Info;
            }
            finally
            {
                if (directory != null) TryDeleteStage(directory);
                _preparation.Release();
            }
        }

        private async Task<Release> GetLatestReleaseAsync(CancellationToken ct)
        {
            if (string.IsNullOrEmpty(_repository))
                throw new InvalidOperationException("此构建尚未配置 GitHub 更新仓库。");

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(20));
            var apiUri = new Uri($"https://api.github.com/repos/{_repository}/releases/latest");
            using var request = new HttpRequestMessage(HttpMethod.Get, apiUri);
            request.Headers.Accept.ParseAdd("application/vnd.github+json");
            request.Headers.Add("X-GitHub-Api-Version", "2022-11-28");
            using var response = await Http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token).ConfigureAwait(false);
            if (response.StatusCode == HttpStatusCode.NotFound)
                throw new InvalidOperationException("GitHub 更新仓库尚无公开发行版，或更新仓库无法访问。");
            if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests)
                throw new InvalidOperationException("GitHub 更新检查暂时受限，请稍后重试。");
            response.EnsureSuccessStatusCode();

            await using var data = await response.Content.ReadAsStreamAsync(timeout.Token).ConfigureAwait(false);
            using var buffer = new MemoryStream();
            await CopyBoundedAsync(data, buffer, ReleaseMetadataLimit, timeout.Token).ConfigureAwait(false);
            using var json = JsonDocument.Parse(buffer.ToArray());
            return ParseRelease(json.RootElement, _repository, _currentVersion);
        }

        internal static AppUpdateInfo ReadReleaseInfo(string json, string repository, string currentVersion)
        {
            using var document = JsonDocument.Parse(json);
            return ParseRelease(document.RootElement, repository, ParseVersion(currentVersion)).Info;
        }

        private static Release ParseRelease(JsonElement json, string repository, Version current)
        {
            var tag = json.GetProperty("tag_name").GetString();
            var version = tag?.StartsWith('v') == true ? ParseVersion(tag[1..]) : null;
            if (version == null || json.GetProperty("draft").GetBoolean() || json.GetProperty("prerelease").GetBoolean())
                return new Release(new AppUpdateInfo(current.ToString(), null, false, null, null, 0), null, null, null);

            var publishedAt = json.TryGetProperty("published_at", out var timestamp) &&
                              timestamp.ValueKind == JsonValueKind.String &&
                              timestamp.TryGetDateTimeOffset(out var parsedTimestamp)
                ? parsedTimestamp
                : (DateTimeOffset?)null;
            var releaseUrl = $"https://github.com/{repository}/releases/tag/{tag}";
            var info = new AppUpdateInfo(current.ToString(), version.ToString(), version > current, releaseUrl, publishedAt, 0);
            if (!info.Available)
                return new Release(info, null, null, null);

            var packageName = $"TalosLauncher-{version}-win-x64-update.zip";
            var checksumName = packageName + ".sha256";
            var assets = json.GetProperty("assets").EnumerateArray().ToArray();
            var package = FindAsset(assets, repository, tag, packageName, PackageSizeLimit);
            var checksum = FindAsset(assets, repository, tag, checksumName, ChecksumLimit);
            return new Release(info with { DownloadBytes = package.Size }, packageName, package.Url, checksum.Url);
        }

        private static (Uri Url, long Size) FindAsset(JsonElement[] assets, string repository, string tag, string name, long limit)
        {
            var matches = assets.Where(asset => asset.GetProperty("name").GetString() == name).ToArray();
            var expectedUrl = $"https://github.com/{repository}/releases/download/{tag}/{name}";
            if (matches.Length != 1 ||
                !string.Equals(matches[0].GetProperty("browser_download_url").GetString(), expectedUrl, StringComparison.OrdinalIgnoreCase) ||
                !matches[0].GetProperty("size").TryGetInt64(out var size) || size <= 0 || size > limit)
                throw new InvalidDataException("GitHub 发行版缺少有效的更新包或 SHA-256 校验文件。");
            return (new Uri(expectedUrl), size);
        }

        private static async Task<string> ReadSmallAssetAsync(Uri url, CancellationToken ct)
        {
            using var response = await GetAssetAsync(url, ct).ConfigureAwait(false);
            using var buffer = new MemoryStream();
            await using var stream = await response.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
            await CopyBoundedAsync(stream, buffer, ChecksumLimit, ct).ConfigureAwait(false);
            return Encoding.UTF8.GetString(buffer.ToArray()).TrimStart('\uFEFF');
        }

        private static async Task DownloadPackageAsync(Release release, string directory, byte[] expectedHash, CancellationToken ct)
        {
            var path = Path.Combine(directory, PackageFileName);
            using var response = await GetAssetAsync(release.PackageUrl, ct).ConfigureAwait(false);
            await using var source = await response.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
            await using var target = new FileStream(path, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 81920, FileOptions.Asynchronous);
            var bytes = await CopyBoundedAsync(source, target, release.Info.DownloadBytes, ct).ConfigureAwait(false);
            if (bytes != release.Info.DownloadBytes)
                throw new InvalidDataException("更新包下载不完整。");
            target.Position = 0;
            var hash = await SHA256.HashDataAsync(target, ct).ConfigureAwait(false);
            if (!CryptographicOperations.FixedTimeEquals(hash, expectedHash))
                throw new InvalidDataException("更新包 SHA-256 校验失败。");
            target.Position = 0;
            ValidateArchive(target);
        }

        private static async Task<HttpResponseMessage> GetAssetAsync(Uri uri, CancellationToken ct)
        {
            for (var attempt = 0; attempt < 4; attempt++)
            {
                var response = await Http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
                if (response.IsSuccessStatusCode)
                    return response;
                using (response)
                {
                    var location = response.Headers.Location;
                    if ((int)response.StatusCode is not (301 or 302 or 303 or 307 or 308) ||
                        location?.IsAbsoluteUri != true || location.Scheme != Uri.UriSchemeHttps ||
                        !location.IsDefaultPort || !string.IsNullOrEmpty(location.UserInfo) ||
                        location.Host is not ("release-assets.githubusercontent.com" or
                            "objects.githubusercontent.com" or "github-releases.githubusercontent.com"))
                        throw new HttpRequestException("GitHub 更新包下载失败。", null, response.StatusCode);
                    uri = location;
                }
            }
            throw new HttpRequestException("GitHub 更新包下载重定向过多。");
        }

        private static async Task<long> CopyBoundedAsync(Stream source, Stream destination, long limit, CancellationToken ct)
        {
            var buffer = new byte[81920];
            long total = 0;
            int count;
            while ((count = await source.ReadAsync(buffer.AsMemory(), ct).ConfigureAwait(false)) > 0)
            {
                if (count > limit - total)
                    throw new InvalidDataException("GitHub 更新响应超过允许的大小。");
                await destination.WriteAsync(buffer.AsMemory(0, count), ct).ConfigureAwait(false);
                total += count;
            }
            return total;
        }

        internal static byte[] ParseChecksum(string text, string fileName)
        {
            var match = Regex.Match(text.Trim(), @"\A([a-fA-F0-9]{64})[ \t]+\*?([^\r\n]+)\z");
            if (!match.Success || !string.Equals(match.Groups[2].Value, fileName, StringComparison.Ordinal))
                throw new InvalidDataException("更新包的 SHA-256 文件格式无效。");
            return Convert.FromHexString(match.Groups[1].Value);
        }

        private static Version ParseVersion(string value) =>
            value != null && Regex.IsMatch(value, @"\A(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\z") &&
            Version.TryParse(value, out var version) ? version : null;

        private static HttpClient CreateHttpClient()
        {
            var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
            client.Timeout = Timeout.InfiniteTimeSpan;
            client.DefaultRequestHeaders.UserAgent.ParseAdd("TalosLauncher");
            return client;
        }

        private void ClearPrepared()
        {
            if (_prepared == null) return;
            TryDeleteStage(_prepared.Directory);
            _prepared = null;
        }

        private sealed record Release(AppUpdateInfo Info, string PackageName, Uri PackageUrl, Uri ChecksumUrl);
        private sealed record PreparedUpdate(string Id, string Directory, byte[] Hash, AppUpdateInfo Info);
    }
}
