using System;
using System.Collections.Generic;
using System.Linq;
using TalosLauncher.Core.Models;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        public const string AutoMirrorId = "auto";
        public const string DirectMirrorId = "direct";

        internal sealed record UpdateMirrorEndpoint(
            string Id,
            string Name,
            string Description,
            string Prefix,
            bool SupportsApi,
            bool SupportsAssets)
        {
            public bool IsMirror => Prefix != null;
            public string Host { get; } = Prefix == null ? null : new Uri(Prefix).Host;
            public Uri BuildUri(Uri original) => Prefix == null ? original : new Uri(Prefix + original.AbsoluteUri);
        }

        internal static readonly UpdateMirrorEndpoint DirectEndpoint = new(
            DirectMirrorId,
            "GitHub 直连",
            "跳过加速镜像，直接连接 GitHub 官方源",
            Prefix: null,
            SupportsApi: true,
            SupportsAssets: true);

        internal static readonly IReadOnlyList<UpdateMirrorEndpoint> DefaultMirrors =
        [
            new("edgeone", "gh-proxy (EdgeOne)", "默认首选，支持更新检查与下载加速", "https://edgeone.gh-proxy.org/", SupportsApi: true, SupportsAssets: true),
            new("wget-la", "wget.la", "独立节点，支持更新检查与下载加速", "https://wget.la/", SupportsApi: true, SupportsAssets: true),
            new("hk", "gh-proxy (香港)", "香港节点，支持更新检查与下载加速", "https://hk.gh-proxy.org/", SupportsApi: true, SupportsAssets: true),
            new("gh-proxy", "gh-proxy (主站)", "主站节点，支持更新检查与下载加速", "https://gh-proxy.org/", SupportsApi: true, SupportsAssets: true),
            new("ghproxy-net", "ghproxy.net", "备用下载镜像（检查更新仍走支持 API 的源或直连）", "https://ghproxy.net/", SupportsApi: false, SupportsAssets: true),
            new("ghproxy-vip", "ghproxy.vip", "备用下载镜像（检查更新仍走支持 API 的源或直连）", "https://ghproxy.vip/", SupportsApi: false, SupportsAssets: true),
        ];

        public static string NormalizeMirrorMode(string value) =>
            NormalizeMirrorMode(value, DefaultMirrors);

        internal static string NormalizeMirrorMode(string value, IReadOnlyList<UpdateMirrorEndpoint> mirrors)
        {
            var trimmed = value?.Trim();
            if (string.IsNullOrEmpty(trimmed) ||
                string.Equals(trimmed, AutoMirrorId, StringComparison.OrdinalIgnoreCase))
                return AutoMirrorId;
            if (string.Equals(trimmed, DirectMirrorId, StringComparison.OrdinalIgnoreCase))
                return DirectMirrorId;

            var match = mirrors?.FirstOrDefault(m => string.Equals(m.Id, trimmed, StringComparison.OrdinalIgnoreCase));
            return match != null ? match.Id : AutoMirrorId;
        }

        public static List<UpdateMirrorOptionDto> GetMirrorOptions()
        {
            var options = new List<UpdateMirrorOptionDto>(DefaultMirrors.Count + 2)
            {
                new()
                {
                    Id = AutoMirrorId,
                    Name = "自动优选（推荐）",
                    Description = "默认优先使用内置加速镜像，失败时自动切换并以 GitHub 直连兜底"
                }
            };

            foreach (var mirror in DefaultMirrors)
            {
                options.Add(new UpdateMirrorOptionDto
                {
                    Id = mirror.Id,
                    Name = mirror.Name,
                    Description = mirror.Description
                });
            }

            options.Add(new UpdateMirrorOptionDto
            {
                Id = DirectMirrorId,
                Name = "仅 GitHub 直连",
                Description = DirectEndpoint.Description
            });

            return options;
        }

        internal static IReadOnlyList<UpdateMirrorEndpoint> ResolveEndpoints(
            string mode,
            bool forApi,
            IReadOnlyList<UpdateMirrorEndpoint> mirrors = null,
            string preferredMirrorId = null)
        {
            var list = mirrors ?? DefaultMirrors;
            var normalized = NormalizeMirrorMode(mode, list);
            if (normalized == DirectMirrorId)
                return [DirectEndpoint];

            var capable = list.Where(m => forApi ? m.SupportsApi : m.SupportsAssets).ToList();
            var ordered = new List<UpdateMirrorEndpoint>(capable.Count + 1);
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            void Add(UpdateMirrorEndpoint endpoint)
            {
                if (endpoint != null && seen.Add(endpoint.Id))
                    ordered.Add(endpoint);
            }

            if (normalized != AutoMirrorId)
                Add(capable.FirstOrDefault(m => string.Equals(m.Id, normalized, StringComparison.OrdinalIgnoreCase)));

            if (!string.IsNullOrWhiteSpace(preferredMirrorId))
                Add(capable.FirstOrDefault(m => string.Equals(m.Id, preferredMirrorId, StringComparison.OrdinalIgnoreCase)));

            foreach (var mirror in capable)
                Add(mirror);

            ordered.Add(DirectEndpoint);
            return ordered;
        }
    }
}
