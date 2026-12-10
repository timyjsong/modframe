param([Parameter(Mandatory=$true)][string]$Snapshot, [string]$CodexHome = $env:CODEX_HOME, [switch]$Apply)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'manager/windows/Common.ps1')
if (!$CodexHome) { $CodexHome = Join-Path $env:USERPROFILE '.codex' }
$receipt = Read-ManagerReceipt (Join-Path $CodexHome 'mod-manager/install.json')
$source = [IO.Path]::GetFullPath($Snapshot).TrimEnd('\','/')
if ([IO.Path]::GetDirectoryName($source) -ne (Join-Path $receipt.installRoot 'backups')) { throw 'Select a snapshot from this installation''s backups directory.' }
$saved = Get-Content -LiteralPath (Join-Path $source 'snapshot.json') -Raw | ConvertFrom-Json
if (!$saved.files.Count) { throw 'The snapshot is empty.' }
foreach ($file in $saved.files) {
    $path = [IO.Path]::GetFullPath((Join-Path $source $file.path))
    if (!$path.StartsWith($source + '\', [StringComparison]::OrdinalIgnoreCase) -or
        ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        (Get-ManagerHash $path) -ne $file.sha256) { throw 'Snapshot verification failed. No code was changed.' }
}
$metadata = Get-Content -LiteralPath (Join-Path $source 'plugin.json') -Raw | ConvertFrom-Json
if ($metadata.version -ne $saved.version) { throw 'The snapshot version does not match its manifest.' }
if ((Test-Path -LiteralPath (Join-Path $source 'native/adapter.dll')) -and !(Test-Path -LiteralPath (Join-Path $source 'dist/install-entry.cjs'))) { throw 'This snapshot predates the native installer. Restore a plugin-only or 0.15+ checkpoint instead.' }
# Roll back manager code, not the separately reviewed runtime. Older checkpoints
# may have no runtime manifest or a different Node pin. Both dry-run and apply
# verify and stage the runtime shipped with this recovery tool.
$runtime = Join-Path $PSScriptRoot 'dist/mod-manager/plugins/mod-manager/runtime'
$bundled = Get-VerifiedNodeRuntime $runtime
$temporaryRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\','/')
$staging = Join-Path $temporaryRoot ('mod-manager-restore-' + [guid]::NewGuid().ToString('N'))
try {
    $plugin = Join-Path $staging 'dist/mod-manager/plugins/mod-manager'
    [void][IO.Directory]::CreateDirectory($plugin)
    foreach ($file in $saved.files) {
        if ($file.path.Replace('\','/').StartsWith('runtime/', [StringComparison]::OrdinalIgnoreCase)) { continue }
        $target = Join-Path $plugin $file.path
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
        Copy-Item -LiteralPath (Join-Path $source $file.path) -Destination $target
    }
    [void](Save-VerifiedTree $runtime (Join-Path $plugin 'runtime'))
    [void](Get-VerifiedNodeRuntime (Join-Path $plugin 'runtime'))
    $manifest = Join-Path $staging 'dist/mod-manager/.agents/plugins'
    [void][IO.Directory]::CreateDirectory($manifest)
    Write-ManagerJson (Join-Path $manifest 'marketplace.json') ([ordered]@{name='desktop-mods';plugins=@([ordered]@{name='mod-manager';source=@{source='local';path='./plugins/mod-manager'};policy=@{installation='AVAILABLE';authentication='ON_INSTALL'};category='Productivity'})})
    [void][IO.Directory]::CreateDirectory((Join-Path $staging 'manager'))
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'manager/windows') -Destination (Join-Path $staging 'manager/windows') -Recurse
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Install.ps1') -Destination $staging
    if (!$Apply) { Write-Output "Verified rollback to $($saved.version) using this release's verified Node $($bundled.version). Add -Apply to restore code while retaining current mod data. ChatGPT will not be restarted."; return }
    & (Join-Path $staging 'Install.ps1') -CodexHome $receipt.codexHome -DevelopmentProfile $receipt.activation.profile -AllowCodeRollback
} finally {
    if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($staging)) -ne $temporaryRoot) { throw 'Unexpected restore directory.' }
    if (Test-Path -LiteralPath $staging) { Remove-ManagerTree $staging }
}
