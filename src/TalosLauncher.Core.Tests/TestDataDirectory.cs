using System;
using System.IO;
using System.Runtime.CompilerServices;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Tests;

internal static class TestDataDirectory
{
    internal static string Root { get; private set; }
    internal static string ProductConfigDir { get; private set; }

    // A fixture constructor is too late for static paths cached during discovery.
    [ModuleInitializer]
    internal static void Initialize()
    {
        var directory = Directory.CreateTempSubdirectory("Talos-CoreTests-");
        Root = directory.FullName;
        AppDomain.CurrentDomain.ProcessExit += (_, _) =>
        {
            try { directory.Delete(recursive: true); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                Console.Error.WriteLine($"Cannot remove test directory {directory.FullName}: {ex.Message}");
            }
        };

        ProductConfigDir = LauncherPaths.DefaultConfigDir;
        LauncherPaths.UseIsolatedDataRoot(Root);
        VerifyIsolation();
    }

    // Keep the ConfigHelper type initializer behind the environment override.
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static void VerifyIsolation()
    {
        if (!string.Equals(ConfigHelper.ConfigDir, Path.Combine(Root, "TalosLauncher"), StringComparison.OrdinalIgnoreCase) ||
            !string.Equals(LauncherPaths.LegacyXelConfigDir, Path.Combine(Root, "XelLauncher"), StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Refusing to run Core tests outside their temporary data directory.");
    }
}
