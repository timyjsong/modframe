param([string]$CodexHome = $env:CODEX_HOME)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Common.ps1')
. (Join-Path $PSScriptRoot 'Activation.ps1')
if (!$CodexHome) { $CodexHome = Join-Path $env:USERPROFILE '.codex' }
$receipt = Read-ManagerReceipt (Join-Path $CodexHome 'mod-manager/install.json')
if ($receipt.activation.mode -ne 'everyday') { throw 'This check is for the everyday Start entry.' }
$task = Get-ManagerActivationTask $receipt
if (!$task) { throw 'The activation registration is missing.' }
Assert-ManagerActivationOwner $task $receipt
$entry = @(Get-StartApps | Where-Object AppID -EQ 'OpenAI.Codex_2p2nqsd0c76g0!App')
if ($entry.Count -ne 1) { throw 'The native ChatGPT Start entry was not found.' }
$plugin = Split-Path (Split-Path $receipt.nodePath -Parent) -Parent
$helper = Join-Path $plugin 'native/attach.exe'
$apps = @(Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine -notmatch '--type=|--user-data-dir|--headless' })
$results = @(foreach ($app in $apps) {
    $target = & $helper --target ([string]$app.ProcessId)
    $code = $LASTEXITCODE
    if ($code -eq 14) { [pscustomobject]@{pid=$app.ProcessId;status='restart-required'}; continue }
    if ($code -ne 0) { [pscustomobject]@{pid=$app.ProcessId;status='unsupported-or-unavailable';code=$code}; continue }
    $activationFile = Join-Path $receipt.dataRoot ('activation-' + $app.ProcessId + '.json')
    $activation = if (Test-Path -LiteralPath $activationFile) { Get-Content -LiteralPath $activationFile -Raw | ConvertFrom-Json }
    $uiFile = Join-Path $receipt.dataRoot ('native-ui-status-' + $app.ProcessId + '.json')
    $ui = if (Test-Path -LiteralPath $uiFile) { Get-Content -LiteralPath $uiFile -Raw | ConvertFrom-Json }
    [pscustomobject]@{pid=$app.ProcessId;status=$(if ($activation.active -and $ui.connected) {'attached'} else {'waiting-or-failed'});debugging=($app.CommandLine -match '--remote-debugging|--inspect');activeMods=@($ui.activeMods)}
})
[pscustomobject]@{nativeStartEntryVerified=$true;taskEnabled=$task.Enabled;taskLastResult=$task.LastTaskResult;processes=$results} | ConvertTo-Json -Depth 5
