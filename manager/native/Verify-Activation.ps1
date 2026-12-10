param([switch]$WithoutPlugin, [ValidateSet('Startup','Rail')][string]$Mode='Startup')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../windows/Common.ps1')
. (Join-Path $PSScriptRoot '../windows/Activation.ps1')
$homePath = Join-Path $env:LOCALAPPDATA 'CodexDesktopMods/Development/codex'
$receipt = Read-ManagerReceipt (Join-Path $homePath 'mod-manager/install.json')
if ($receipt.activation.mode -ne 'development') { throw 'This check requires the development installation.' }
$task = Get-ManagerActivationTask $receipt
if (!$task -or !$task.Enabled) { throw 'Install the native development build before this check.' }
Assert-ManagerActivationOwner $task $receipt
if ($WithoutPlugin -and $Mode -ne 'Startup') { throw 'The rail interaction check needs the plugin dashboard.' }
$configFile = Join-Path $homePath 'config.toml'
$enabled = '(?m)(^\[plugins\."mod-manager@desktop-mods"\]\r?\nenabled = )true(?=\r?$)'
$disabled = $enabled.Replace(')true', ')false')
$changed = $false
try {
    if ($WithoutPlugin) {
        $config = [IO.File]::ReadAllText($configFile)
        if ([regex]::Matches($config,$enabled).Count -ne 1) { throw 'Expected one enabled development plugin setting.' }
        [IO.File]::WriteAllText($configFile,[regex]::Replace($config,$enabled,'${1}false'))
        $changed = $true
    }
    $test = Join-Path $PSScriptRoot '../native-test.mjs'
    if ($Mode -eq 'Rail') {
        & node.exe $test --rail
        if ($LASTEXITCODE) { throw 'Rail Pins qualification failed.' }
    } else {
        for ($attempt=1; $attempt -le 2; $attempt++) {
            & node.exe $test --startup-only --observe-startup --require-activation
            if ($LASTEXITCODE) { throw "Native activation check $attempt failed." }
        }
    }
    [pscustomobject]@{installedTaskResult=(Get-ManagerActivationTask $receipt).LastTaskResult} | ConvertTo-Json -Compress
} finally {
    if ($changed) {
        $config = [IO.File]::ReadAllText($configFile)
        if ([regex]::Matches($config,$disabled).Count -ne 1) { throw 'The development plugin setting changed unexpectedly.' }
        [IO.File]::WriteAllText($configFile,[regex]::Replace($config,$disabled,'${1}true'))
        Write-Output '{"developmentPluginRestored":true}'
    }
}
