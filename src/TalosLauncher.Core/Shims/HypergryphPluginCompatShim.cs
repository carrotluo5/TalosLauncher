using System;
using System.Net.Http;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using Hi3Helper.Plugin.Core.Management;

namespace Hi3Helper.Plugin.Endfield.Management.PresetConfig
{
    /// <summary>
    /// Compatibility alias for Xel-Launcher's reference to EndfieldGooglePlayPresetConfig,
    /// which corresponds to EndfieldPlayPresetConfig in misaka10843/Hi3Helper.Plugin.Hypergryph.
    /// </summary>
    public sealed class EndfieldGooglePlayPresetConfig : EndfieldPlayPresetConfig
    {
    }
}

namespace Hi3Helper.Hypergryph.Core.Management
{
    public readonly record struct HgPendingIdentity(string AppCode, string Channel, string SubChannel);

    /// <summary>
    /// Compatibility shim bridging Xel-Launcher's HgGameMaintenance calls to
    /// misaka10843/Hi3Helper.Plugin.Hypergryph's HgGameRepairer and HgGameManager.
    /// </summary>
    public static class HgGameMaintenance
    {
        private static readonly MethodInfo InitAsyncInnerMethod =
            typeof(HgGameManager).GetMethod(
                "InitAsyncInner",
                BindingFlags.Instance | BindingFlags.NonPublic,
                binder: null,
                types: new[] { typeof(bool), typeof(CancellationToken), typeof(bool), typeof(string) },
                modifiers: null)
            ?? throw new MissingMethodException(typeof(HgGameManager).FullName, "InitAsyncInner");

        private static readonly MethodInfo GetFullResourceBaseUrlMethod =
            typeof(HgGameManager).GetMethod(
                "GetFullResourceBaseUrl",
                BindingFlags.Instance | BindingFlags.NonPublic,
                binder: null,
                types: new[] { typeof(string) },
                modifiers: null)
            ?? throw new MissingMethodException(typeof(HgGameManager).FullName, "GetFullResourceBaseUrl");

        public static bool HasPendingUpdate(string installPath) => false;

        public static HgPendingIdentity? GetPendingIdentity(string rootPath) => null;

        public static async Task RepairAsync(
            HttpClient httpClient,
            HgGameManager manager,
            string installPath,
            InstallProgressDelegate progress,
            InstallProgressStateDelegate report,
            CancellationToken ct)
        {
            ArgumentNullException.ThrowIfNull(httpClient);
            ArgumentNullException.ThrowIfNull(manager);

            var initTask = (Task<int>)InitAsyncInnerMethod.Invoke(
                manager,
                new object[] { true, ct, true, installPath })!;

            var initCode = await initTask.ConfigureAwait(false);
            if (initCode != 0)
            {
                throw new InvalidOperationException("Cannot obtain game resource information for verification.");
            }

            var resourceBaseUrl = (string)GetFullResourceBaseUrlMethod.Invoke(
                manager,
                new object[] { installPath });

            var repairer = new HgGameRepairer(httpClient, resourceBaseUrl, installPath);
            await repairer.StartRepairAsync(progress, report, ct).ConfigureAwait(false);
        }
    }
}
