param([string]$CodexHome = $env:CODEX_HOME)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'manager/windows/Common.ps1')
. (Join-Path $PSScriptRoot 'manager/windows/Activation.ps1')
if (!$CodexHome) { $CodexHome = Join-Path $env:USERPROFILE '.codex' }
$root = Join-Path ([IO.Path]::GetFullPath($CodexHome)) 'mod-manager'
$file = Join-Path $root 'install.json'
if (!(Test-Path -LiteralPath $file)) { Write-Output '{"installed":false}'; exit 0 }
$receipt = Read-ManagerReceipt $file
$tools = Get-ChatGptTools -CliOnly
$report = [ordered]@{
    installed=$true;managerVersion=$receipt.version
    currentAppVersion=$tools.packageVersion;appVersionAtInstallation=$receipt.testedPackage
    removalPending=(Test-Path -LiteralPath (Join-Path $root 'uninstall-request.json'))
    hostIntegration='Not tested by offline diagnostics.'
}
$activation = Get-ManagerActivationTask $receipt
$native = Join-Path (Split-Path (Split-Path $receipt.nodePath -Parent) -Parent) 'native'
$buildFile = Join-Path $native 'qualified-build.json'
$qualified = if (Test-Path -LiteralPath $buildFile) { Get-Content -LiteralPath $buildFile -Raw | ConvertFrom-Json }
# Legacy installations did not ship build metadata; retain a version-only check.
$supportedVersion = if ($qualified) { $qualified.packageVersion } else { $receipt.testedPackage }
$matchesVersion = $tools.packageVersion -eq $supportedVersion
$matchesRuntime = if ($qualified -and $matchesVersion) { (Get-ManagerHash $tools.runtime) -eq $qualified.runtimeSha256 } else { $null }
$report.activation = [ordered]@{registered=!!$activation;enabled=$(if ($activation) {$activation.Enabled} else {$false});supportedApp=($matchesVersion -and $matchesRuntime -ne $false);qualifiedAppVersion=$supportedVersion;runtimeMatches=$matchesRuntime}
if (!$report.activation.supportedApp) {
    $report.activation.issue = "ChatGPT changed beyond this adapter's verified build. Native mods stay inactive and saved data is retained. Install a compatible Mod Manager release."
}
if ($activation) { Assert-ManagerActivationOwner $activation $receipt; $report.activation.lastResult=$activation.LastTaskResult }
if ($receipt.dataRoot) {
    $entry = Join-Path $receipt.codexHome ('plugins/cache/desktop-mods/mod-manager/' + $receipt.version + '/dist/doctor.cjs')
    if ((Test-Path -LiteralPath $receipt.nodePath) -and (Test-Path -LiteralPath $entry)) {
        $diagnostics = & $receipt.nodePath $entry $receipt.dataRoot
        if ($LASTEXITCODE -ne 0) { throw 'Offline diagnostics could not read manager state.' }
        $report.runtime = $diagnostics | ConvertFrom-Json
    } else { $report.issue = 'Installed diagnostic files are missing. Reinstall or use Uninstall.ps1.' }
} else { $report.issue = 'The plugin has not initialized. Quit and reopen ChatGPT normally.' }
$status = Join-Path $root 'uninstall-status.json'
if (Test-Path -LiteralPath $status) { $report.removal = Get-Content -LiteralPath $status -Raw | ConvertFrom-Json }
$report | ConvertTo-Json -Depth 8
