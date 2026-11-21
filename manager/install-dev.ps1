# Install only in the existing, isolated development profile. Never relaunch the everyday app.
$ErrorActionPreference = 'Stop'
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$marketplace = Join-Path $repository 'dist/mod-manager'
if (!(Test-Path -LiteralPath (Join-Path $marketplace 'plugins/mod-manager/dist/server.cjs'))) { throw 'Run npm run build first.' }
$development = Join-Path $env:LOCALAPPDATA 'CodexDesktopMods/Development'
$profile = Join-Path $development 'chromium'
if (@(Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object {
    $_.CommandLine -and $_.CommandLine.IndexOf($profile,[StringComparison]::OrdinalIgnoreCase) -ge 0
}).Count) { throw 'Close the development instance before changing its plugin registration.' }
$previousHome = $env:CODEX_HOME
try {
    $env:CODEX_HOME = Join-Path $development 'codex'
    $inventory = codex.exe plugin list --json | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'Could not read development plugins.' }
    $old = @($inventory.installed | Where-Object { $_.pluginId -eq 'rail-entry@desktop-mods-experiments' })
    $existing = @($inventory.installed | Where-Object { $_.pluginId -eq 'mod-manager@desktop-mods' })
    $nextVersion = (Get-Content -Raw -LiteralPath (Join-Path $marketplace 'plugins/mod-manager/plugin.json') | ConvertFrom-Json).version
    if ($existing.Count -and [version]$nextVersion -le [version]$existing[0].version) { throw 'The new platform version must increase.' }
    $previousPlugin = if ($existing.Count) { $existing[0] } elseif ($old.Count) { $old[0] }
    if ($previousPlugin) {
        $snapshot = Join-Path $repository ('work/platform-snapshots/pre-' + $nextVersion + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
        [void][IO.Directory]::CreateDirectory($snapshot)
        $source = if ($existing.Count) {
            Join-Path $env:CODEX_HOME ('plugins/cache/desktop-mods/mod-manager/' + $existing[0].version)
        } else { [IO.Path]::GetFullPath($old[0].source.path) }
        $entries = @(foreach ($file in Get-ChildItem -LiteralPath $source -Recurse -File) {
            $relative = $file.FullName.Substring($source.Length).TrimStart('\','/')
            $target = Join-Path $snapshot $relative
            [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
            Copy-Item -LiteralPath $file.FullName -Destination $target
            $hash = (Get-FileHash -LiteralPath $file.FullName).Hash
            if ($hash -ne (Get-FileHash -LiteralPath $target).Hash) { throw 'Snapshot verification failed.' }
            [pscustomobject]@{path=$relative;sha256=$hash}
        })
        [pscustomobject]@{previous=$previousPlugin.pluginId;version=$previousPlugin.version;source=$source;files=$entries} |
            ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $snapshot 'snapshot.json') -Encoding UTF8
        Write-Output "Verified previous build snapshot ($($entries.Count) files)."
    }
    codex.exe plugin marketplace add $marketplace
    if ($LASTEXITCODE -ne 0) { throw 'Marketplace registration failed.' }
    codex.exe plugin add mod-manager@desktop-mods
    if ($LASTEXITCODE -ne 0) { throw 'Platform installation failed.' }
    if ($old.Count) {
        codex.exe plugin remove rail-entry@desktop-mods-experiments
        if ($LASTEXITCODE -ne 0) { throw 'The old development plugin could not be removed.' }
    }
    $updated = codex.exe plugin list --json | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'Could not verify plugin registration.' }
    $ours = @($updated.installed | Where-Object { $_.name -in @('rail-entry','mod-manager') -and $_.enabled })
    if ($ours.Count -ne 1 -or $ours[0].pluginId -ne 'mod-manager@desktop-mods') { throw 'Unexpected Mod Manager registration.' }
    Write-Output "Mod Manager $($ours[0].version) installed in the development profile."
} finally { $env:CODEX_HOME = $previousHome }
