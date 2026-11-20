# Verify that the manager starts in the signed-in test profile without a renderer connection.
$ErrorActionPreference = 'Stop'
$dev = Join-Path $env:LOCALAPPDATA 'CodexDesktopMods\Development'
$chromium = Join-Path $dev 'chromium'
$testHome = Join-Path $dev 'codex'
$dataRoot = Join-Path $testHome 'plugins/data/agent-plugins'
$markers = @(Get-ChildItem -LiteralPath $dataRoot -Recurse -Filter 'mod-manager.owner' -File)
if ($markers.Count -ne 1 -or (Get-Content -Raw -LiteralPath $markers[0].FullName) -cne 'mod-manager-v1') {
    throw 'Expected one installed manager in the dedicated development profile.'
}
$running = @(Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object {
    $_.CommandLine -and $_.CommandLine.IndexOf($chromium, [StringComparison]::OrdinalIgnoreCase) -ge 0
})
if ($running.Count) { throw 'The development profile is already in use.' }
$package = Get-AppxPackage -Name OpenAI.Codex
$aliasPath = Join-Path $env:LOCALAPPDATA "Microsoft/WindowsApps/$($package.PackageFamilyName)/chatgpt-desktop.exe"
$start = New-Object System.Diagnostics.ProcessStartInfo
$start.FileName = $aliasPath
$start.UseShellExecute = $false
$start.CreateNoWindow = $true
$start.WindowStyle = 'Hidden'
$start.EnvironmentVariables['CODEX_HOME'] = $testHome
$start.EnvironmentVariables['CODEX_ELECTRON_USER_DATA_PATH'] = Join-Path $dev 'electron'
$start.EnvironmentVariables['CODEX_SPARKLE_ENABLED'] = 'false'
$start.Arguments = '--headless=new --no-startup-window --no-first-run --user-data-dir="' + $chromium + '"'
$before = $markers[0].LastWriteTimeUtc
$endpoint = Join-Path $chromium 'DevToolsActivePort'
$oldEndpoint = if (Test-Path -LiteralPath $endpoint) { Get-Content -Raw -LiteralPath $endpoint }
$begin = [datetime]::UtcNow
$child = [Diagnostics.Process]::Start($start)
try {
    $main = Get-CimInstance Win32_Process -Filter "ProcessId=$($child.Id)"
    if ($child.HasExited -or !$main -or !$main.ExecutablePath -or
        !$main.ExecutablePath.StartsWith(($package.InstallLocation + '\'), [StringComparison]::OrdinalIgnoreCase) -or
        !$main.CommandLine.Contains($chromium) -or $main.CommandLine -match '--remote-debugging-') {
        throw 'Could not verify ownership and native executable.'
    }
    $deadline = $begin.AddSeconds(50)
    do {
        if ($child.HasExited) { throw 'Development process exited before the plugin started.' }
        $written = (Get-Item -LiteralPath $markers[0].FullName).LastWriteTimeUtc
        if ($written -gt $before -and $written -ge $begin) { break }
        Start-Sleep -Milliseconds 500
    } while ([datetime]::UtcNow -lt $deadline)
    $newEndpoint = if (Test-Path -LiteralPath $endpoint) { Get-Content -Raw -LiteralPath $endpoint }
    $started = $written -gt $before -and $written -ge $begin
    $publishedEndpoint = $null -ne $newEndpoint -and $newEndpoint -ne $oldEndpoint
    [pscustomobject]@{
        packageVersion = [string]$package.Version
        activation = 'packaged alias, isolated headless profile'
        managerServerInitialized = $started
        publishedFreshEndpoint = $publishedEndpoint
    } | ConvertTo-Json
    if (!$started) { throw 'No fresh Mod Manager initialization marker.' }
    if ($publishedEndpoint) { throw 'A debugging endpoint appeared during the native startup check.' }
} finally {
    if (!$child.HasExited) {
        $child.Kill()
        $child.WaitForExit()
    }
    $child.Dispose()
}
