$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../windows/Common.ps1')
$receipt = [pscustomobject]@{pluginId='mod-manager@desktop-mods';installRoot=(Join-Path ([IO.Path]::GetTempPath()) 'synthetic-manager')}
$owned = [pscustomobject]@{name='desktop-mods';root=(Join-Path $receipt.installRoot 'marketplace')}
$plugin = [pscustomobject]@{pluginId=$receipt.pluginId}
# No native app, plugin CLI, filesystem mutation, or desktop input is involved.
function Invoke-PluginCli([string]$Cli, [string[]]$Arguments) {
    $command = $Arguments -join ' '
    $script:calls.Add($command)
    switch ($command) {
        'plugin list --json' { return (@{installed=$script:plugins} | ConvertTo-Json -Depth 5) }
        'plugin marketplace list --json' { return (@{marketplaces=$script:sources} | ConvertTo-Json -Depth 5) }
        default { return '{}' }
    }
}
$cases = @(
    @{plugins=@($plugin);sources=@($owned);error=$false;removals=2},
    @{plugins=@();sources=@($owned);error=$false;removals=1},
    @{plugins=@();sources=@();error=$false;removals=0},
    @{plugins=@($plugin);sources=@();error=$true;removals=0},
    @{plugins=@($plugin);sources=@([pscustomobject]@{name='desktop-mods';root=(Join-Path ([IO.Path]::GetTempPath()) 'replacement-source')});error=$true;removals=0},
    @{plugins=@($plugin);sources=@($owned,$owned);error=$true;removals=0},
    @{plugins=@($plugin,[pscustomobject]@{pluginId='unrelated@desktop-mods'});sources=@($owned);error=$true;removals=0}
)
foreach ($case in $cases) {
    $script:calls = New-Object 'System.Collections.Generic.List[string]'
    $script:plugins = $case.plugins
    $script:sources = $case.sources
    $failed = $false
    try { Remove-ManagerPluginRegistration 'synthetic-cli' $receipt } catch { $failed = $true }
    if ($failed -ne $case.error -or @($script:calls | Where-Object { $_ -match '\bremove\b' }).Count -ne $case.removals) { throw 'Incorrect registration ownership outcome.' }
    if ($case.removals -and $script:calls[1] -ne 'plugin marketplace list --json') { throw 'Removal preceded marketplace ownership verification.' }
}
Write-Output 'Registration ownership: 7 cases passed'
