param([Parameter(Mandatory=$true)][string]$ReceiptPath, [int]$WaitPid)
$ErrorActionPreference = 'Stop'
$cleanup = Join-Path $PSScriptRoot 'Cleanup.ps1'
# ChatGPT terminates a plugin's child process tree when its backend exits.
# Ask Windows to create one user-owned cleanup process outside that lifetime.
# This creates no WMI subscription, scheduled task or startup registration.
$executable = Join-Path $PSHOME 'powershell.exe'
$command = '"' + $executable + '" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $cleanup + '" -ReceiptPath "' + $ReceiptPath + '" -WaitPid ' + [string]$WaitPid
$startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ShowWindow=[uint16]0}
$result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=$command;CurrentDirectory=[IO.Path]::GetDirectoryName($PSScriptRoot);ProcessStartupInformation=$startup}
if ($result.ReturnValue -ne 0) { throw "Windows could not start cleanup (code $($result.ReturnValue)). Quit ChatGPT and use Uninstall.ps1." }
