$ErrorActionPreference = 'Stop'

function Get-ManagerActivationName($Receipt) {
    # Keep the installed task identity stable across the Modframe display rename.
    $id = [guid]::Parse($Receipt.id).ToString('N')
    'ModManager-Activation-' + $id
}

function Get-ManagerScheduler {
    $scheduler = New-Object -ComObject 'Schedule.Service'
    $scheduler.Connect()
    $scheduler.GetFolder('\')
}

function Get-ManagerActivationTask($Receipt) {
    $folder = Get-ManagerScheduler
    $name = Get-ManagerActivationName $Receipt
    @($folder.GetTasks(1) | Where-Object Name -EQ $name) | Select-Object -First 1
}

function Assert-ManagerActivationOwner($Task, $Receipt) {
    if ($Task.Definition.RegistrationInfo.Source -ne ('Mod Manager/' + $Receipt.id)) {
        throw 'The activation task belongs to another installation. It was not changed.'
    }
}

function Register-ManagerActivation($Receipt, [string]$DevelopmentProfile) {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    if ((New-Object Security.Principal.WindowsPrincipal $identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'Run Modframe installation as your ordinary Windows user, not as administrator.'
    }
    $log = Get-WinEvent -ListLog 'Microsoft-Windows-AppModel-Runtime/Admin'
    if (!$log.IsEnabled) { throw 'Windows app activation events are unavailable. No startup registration was installed.' }
    $plugin = Split-Path (Split-Path $Receipt.nodePath -Parent) -Parent
    $native = Join-Path $plugin 'native'
    $mode = if ($DevelopmentProfile) {'development'} else {'everyday'}
    $profile = if ($DevelopmentProfile) {[IO.Path]::GetFullPath($DevelopmentProfile)} else {''}
    $receiptPath = Join-Path $Receipt.installRoot 'install.json'
    foreach ($value in @($profile, $receiptPath)) { if ($value -match '[\r\n]') { throw 'Installation paths cannot contain line breaks.' } }
    $policy = @('[activation]', ('mode=' + $mode), ('profile=' + $profile), ('receipt=' + $receiptPath), ('installationId=' + $Receipt.id), ('minimumCreationTime=' + [DateTime]::UtcNow.ToFileTimeUtc()))
    [IO.File]::WriteAllLines((Join-Path $native 'policy.ini'), $policy, [Text.Encoding]::Unicode)
    $scheduler = New-Object -ComObject 'Schedule.Service'
    $scheduler.Connect()
    $folder = $scheduler.GetFolder('\')
    $name = Get-ManagerActivationName $Receipt
    $existing = Get-ManagerActivationTask $Receipt
    if ($existing) { Assert-ManagerActivationOwner $existing $Receipt }
    $definition = $scheduler.NewTask(0)
    $definition.RegistrationInfo.Source = 'Mod Manager/' + $Receipt.id
    $definition.RegistrationInfo.Description = 'Loads installed mods when Windows starts ChatGPT. No background watcher.'
    $definition.Principal.UserId = $identity.User.Value
    $definition.Principal.LogonType = 3
    $definition.Principal.RunLevel = 0
    $definition.Settings.Enabled = $true
    $definition.Settings.ExecutionTimeLimit = 'PT3M'
    $definition.Settings.DisallowStartIfOnBatteries = $false
    $definition.Settings.StopIfGoingOnBatteries = $false
    $definition.Settings.MultipleInstances = 0
    $definition.Settings.Priority = 6
    $trigger = $definition.Triggers.Create(0)
    $trigger.Subscription = '<QueryList><Query Id="0" Path="Microsoft-Windows-AppModel-Runtime/Admin"><Select Path="Microsoft-Windows-AppModel-Runtime/Admin">*[System[EventID=201]] and *[EventData[Data[@Name="ApplicationName"]="OpenAI.Codex_2p2nqsd0c76g0!App" and Data[@Name="ImageName"]="ChatGPT.exe"]]</Select></Query></QueryList>'
    [void]$trigger.ValueQueries.Create('appPid', 'Event/EventData/Data[@Name="ProcessID"]')
    $action = $definition.Actions.Create(0)
    $action.Path = Join-Path $native 'hidden-start.exe'
    $action.Arguments = '"' + $Receipt.nodePath + '" "' + (Join-Path $plugin 'dist/event-start.cjs') + '" $(appPid)'
    [void]$folder.RegisterTaskDefinition($name, $definition, 6, $identity.User.Value, $null, 3)
    $registered = Get-ManagerActivationTask $Receipt
    if (!$registered -or !$registered.Enabled -or $registered.Definition.Principal.RunLevel -ne 0 -or $registered.Definition.Actions.Item(1).Path -ne $action.Path) {
        throw 'Windows activation task verification failed.'
    }
    $name
}

function Remove-ManagerActivation($Receipt) {
    $task = Get-ManagerActivationTask $Receipt
    if (!$task) { return }
    Assert-ManagerActivationOwner $task $Receipt
    $task.Enabled = $false
    $task.Stop(0)
    (Get-ManagerScheduler).DeleteTask((Get-ManagerActivationName $Receipt), 0)
    if (Get-ManagerActivationTask $Receipt) { throw 'The Modframe activation task was not removed.' }
}
