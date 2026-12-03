$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../windows/Common.ps1')
. (Join-Path $PSScriptRoot '../windows/Activation.ps1')
$development = Join-Path $env:LOCALAPPDATA 'CodexDesktopMods/Development'
$receipt = Read-ManagerReceipt (Join-Path $development 'codex/mod-manager/install.json')
if ($receipt.activation.mode -ne 'development') { throw 'Expected the development installation.' }
$state = Get-Content -LiteralPath (Join-Path $receipt.dataRoot 'state.json') -Raw | ConvertFrom-Json
$unexpected = @($state.mods.PSObject.Properties.Name | Where-Object { $_ -notin @('rail-pins','pulse','activation-counter') })
if ($unexpected.Count) { throw 'The development installation contains non-fixture mods. Removal stopped.' }
$pinsFile = Join-Path $receipt.dataRoot 'data/rail-pins.ui.json'
if ((Test-Path -LiteralPath $pinsFile) -and @((Get-Content -LiteralPath $pinsFile -Raw | ConvertFrom-Json).pins).Count) { throw 'The development profile has saved pins. Removal stopped.' }
$plugin = Split-Path (Split-Path $receipt.nodePath -Parent) -Parent
$backup = Join-Path $env:LOCALAPPDATA ('CodexDesktopMods/Backups/dev-removal-' + $receipt.version + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$files = Save-VerifiedTree $plugin $backup
Write-ManagerJson (Join-Path $backup 'snapshot.json') ([pscustomobject]@{version=$receipt.version;files=$files})
$test = Join-Path $PSScriptRoot '../native-test.mjs'
& node.exe $test --uninstall --require-native-ui
if ($LASTEXITCODE) { throw 'Active native removal failed.' }
if (Get-ManagerActivationTask $receipt) { throw 'Removal left its activation task.' }
& node.exe $test --expect-absent
if ($LASTEXITCODE) { throw 'The next native launch still contains Mod Manager.' }
Write-Output 'Active native removal passed; no activation task or Explore entry remains.'
