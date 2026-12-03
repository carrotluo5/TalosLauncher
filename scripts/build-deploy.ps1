$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$frontendDir = Join-Path $root 'frontend'

Write-Host '[1/5] Verifying third-party plugin & GC delegate-rooting patch...'
& (Join-Path $PSScriptRoot 'bootstrap-third-party.ps1') -VerifyOnly
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$localTypeScript = Join-Path $frontendDir 'node_modules\.bin\tsc.cmd'
if (-not (Test-Path -LiteralPath $localTypeScript -PathType Leaf)) {
    throw 'Frontend dependencies are missing. Run npm.cmd ci from the frontend directory before building.'
}

Write-Host '[2/5] Building React + Tailwind frontend bundle...'
Push-Location $frontendDir
try {
    & npx.cmd --no-install tsc --noEmit
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
finally {
    Pop-Location
}

Write-Host '[3/5] Cleaning old workspace bin artifacts...'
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

Write-Host '[4/5] Building TalosLauncher directly to D:\Talos...'
& dotnet build (Join-Path $root 'TalosLauncher.sln') -c Release -p:Platform=x64
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '[5/5] Running Core xUnit test suite...'
& dotnet test (Join-Path $root 'src\TalosLauncher.Core.Tests\TalosLauncher.Core.Tests.csproj') -c Release -p:Platform=x64 --no-build --logger 'console;verbosity=normal'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host 'Done! Latest TalosLauncher deployed to D:\Talos\TalosLauncher.exe'
