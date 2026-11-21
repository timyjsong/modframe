param([string]$CodexHome = $env:CODEX_HOME, [switch]$ConfirmRemoval)
$ErrorActionPreference = 'Stop'
if (!$CodexHome) { $CodexHome = Join-Path $env:USERPROFILE '.codex' }
$receipt = Join-Path ([IO.Path]::GetFullPath($CodexHome)) 'mod-manager/install.json'
if (!(Test-Path -LiteralPath $receipt)) { Write-Output 'Mod Manager is not installed in this profile.'; exit 0 }
if (!$ConfirmRemoval) {
    $answer = Read-Host 'Remove Mod Manager, all its mods, settings and saved data? Type REMOVE to continue'
    if ($answer -cne 'REMOVE') { Write-Output 'Nothing was removed.'; exit 0 }
}
# Recovery remains available even if the plugin cannot start.
& (Join-Path $PSScriptRoot 'manager/windows/Cleanup.ps1') -ReceiptPath $receipt
