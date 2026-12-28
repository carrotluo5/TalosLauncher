using System;
using System.Collections.Generic;
using System.Linq;
using TalosLauncher.Core.Models;
using KitMirrorEndpoint = LauncherKit.Core.Updates.AppUpdateMirrorEndpoint;
using KitMirrors = LauncherKit.Core.Updates.AppUpdateMirrors;

namespace TalosLauncher.Core.Services
{
    public sealed partial class AppUpdateService
    {
        public const string AutoMirrorId = KitMirrors.AutoMirrorId;
        public const string DirectMirrorId = KitMirrors.DirectMirrorId;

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

            internal KitMirrorEndpoint ToKit() =>
                new(Id, Name, Description, Prefix, SupportsApi, SupportsAssets);
        }

        internal static readonly UpdateMirrorEndpoint DirectEndpoint = FromKit(KitMirrors.DirectEndpoint);

        internal static readonly IReadOnlyList<UpdateMirrorEndpoint> DefaultMirrors =
            KitMirrors.DefaultMirrors.Select(FromKit).ToList();

        public static string NormalizeMirrorMode(string value) =>
            KitMirrors.NormalizeMirrorMode(value);

        internal static string NormalizeMirrorMode(string value, IReadOnlyList<UpdateMirrorEndpoint> mirrors) =>
            KitMirrors.NormalizeMirrorMode(value, mirrors?.Select(m => m.ToKit()).ToList());

        public static List<UpdateMirrorOptionDto> GetMirrorOptions() =>
            KitMirrors.GetMirrorOptions()
                .Select(opt => new UpdateMirrorOptionDto
                {
                    Id = opt.Id,
                    Name = opt.Name,
                    Description = opt.Description
                })
                .ToList();

        internal static IReadOnlyList<UpdateMirrorEndpoint> ResolveEndpoints(
            string mode,
            bool forApi,
            IReadOnlyList<UpdateMirrorEndpoint> mirrors = null,
            string preferredMirrorId = null) =>
            KitMirrors.ResolveEndpoints(
                    mode,
                    forApi,
                    mirrors?.Select(m => m.ToKit()).ToList(),
                    preferredMirrorId)
                .Select(FromKit)
                .ToList();

        private static UpdateMirrorEndpoint FromKit(KitMirrorEndpoint endpoint) =>
            new(
                endpoint.Id,
                endpoint.Name,
                endpoint.Description,
                endpoint.Prefix,
                endpoint.SupportsApi,
                endpoint.SupportsAssets);
    }
}
