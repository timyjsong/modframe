# Install the production package into the isolated, signed-in development profile.
$ErrorActionPreference = 'Stop'
$development = Join-Path $env:LOCALAPPDATA 'CodexDesktopMods/Development'
$profile = Join-Path $development 'chromium'
if (@(Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object {
    $_.CommandLine -and $_.CommandLine.IndexOf($profile,[StringComparison]::OrdinalIgnoreCase) -ge 0
}).Count) { throw 'Close the development instance before changing its plugin registration.' }
& (Join-Path $PSScriptRoot '../Install.ps1') -CodexHome (Join-Path $development 'codex') -DevelopmentProfile $profile
