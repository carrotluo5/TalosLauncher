param(
    [switch]$VerifyOnly
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$pluginRepoDir = Join-Path $root 'third_party\Hi3Helper.Plugin.Hypergryph'
$coreSubmoduleDir = Join-Path $pluginRepoDir 'Hi3Helper.Plugin.Core'
$sevenZipDir = Join-Path $pluginRepoDir 'SevenZipExtractor'
$patchFile = Join-Path $root 'patches\Hi3Helper.Plugin.Core-root-export-delegates.patch'

$upstreamRepoUrl = 'https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph.git'
$pinnedPluginCommit = '7ac7fdb52218a748628c17d986942f0ad09e57c1'
$dependencies = [ordered]@{
    'Hi3Helper.Plugin.Core' = '46ce6102d4bae1daab56748ddb8d1b210e18a970'
    'SevenZipExtractor' = '6ab4ad60b069a29c1fe0556ba6c81b983034363b'
}
$bootstrapCommand = 'Run .\scripts\bootstrap-third-party.ps1 before building.'
$gitExe = (Get-Command git -CommandType Application | Select-Object -First 1).Source

function Invoke-Git {
    param(
        [string[]]$GitArgs,
        [switch]$Check
    )

    # Windows PowerShell can turn redirected native stderr into a terminating error under Stop.
    $ErrorActionPreference = 'Continue'
    $PSNativeCommandUseErrorActionPreference = $false
    $messages = & $gitExe --no-optional-locks @GitArgs 2>&1
    $code = $LASTEXITCODE
    if ($code -ne 0 -and -not $Check) {
        throw "git $($GitArgs -join ' ') failed with exit code ${code}.`n$($messages -join "`n")"
    }

    [pscustomobject]@{
        ExitCode = $code
        Output = ($messages | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] }) -join "`n"
    }
}

function Test-GitRoot([string]$Directory) {
    if (-not (Test-Path -LiteralPath $Directory -PathType Container)) {
        return $false
    }

    $location = Invoke-Git @('-C', $Directory, 'rev-parse', '--is-inside-work-tree', '--show-prefix') -Check
    # Git returns an empty prefix only at the repository root, including when the path is an alias.
    return $location.ExitCode -eq 0 -and $location.Output.Trim() -eq 'true'
}

function Get-GitHead([string]$Directory) {
    (Invoke-Git @('-C', $Directory, 'rev-parse', '--verify', '--quiet', 'HEAD') -Check).Output
}

function Get-GitChanges([string]$Directory, [string]$IgnoreSubmodules = 'none') {
    (Invoke-Git @('-C', $Directory, 'status', '--porcelain=v1', '--untracked-files=normal', "--ignore-submodules=$IgnoreSubmodules")).Output
}

if (-not (Test-Path -LiteralPath $patchFile -PathType Leaf)) {
    throw "Required plugin patch file missing: $patchFile"
}

if (-not (Test-GitRoot $pluginRepoDir)) {
    if ($VerifyOnly) {
        throw "Missing Git checkout at $pluginRepoDir. $bootstrapCommand"
    }
    if ((Test-Path -LiteralPath $pluginRepoDir) -and
        ((-not (Test-Path -LiteralPath $pluginRepoDir -PathType Container)) -or
         (Get-ChildItem -LiteralPath $pluginRepoDir -Force | Select-Object -First 1))) {
        throw "Cannot clone into the existing path $pluginRepoDir. Move it aside after reviewing its contents."
    }

    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $pluginRepoDir) | Out-Null
    Write-Host '[bootstrap] Cloning Hi3Helper.Plugin.Hypergryph...'
    Invoke-Git @('clone', '--no-recurse-submodules', '--', $upstreamRepoUrl, $pluginRepoDir) | Out-Null
}

$pluginHead = Get-GitHead $pluginRepoDir
if ($pluginHead -ne $pinnedPluginCommit) {
    if ($VerifyOnly) {
        throw "Hi3Helper.Plugin.Hypergryph must be at $pinnedPluginCommit (found '$pluginHead'). $bootstrapCommand"
    }

    $origin = Invoke-Git @('-C', $pluginRepoDir, 'config', '--get', 'remote.origin.url') -Check
    if ($origin.Output -ne $upstreamRepoUrl -or (Get-GitChanges $pluginRepoDir)) {
        throw "Cannot switch $pluginRepoDir to $pinnedPluginCommit with a different origin or local changes. Review this checkout before retrying."
    }
    $pinnedObject = Invoke-Git @('-C', $pluginRepoDir, 'cat-file', '-e', "$pinnedPluginCommit^{commit}") -Check
    if ($pinnedObject.ExitCode -ne 0) {
        Invoke-Git @('-C', $pluginRepoDir, 'fetch', '--no-tags', 'origin', $pinnedPluginCommit) | Out-Null
    }
    Invoke-Git @('-C', $pluginRepoDir, 'checkout', '--detach', '--no-recurse-submodules', '--no-overwrite-ignore', $pinnedPluginCommit) | Out-Null
}
Write-Host "[bootstrap] Hi3Helper.Plugin.Hypergryph at $pinnedPluginCommit."

foreach ($dependency in $dependencies.GetEnumerator()) {
    $name = $dependency.Key
    $commit = $dependency.Value
    $directory = Join-Path $pluginRepoDir $name
    $hasRepository = Test-GitRoot $directory
    if (-not $hasRepository -or (Get-GitHead $directory) -ne $commit) {
        if ($VerifyOnly) {
            throw "$name must be initialized at $commit. $bootstrapCommand"
        }
        if ($hasRepository) {
            $ignoredFiles = Invoke-Git @('-C', $directory, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory')
            if ((Get-GitChanges $directory) -or $ignoredFiles.Output) {
                throw "Cannot initialize $name to $commit while $directory has local changes."
            }
        }
        elseif ((Test-Path -LiteralPath $directory) -and
            ((-not (Test-Path -LiteralPath $directory -PathType Container)) -or
             (Get-ChildItem -LiteralPath $directory -Force | Select-Object -First 1))) {
            throw "Cannot initialize $name over the existing contents of $directory."
        }

        $moduleConfigChanges = Invoke-Git @('-C', $pluginRepoDir, 'status', '--porcelain=v1', '--', '.gitmodules')
        $stagedModule = Invoke-Git @('-C', $pluginRepoDir, 'diff', '--cached', '--name-only', 'HEAD', '--', $name)
        if ($moduleConfigChanges.Output -or $stagedModule.Output) {
            throw "Cannot initialize $name with local changes to .gitmodules or a staged change to $name."
        }
        Invoke-Git @('-C', $pluginRepoDir, 'submodule', 'update', '--init', '--checkout', '--', $name) | Out-Null
        if (-not (Test-GitRoot $directory) -or (Get-GitHead $directory) -ne $commit) {
            throw "$name did not initialize at $commit."
        }
    }
    Write-Host "[bootstrap] $name at $commit."
}

$sevenZipLibrary = Join-Path $sevenZipDir 'SevenZipExtractor\Lib\7z.dll'
if (-not (Test-Path -LiteralPath $sevenZipLibrary -PathType Leaf)) {
    throw "Missing native library $sevenZipLibrary. Review the SevenZipExtractor checkout."
}

$patchDiff = ((Get-Content -LiteralPath $patchFile -Raw) -replace '\r\n', "`n").TrimEnd("`r", "`n")
$diffOptions = @('diff', '--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/',
    '--diff-algorithm=myers', '--indent-heuristic', '--inter-hunk-context=0', '-U3')
# The abbreviated object IDs can vary with Git configuration. Compare the paths and full hunks.
$indexLine = '(?m)^index [a-f0-9]+\.\.[a-f0-9]+(?= )'
$expectedDiff = $patchDiff -replace $indexLine, 'index'
$stagedDiff = (Invoke-Git (@('-C', $coreSubmoduleDir) + $diffOptions + @('--cached', 'HEAD', '--', 'SharedStatic.cs'))).Output -replace $indexLine, 'index'
$workingDiffArgs = @('-C', $coreSubmoduleDir) + $diffOptions + @('HEAD', '--', 'SharedStatic.cs')
$workingDiff = (Invoke-Git $workingDiffArgs).Output -replace $indexLine, 'index'

if ($stagedDiff -and $stagedDiff -cne $expectedDiff) {
    throw "SharedStatic.cs has staged changes outside the tracked patch. Review them before continuing."
}
if ($workingDiff -cne $expectedDiff) {
    if ($workingDiff -or $stagedDiff) {
        throw "SharedStatic.cs differs from the tracked patch. Review the local changes before continuing."
    }
    if ($VerifyOnly) {
        throw "SharedStatic.cs is missing the GC delegate-rooting patch. $bootstrapCommand"
    }

    Write-Host '[bootstrap] Applying the Hi3Helper.Plugin.Core GC delegate-rooting patch...'
    Invoke-Git @('-C', $coreSubmoduleDir, 'apply', '--check', '--', $patchFile) | Out-Null
    Invoke-Git @('-C', $coreSubmoduleDir, 'apply', '--', $patchFile) | Out-Null
    if (((Invoke-Git $workingDiffArgs).Output -replace $indexLine, 'index') -cne $expectedDiff) {
        throw "Applying the patch did not produce the expected changes in SharedStatic.cs."
    }
}
Invoke-Git @('-C', $coreSubmoduleDir, 'apply', '--reverse', '--check', '--', $patchFile) | Out-Null
Write-Host '[bootstrap] Hi3Helper.Plugin.Core SharedStatic GC-rooting patch verified.'

foreach ($directory in @($pluginRepoDir, $coreSubmoduleDir, $sevenZipDir)) {
    $changes = Get-GitChanges $directory 'all'
    if ($directory -eq $coreSubmoduleDir) {
        $changes = ($changes -split "`n" | Where-Object { $_ -notmatch '^.{2} SharedStatic\.cs$' }) -join "`n"
    }
    if ($changes) {
        Write-Warning "Additional local changes in ${directory}:`n$changes"
    }
}

exit 0
