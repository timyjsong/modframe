# Compare native alias launches in two temporary profiles. Run as the signed-in user.
$ErrorActionPreference = 'Stop'
$package = Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1
if (!$package) { throw 'The ChatGPT desktop package is not registered for this user.' }
$manifest = Get-AppxPackageManifest -Package $package.PackageFullName
$aliasName = 'chatgpt-desktop.exe'
$aliasDeclaration = $manifest.SelectSingleNode("//*[local-name()='ExecutionAlias' and @Alias='$aliasName']")
if (!$aliasDeclaration) { throw 'The package does not declare the expected desktop alias.' }
$aliasExe = Join-Path $env:LOCALAPPDATA "Microsoft\WindowsApps\$($package.PackageFamilyName)\$aliasName"
if (!(Test-Path -LiteralPath $aliasExe)) { throw 'The package execution alias is unavailable.' }

if (!('DesktopMods.ActivationProbe' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
namespace DesktopMods {
    public static class ActivationProbe {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
        public static extern int GetPackageFamilyName(IntPtr process, ref uint length, StringBuilder family);
    }
}
'@
}

function Test-NativeAlias([bool]$withConnection) {
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
    $root = [IO.Path]::GetFullPath((Join-Path $temp ('desktop-mods-activation-' + [guid]::NewGuid().ToString('N'))))
    if ([IO.Path]::GetDirectoryName($root) -ne $temp) { throw 'Unexpected test directory.' }
    $profile = Join-Path $root 'chromium'
    [void][IO.Directory]::CreateDirectory($profile)
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $aliasExe
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.WindowStyle = 'Hidden'
    $start.EnvironmentVariables['CODEX_HOME'] = Join-Path $root 'codex'
    $start.EnvironmentVariables['CODEX_ELECTRON_USER_DATA_PATH'] = Join-Path $root 'electron'
    $start.EnvironmentVariables['CODEX_SPARKLE_ENABLED'] = 'false'
    $start.Arguments = "--headless=new --no-startup-window --no-first-run --user-data-dir=`"$profile`""
    if ($withConnection) {
        $start.Arguments += ' --remote-debugging-port=0 --remote-debugging-address=127.0.0.1'
    }

    $child = $null
    try {
        $child = [Diagnostics.Process]::Start($start)
        [uint32]$length = 256
        $family = [Text.StringBuilder]::new([int]$length)
        $result = [DesktopMods.ActivationProbe]::GetPackageFamilyName($child.Handle, [ref]$length, $family)
        if ($result -ne 0 -or $family.ToString() -ne $package.PackageFamilyName) {
            throw "Probe did not start with the expected Windows package identity (result $result)."
        }
        # Wait for the launched process to create a renderer before observing its profile.
        $deadline = [datetime]::UtcNow.AddSeconds(45)
        do {
            if ($child.HasExited) { throw 'Probe exited before a renderer started.' }
            $renderer = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($child.Id)" -Property CommandLine |
                Where-Object { $_.CommandLine -match '(?:^|\s)--type=renderer(?:\s|$)' } | Select-Object -First 1
            if (!$renderer) { Start-Sleep -Milliseconds 500 }
        } until ($renderer -or [datetime]::UtcNow -gt $deadline)
        if (!$renderer) { throw 'No renderer observed before timeout.' }

        $marker = Join-Path $profile 'DevToolsActivePort'
        $published = $false
        $deadline = [datetime]::UtcNow.AddSeconds(8)
        do {
            if ($child.HasExited) { throw 'Probe exited during observation.' }
            if (Test-Path -LiteralPath $marker) {
                try {
                    $lines = [IO.File]::ReadAllLines($marker)
                    $published = $lines.Length -ge 2 -and $lines[0] -match '^[1-9][0-9]{0,4}$' -and
                        [int]$lines[0] -le 65535 -and $lines[1] -match '^/devtools/browser/[\w-]+$'
                } catch [IO.IOException] { } # Chromium can briefly hold the file while writing it.
            }
            if (!$published) { Start-Sleep -Milliseconds 250 }
        } until ($published -or [datetime]::UtcNow -gt $deadline)
        [pscustomobject]@{
            connectionArguments = $withConnection
            expectedPackageIdentity = $true
            rendererStarted = $true
            endpointFilePublished = $published
        }
    } finally {
        # This handle belongs to the child we created. Never select a process by app name for cleanup.
        if ($child) {
            try {
                if (!$child.HasExited) { $child.Kill(); $child.WaitForExit() }
            } finally { $child.Dispose() }
        }
        for ($attempt = 0; $attempt -lt 10; $attempt++) {
            try { Remove-Item -LiteralPath $root -Recurse -Force; break }
            catch { if ($attempt -eq 9) { throw }; Start-Sleep -Milliseconds 300 }
        }
    }
}

$plain = Test-NativeAlias $false
$control = Test-NativeAlias $true
[pscustomobject]@{
    packageVersion = [string]$package.Version
    appExtensionHosts = $manifest.SelectNodes("//*[local-name()='AppExtensionHost']").Count
    aliasWithoutConnectionArguments = $plain
    aliasWithConnectionArguments = $control
} | ConvertTo-Json -Depth 3
if (!$control.endpointFilePublished) { throw 'Positive control failed. The comparison is inconclusive.' }
