param([string]$CodexHome = $env:CODEX_HOME)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'manager/windows/Common.ps1')
. (Join-Path $PSScriptRoot 'manager/windows/Activation.ps1')
if (!$CodexHome) { $CodexHome = Join-Path $env:USERPROFILE '.codex' }
$root = Join-Path ([IO.Path]::GetFullPath($CodexHome)) 'mod-manager'
$file = Join-Path $root 'install.json'
if (!(Test-Path -LiteralPath $file)) { Write-Output '{"installed":false}'; exit 0 }
$receipt = Read-ManagerReceipt $file
$runtimeRoot = Split-Path $receipt.nodePath -Parent
$tools = Get-ChatGptTools -CliOnly
$report = [ordered]@{
    installed=$true;managerVersion=$receipt.version
    currentAppVersion=$tools.packageVersion;appVersionAtInstallation=$receipt.testedPackage
    removalPending=(Test-Path -LiteralPath (Join-Path $root 'uninstall-request.json'))
    hostIntegration='Not tested by offline diagnostics.'
}
$runtimeManifest = Join-Path $runtimeRoot 'runtime.json'
if (Test-Path -LiteralPath $runtimeManifest) {
    try {
        $verified = Get-VerifiedNodeRuntime $runtimeRoot $runtimeManifest
        $report.node = [ordered]@{version=$verified.version;verified=$true;maintenance='Bundled with Modframe. Update Modframe to receive a newer runtime.'}
    } catch { $report.node = [ordered]@{verified=$false;issue='Runtime verification failed. Reinstall a verified Modframe release.'} }
} else { $report.node = [ordered]@{verified=$false;issue='Legacy runtime has no release manifest. Upgrade Modframe.'} }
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
    $report.activation.issue = "ChatGPT changed beyond this adapter's verified build. Native mods stay inactive and saved data is retained. Install a compatible Modframe release."
}
if ($activation) { Assert-ManagerActivationOwner $activation $receipt; $report.activation.lastResult=$activation.LastTaskResult }
if ($receipt.dataRoot) {
    $entry = Join-Path $receipt.codexHome ('plugins/cache/desktop-mods/mod-manager/' + $receipt.version + '/dist/doctor.cjs')
    if ($report.node.verified -and (Test-Path -LiteralPath $entry)) {
        $diagnostics = & $receipt.nodePath $entry $receipt.dataRoot
        if ($LASTEXITCODE -ne 0) { throw 'Offline diagnostics could not read manager state.' }
        $report.runtime = $diagnostics | ConvertFrom-Json
    } elseif (!$report.node.verified) { $report.issue = 'The installed runtime is unverified; manager state was not executed. Reinstall a verified release.' }
    else { $report.issue = 'Installed diagnostic files are missing. Reinstall or use Uninstall.ps1.' }
} else { $report.issue = 'The plugin has not initialized. Quit and reopen ChatGPT normally.' }
$status = Join-Path $root 'uninstall-status.json'
if (Test-Path -LiteralPath $status) { $report.removal = Get-Content -LiteralPath $status -Raw | ConvertFrom-Json }
$report | ConvertTo-Json -Depth 8
