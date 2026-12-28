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
$versionNodes = @(([xml](Get-Content -LiteralPath (Join-Path $root 'Directory.Build.props') -Raw)).SelectNodes('/Project/PropertyGroup/Version'))
if ($versionNodes.Count -ne 1) {
    throw 'Directory.Build.props must define exactly one Version element in X.Y.Z format.'
}
$version = $versionNodes[0].InnerText.Trim()
if ($version -notmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') {
    throw 'Directory.Build.props must define a stable version in X.Y.Z format.'
}
if ($GitHubRepository -notmatch '^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$') {
    throw 'GitHubRepository must be a GitHub owner/repository name.'
}

$PublishDirectory = (Resolve-Path -LiteralPath $PublishDirectory).ProviderPath
$OutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
$InnoCompiler = (Resolve-Path -LiteralPath $InnoCompiler).ProviderPath
$publishPrefix = $PublishDirectory.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
if ($OutputDirectory -eq $PublishDirectory -or $OutputDirectory.StartsWith($publishPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The package output directory must be outside the published application directory.'
}

$publishRoot = Get-Item -LiteralPath $PublishDirectory
if ($publishRoot.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw "The application directory is a link: $PublishDirectory"
}
$linkedItem = Get-ChildItem -LiteralPath $PublishDirectory -Recurse -Force |
    Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } |
    Select-Object -First 1
if ($linkedItem) {
    throw "Published application contains a link: $($linkedItem.FullName)"
}
foreach ($path in @('logs', 'load', 'config.json', 'talos-ui.json', 'WebView2', 'CustomMedia', 'GameCovers')) {
    if (Test-Path -LiteralPath (Join-Path $PublishDirectory $path)) {
        throw "Runtime data must be excluded from release packages: $path"
    }
}

foreach ($path in @(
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
)) {
    if (!(Test-Path -LiteralPath (Join-Path $PublishDirectory $path) -PathType Leaf)) {
        throw "Release requires a complete self-contained win-x64 publish. Missing: $path"
    }
}
foreach ($name in @('WebView2Loader.dll', 'libSkiaSharp.dll')) {
    $runtimePath = Join-Path $PublishDirectory "runtimes\win-x64\native\$name"
    if (!(Test-Path -LiteralPath (Join-Path $PublishDirectory $name) -PathType Leaf) -and
        !(Test-Path -LiteralPath $runtimePath -PathType Leaf)) {
        throw "Missing x64 native dependency: $name"
    }
}

$productVersion = (Get-Item -LiteralPath (Join-Path $PublishDirectory 'TalosLauncher.dll')).VersionInfo.ProductVersion
if (!$productVersion -or ($productVersion -split '\+', 2)[0] -cne $version) {
    throw "Published application version '$productVersion' does not match $version."
}

function Copy-PackageNotices([string]$Name, [string]$PackagePath) {
    $packageDirectory = $assets.packageFolders.PSObject.Properties.Name |
        ForEach-Object { Join-Path $_ $PackagePath } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Container } |
        Select-Object -First 1
    if (!$packageDirectory) { throw "Cannot find the restored package for $Name." }
    $documents = @(Get-ChildItem -LiteralPath $packageDirectory -File |
        Where-Object Name -Match '^(LICENSE|NOTICE|THIRD[-_ ]?PARTY[-_ ]?NOTICES)')
    if (!$documents.Count) { throw "No license documents found in $Name." }
    $target = Join-Path $notices $Name
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    foreach ($document in $documents) {
        Copy-Item -LiteralPath $document.FullName -Destination $target
    }
}

New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$stem = "TalosLauncher-$version-win-x64"
$updateArchive = Join-Path $OutputDirectory "$stem-update.zip"
$checksumFile = "$updateArchive.sha256"
$setupFile = Join-Path $OutputDirectory "$stem-setup.exe"
foreach ($file in @($updateArchive, $checksumFile, $setupFile)) {
    if (Test-Path -LiteralPath $file) {
        throw "The release artifact already exists: $file"
    }
}

$outputRoot = (Get-Item -LiteralPath $OutputDirectory).FullName
$payloadDirectory = Join-Path $outputRoot ('.talos-payload-' + [Guid]::NewGuid().ToString('N'))
$payloadPrefix = $payloadDirectory + [IO.Path]::DirectorySeparatorChar
New-Item -ItemType Directory -Path $payloadDirectory | Out-Null
try {
    $manifestPath = 'Resources/ReleaseManifest.json'
    $excludedPaths = @(
        'Microsoft.Web.WebView2.Core.xml',
        'Microsoft.Web.WebView2.WinForms.xml',
        'Microsoft.Web.WebView2.Wpf.xml',
        $manifestPath
    )
    foreach ($file in Get-ChildItem -LiteralPath $PublishDirectory -File -Recurse -Force) {
        $relativePath = $file.FullName.Substring($publishPrefix.Length).Replace('\', '/')
        if ($file.Extension -eq '.pdb' -or $relativePath -in $excludedPaths) { continue }
        $target = Join-Path $payloadDirectory $relativePath
        [IO.Directory]::CreateDirectory((Split-Path -Parent $target)) | Out-Null
        Copy-Item -LiteralPath $file.FullName -Destination $target
    }

    foreach ($file in @('LICENSE', 'NOTICE')) {
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination (Join-Path $payloadDirectory $file)
    }

    $notices = Join-Path $payloadDirectory 'Resources\ThirdPartyNotices'
    New-Item -ItemType Directory -Force -Path $notices | Out-Null
    $plugin = Join-Path $root 'third_party\Hi3Helper.Plugin.Hypergryph'
    $pluginLicenses = @{
        'Hi3Helper.Plugin.Hypergryph.txt' = 'LICENSE'
        'Hi3Helper.Plugin.Core.txt' = 'Hi3Helper.Plugin.Core\LICENSE'
        'SevenZipExtractor.txt' = 'SevenZipExtractor\LICENSE'
    }
    foreach ($license in $pluginLicenses.GetEnumerator()) {
        Copy-Item -LiteralPath (Join-Path $plugin $license.Value) -Destination (Join-Path $notices $license.Key)
    }

    $assetsFile = Join-Path $root 'src\TalosLauncher.Host\obj\project.assets.json'
    $assets = Get-Content -LiteralPath $assetsFile -Raw | ConvertFrom-Json
    foreach ($name in @('SkiaSharp', 'SkiaSharp.NativeAssets.Win32', 'Microsoft.Web.WebView2')) {
        $library = $assets.libraries.PSObject.Properties |
            Where-Object { $_.Name.StartsWith("$name/", [StringComparison]::OrdinalIgnoreCase) } |
            Select-Object -First 1
        if (!$library) { throw "Cannot find $name in the restored host dependencies." }
        Copy-PackageNotices $name $library.Value.path
    }
    $runtimeConfig = Get-Content -LiteralPath (Join-Path $payloadDirectory 'TalosLauncher.runtimeconfig.json') -Raw | ConvertFrom-Json
    foreach ($framework in $runtimeConfig.runtimeOptions.includedFrameworks) {
        $runtimePackage = "$($framework.name.ToLowerInvariant()).runtime.win-x64/$($framework.version)"
        Copy-PackageNotices $framework.name $runtimePackage
    }

    [string[]]$manifestPaths = @(Get-ChildItem -LiteralPath $payloadDirectory -File -Recurse -Force | ForEach-Object {
        $_.FullName.Substring($payloadPrefix.Length).Replace('\', '/')
    })
    [Array]::Sort($manifestPaths, [StringComparer]::OrdinalIgnoreCase)
    $manifest = [ordered]@{
        schemaVersion = 1
        files = @(foreach ($path in $manifestPaths) {
            [ordered]@{
                path = $path
                sha256 = (Get-FileHash -LiteralPath (Join-Path $payloadDirectory $path) -Algorithm SHA256).Hash
            }
        })
    }
    $manifestJson = $manifest | ConvertTo-Json -Depth 4
    [IO.File]::WriteAllText((Join-Path $payloadDirectory $manifestPath), $manifestJson, [Text.UTF8Encoding]::new($false))

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory(
        $payloadDirectory, $updateArchive, [IO.Compression.CompressionLevel]::Optimal, $false)
    $checksum = (Get-FileHash -LiteralPath $updateArchive -Algorithm SHA256).Hash
    "$checksum  $([IO.Path]::GetFileName($updateArchive))" | Set-Content -LiteralPath $checksumFile -Encoding ascii

    $setupScript = Join-Path $root 'installer\TalosLauncher.iss'
    & $InnoCompiler "/DAppVersion=$version" "/DGitHubRepository=$GitHubRepository" "/DPayloadDirectory=$payloadDirectory" "/DOutputDirectory=$OutputDirectory" $setupScript
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if (!(Test-Path -LiteralPath $setupFile -PathType Leaf)) {
        throw "Inno Setup did not create $setupFile."
    }
}
finally {
    $payload = Get-Item -LiteralPath $payloadDirectory
    if ($payload.Parent.FullName -ne $outputRoot -or ($payload.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Invalid release staging directory: $payloadDirectory"
    }
    Remove-Item -LiteralPath $payload.FullName -Recurse -Force
}

Write-Host "Packaged TalosLauncher $version for Windows x64 in $OutputDirectory."
