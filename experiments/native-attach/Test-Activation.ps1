param([ValidateSet('Startup','Rail')][string]$Mode='Startup', [switch]$WithoutPlugin)
$ErrorActionPreference = 'Stop'
if ($WithoutPlugin -and $Mode -ne 'Startup') { throw 'Disabling the plugin is only supported for the startup check.' }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
if ((New-Object Security.Principal.WindowsPrincipal $identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run this qualification as an ordinary user.' }
$development = Join-Path $env:LOCALAPPDATA 'CodexDesktopMods/Development'
$receipt = Get-Content -LiteralPath (Join-Path $development 'codex/mod-manager/install.json') -Raw | ConvertFrom-Json
$plugin = Split-Path (Split-Path $receipt.nodePath -Parent) -Parent
if (![IO.Path]::GetFullPath($plugin).StartsWith([IO.Path]::GetFullPath($development) + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Expected the development installation.' }
$launcher = Join-Path $plugin 'native/hidden-start.exe'
$entry = Join-Path $plugin 'dist/event-start.cjs'
foreach ($file in @($launcher,$entry,$receipt.nodePath)) { if (!(Test-Path -LiteralPath $file)) { throw 'Build and install the native development payload first.' } }
$name = 'ModManager-Activation-Test-' + [guid]::NewGuid().ToString('N')
$scheduler = New-Object -ComObject 'Schedule.Service'
$scheduler.Connect()
$folder = $scheduler.GetFolder('\')
$definition = $scheduler.NewTask(0)
$definition.RegistrationInfo.Description = 'Disposable development-profile activation test. Removed by the test runner.'
$definition.Principal.UserId = $identity.User.Value
$definition.Principal.LogonType = 3
$definition.Principal.RunLevel = 0
$definition.Settings.Enabled = $true
$definition.Settings.ExecutionTimeLimit = 'PT2M'
$definition.Settings.DisallowStartIfOnBatteries = $false
$definition.Settings.StopIfGoingOnBatteries = $false
$definition.Settings.MultipleInstances = 0
$trigger = $definition.Triggers.Create(0)
$trigger.Subscription = '<QueryList><Query Id="0" Path="Microsoft-Windows-AppModel-Runtime/Admin"><Select Path="Microsoft-Windows-AppModel-Runtime/Admin">*[System[EventID=201]] and *[EventData[Data[@Name="ApplicationName"]="OpenAI.Codex_2p2nqsd0c76g0!App" and Data[@Name="ImageName"]="ChatGPT.exe"]]</Select></Query></QueryList>'
[void]$trigger.ValueQueries.Create('appPid', 'Event/EventData/Data[@Name="ProcessID"]')
$action = $definition.Actions.Create(0)
$action.Path = $launcher
$action.Arguments = '"' + $receipt.nodePath + '" "' + $entry + '" $(appPid)'
$registered = $false
$disabled = $false
$configFile = Join-Path $development 'codex/config.toml'
$enabledPattern = '(?m)(^\[plugins\."mod-manager@desktop-mods"\]\r?\nenabled = )true(?=\r?$)'
$disabledPattern = $enabledPattern.Replace(')true', ')false')
try {
    if ($WithoutPlugin) {
        $config = [IO.File]::ReadAllText($configFile)
        if ([regex]::Matches($config,$enabledPattern).Count -ne 1) { throw 'Expected one enabled development plugin setting.' }
        [IO.File]::WriteAllText($configFile, [regex]::Replace($config,$enabledPattern,'${1}false'))
        $disabled = $true
    }
    [void]$folder.RegisterTaskDefinition($name, $definition, 2, $identity.User.Value, $null, 3)
    $registered = $true
    $test = Join-Path $PSScriptRoot '../../manager/native-test.mjs'
    if ($Mode -eq 'Rail') {
        & node.exe $test --rail
        if ($LASTEXITCODE) { throw 'Rail Pins qualification failed.' }
    } else {
        for ($attempt = 1; $attempt -le 2; $attempt++) {
            & node.exe $test --startup-only --observe-startup --require-activation
            if ($LASTEXITCODE) { throw "Native activation check $attempt failed." }
        }
    }
} finally {
    try {
        if ($registered) {
            try {
                $task = $folder.GetTask($name)
                [pscustomobject]@{taskLastResult=$task.LastTaskResult;taskLastRun=$task.LastRunTime} | ConvertTo-Json -Compress
                $task.Stop(0)
            } finally {
                $folder.DeleteTask($name,0)
            }
        }
        $remaining = @($folder.GetTasks(0) | Where-Object Name -EQ $name).Count
        [pscustomobject]@{temporaryTaskRemoved=($remaining -eq 0)} | ConvertTo-Json -Compress
        if ($remaining) { throw 'The temporary activation task was not removed.' }
    } finally {
        if ($disabled) {
            $config = [IO.File]::ReadAllText($configFile)
            if ([regex]::Matches($config,$disabledPattern).Count -ne 1) { throw 'The development plugin setting changed unexpectedly; restore it before another test.' }
            [IO.File]::WriteAllText($configFile, [regex]::Replace($config,$disabledPattern,'${1}true'))
            Write-Output '{"developmentPluginRestored":true}'
        }
    }
}
