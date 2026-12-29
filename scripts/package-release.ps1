param(
    [Parameter(Mandatory)]
    [string]$PublishDirectory,
    [Parameter(Mandatory)]
    [string]$OutputDirectory,
    [Parameter(Mandatory)]
    [string]$InnoCompiler,
    [Parameter(Mandatory)]
    [string]$GitHubRepository
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
& (Join-Path $root 'shared\launcher-kit\scripts\package-windows-release.ps1') `
    -AppRoot $root `
    -AppName 'TalosLauncher' `
    -PublishDirectory $PublishDirectory `
    -OutputDirectory $OutputDirectory `
    -InnoCompiler $InnoCompiler `
    -GitHubRepository $GitHubRepository `
    -InnoScriptPath 'installer\TalosLauncher.iss' `
    -AssetsFilePath 'src\TalosLauncher.Host\obj\project.assets.json' `
    -ForbiddenRuntimePaths @('logs', 'load', 'config.json', 'talos-ui.json', 'WebView2', 'CustomMedia', 'GameCovers') `
    -RequiredFiles @(
        'TalosLauncher.exe',
        'TalosLauncher.dll',
        'TalosLauncher.Core.dll',
        'LauncherKit.Core.dll',
        'LauncherKit.Host.Wpf.dll',
        'TalosLauncher.runtimeconfig.json',
        'TalosLauncher.deps.json',
        'wwwroot\index.html',
        'Lib\7z.dll',
        'Lib\win-x64\libzstd.dll',
        'coreclr.dll',
        'hostfxr.dll',
        'hostpolicy.dll'
    ) `
    -RequiredNativeDlls @('WebView2Loader.dll', 'libSkiaSharp.dll') `
    -NuGetNoticePackages @('SkiaSharp', 'SkiaSharp.NativeAssets.Win32', 'Microsoft.Web.WebView2') `
    -ExtraNotices @{
        'Hi3Helper.Plugin.Hypergryph.txt' = 'third_party\Hi3Helper.Plugin.Hypergryph\LICENSE'
        'Hi3Helper.Plugin.Core.txt' = 'third_party\Hi3Helper.Plugin.Hypergryph\Hi3Helper.Plugin.Core\LICENSE'
        'SevenZipExtractor.txt' = 'third_party\Hi3Helper.Plugin.Hypergryph\SevenZipExtractor\LICENSE'
    } `
    -PayloadTempPrefix '.talos-payload-'
exit $LASTEXITCODE
