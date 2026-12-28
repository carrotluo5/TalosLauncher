param([switch]$NoRestore)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$frontendDir = Join-Path $root 'frontend'

Write-Host '[1/5] Verifying third-party plugin, GC delegate-rooting patch, and LauncherKit guardrails...'
& (Join-Path $PSScriptRoot 'bootstrap-third-party.ps1') -VerifyOnly
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& (Join-Path $root 'shared\launcher-kit\scripts\check-kit-sync.ps1') -RepoRoot $root -SkipFetch
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& (Join-Path $root 'shared\launcher-kit\scripts\check-no-backdrop-filter.ps1') -Paths (Join-Path $root 'frontend\src')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$localTypeScript = Join-Path $frontendDir 'node_modules\.bin\tsc.cmd'
if (-not (Test-Path -LiteralPath $localTypeScript -PathType Leaf)) {
    throw 'Frontend dependencies are missing. Run npm.cmd ci from the frontend directory before building.'
}

Write-Host '[2/5] Testing and building React + Tailwind frontend bundle...'
Push-Location $frontendDir
try {
    & npm.cmd test
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
finally {
    Pop-Location
}

Write-Host '[3/5] Cleaning previous test build and workspace bin artifacts...'
# Only the repository-local test output directory may be cleaned. Keep load/, logs/ and user files.
$testRoot = Join-Path $root 'TalosLauncher'
$testExe = Join-Path $testRoot 'TalosLauncher.exe'
if (Test-Path -LiteralPath $testRoot) {
    $testFolder = Get-Item -LiteralPath $testRoot -Force
    if (!$testFolder.PSIsContainer -or $testFolder.FullName -ne $testRoot -or
        (Resolve-Path -LiteralPath $testRoot).ProviderPath -ne $testRoot -or
        $testFolder.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw "Unexpected test deployment directory: $testRoot"
    }
    if (Get-Process -Name TalosLauncher -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $testExe }) {
        throw "$testExe is in use. Close the test build before deploying."
    }

    $buildDirs = @('en-US', 'Lib', 'Resources', 'runtimes', 'wwwroot')
    $buildFiles = '^(TalosLauncher(\..+)?|LauncherKit(\..+)?|Arknights|Endfield|Hi3Helper\..+|Hypergryph\..+|Microsoft\..+|SevenZipExtractor|SharpHDiffPatch\.Core|SkiaSharp|System\.IO\.Hashing|WinRT\.Runtime|ZstdSharp)\.(exe|dll|pdb|xml|deps\.json|runtimeconfig\.json)$'
    $artifacts = @(Get-ChildItem -LiteralPath $testRoot -Force | Where-Object {
        ($_.PSIsContainer -and $_.Name -in $buildDirs) -or (!$_.PSIsContainer -and $_.Name -match $buildFiles)
    })
    # Validate the complete list before deleting the first file.
    foreach ($item in $artifacts) {
        $resolved = (Resolve-Path -LiteralPath $item.FullName).ProviderPath
        if ((Split-Path -Parent $resolved) -ne $testRoot -or $resolved -ne $item.FullName -or
            $item.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
            throw "Unexpected test artifact $resolved."
        }
        if ($item.PSIsContainer) {
            if (Get-ChildItem -LiteralPath $resolved -Force -Recurse -Attributes ReparsePoint) {
                throw "Refusing to clean a linked build tree at $resolved."
            }
        } else {
            $stream = [IO.File]::Open($resolved, 'Open', 'Read', 'None')
            $stream.Dispose()
        }
    }
    foreach ($item in $artifacts) {
        Remove-Item -LiteralPath $item.FullName -Recurse -Force
    }
}

foreach ($oldBin in @(
    (Join-Path $root 'src\TalosLauncher.Host\bin'),
    (Join-Path $root 'src\TalosLauncher.Core\bin\x64\Debug'),
    (Join-Path $root 'src\TalosLauncher.Core.Tests\bin\x64\Debug')
)) {
    if (Test-Path -LiteralPath $oldBin) {
        $resolvedBin = (Resolve-Path -LiteralPath $oldBin).ProviderPath
        if ($resolvedBin -ne $oldBin -or -not $resolvedBin.StartsWith("$root\", [StringComparison]::OrdinalIgnoreCase)) {
            throw "Refusing to delete the unexpected build directory $resolvedBin."
        }
        Remove-Item -LiteralPath $resolvedBin -Recurse -Force
    }
}

Write-Host "[4/5] Building TalosLauncher directly to $testRoot..."
$buildArgs = @('-c', 'Release', '-p:Platform=x64', "-p:TalosPackagingOutputPath=$testRoot\")
if ($NoRestore) { $buildArgs += '--no-restore' }
& dotnet build (Join-Path $root 'TalosLauncher.sln') @buildArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '[5/5] Running Core xUnit test suite...'
& dotnet test (Join-Path $root 'src\TalosLauncher.Core.Tests\TalosLauncher.Core.Tests.csproj') -c Release -p:Platform=x64 --no-build --logger 'console;verbosity=normal'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Done! Latest TalosLauncher built to $testExe"
