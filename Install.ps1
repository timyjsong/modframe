param([string]$CodexHome = $env:CODEX_HOME)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'manager/windows/Common.ps1')
if (!$CodexHome) { $CodexHome = Join-Path $env:USERPROFILE '.codex' }
$CodexHome = [IO.Path]::GetFullPath($CodexHome).TrimEnd('\','/')
$tools = Get-ChatGptTools
$payload = Join-Path $PSScriptRoot 'dist/mod-manager'
$metadataPath = Join-Path $payload 'plugins/mod-manager/plugin.json'
if (!(Test-Path -LiteralPath $metadataPath)) { throw 'Use the Windows release archive, or run npm ci and npm run build in a source checkout first.' }
$metadata = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
$root = Join-Path $CodexHome 'mod-manager'
$receiptPath = Join-Path $root 'install.json'
$previousHome = $env:CODEX_HOME
try {
    $env:CODEX_HOME = $CodexHome
    [void][IO.Directory]::CreateDirectory($CodexHome)
    $inventory = Invoke-PluginCli $tools.cli @('plugin','list','--json') | ConvertFrom-Json
    $related = @($inventory.installed | Where-Object { $_.pluginId -like '*@desktop-mods' })
    if (@($related | Where-Object { $_.pluginId -ne 'mod-manager@desktop-mods' }).Count) { throw 'The desktop-mods marketplace is used by another plugin. Installation stopped without replacing it.' }
    $existing = @($related | Where-Object { $_.pluginId -eq 'mod-manager@desktop-mods' })
    $sources = Invoke-PluginCli $tools.cli @('plugin','marketplace','list','--json') | ConvertFrom-Json
    $source = @($sources.marketplaces | Where-Object { $_.name -eq 'desktop-mods' })
    $marketplace = Join-Path $root 'marketplace'
    $replaceSource = $source.Count -and [IO.Path]::GetFullPath($source[0].root) -ne $marketplace
    if ($replaceSource -and !$existing.Count) { throw 'A different marketplace already uses desktop-mods. Installation stopped without replacing it.' }
    if ((Test-Path -LiteralPath $root) -and !(Test-Path -LiteralPath $receiptPath)) { throw 'The target directory already exists without a Mod Manager receipt.' }
    $prior = if (Test-Path -LiteralPath $receiptPath) { Read-ManagerReceipt $receiptPath }
    if ($prior -and [version]$metadata.version -lt [version]$prior.version) { throw 'This installer will not downgrade an installed version. Use a verified rollback snapshot.' }
    [void][IO.Directory]::CreateDirectory($root)
    $installationId = if ($prior) { $prior.id } else { [guid]::NewGuid().ToString() }
    if (!$prior) {
        Write-ManagerJson $receiptPath ([ordered]@{schema=1;owner='mod-manager';id=$installationId;pluginId='mod-manager@desktop-mods';codexHome=$CodexHome;installRoot=$root;version=$metadata.version;nodePath=$tools.node;dataRoot=$null;status='installing'})
    }
    if ($existing.Count) {
        $source = Join-Path $CodexHome ('plugins/cache/desktop-mods/mod-manager/' + $existing[0].version)
        $snapshot = Join-Path $root ('backups/' + $existing[0].version + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
        $files = Save-VerifiedTree $source $snapshot
        Write-ManagerJson (Join-Path $snapshot 'snapshot.json') ([pscustomobject]@{version=$existing[0].version;files=$files})
    }
    $nodeHash = Get-ManagerHash $tools.node
    $runtime = Join-Path $marketplace 'plugins/mod-manager/runtime'
    [void][IO.Directory]::CreateDirectory($runtime)
    $nodePath = Join-Path $runtime 'node.exe'
    Copy-Item -LiteralPath $tools.node -Destination $nodePath -Force
    if ((Get-ManagerHash $nodePath) -ne $nodeHash) { throw 'Runtime copy verification failed.' }
    $license = Join-Path ([IO.Path]::GetDirectoryName($tools.node)) 'LICENSE'
    if (Test-Path -LiteralPath $license) { Copy-Item -LiteralPath $license -Destination (Join-Path $runtime 'LICENSE') -Force }
    [void](Save-VerifiedTree $payload $marketplace)
    $mcpPath = Join-Path $marketplace 'plugins/mod-manager/mcp.json'
    $mcp = Get-Content -LiteralPath $mcpPath -Raw | ConvertFrom-Json
    $mcp.mcpServers.'mod-manager'.command = './runtime/node.exe'
    $mcp.mcpServers.'mod-manager'.env | Add-Member MOD_MANAGER_INSTALL $root -Force
    $mcp.mcpServers.'mod-manager'.env | Add-Member MOD_MANAGER_CODEX_HOME $CodexHome -Force
    Write-ManagerJson $mcpPath $mcp
    $receipt = [ordered]@{
        schema=1;owner='mod-manager';id=$installationId;status='installed'
        pluginId='mod-manager@desktop-mods';codexHome=$CodexHome;installRoot=$root
        version=$metadata.version;nodePath=(Join-Path $CodexHome ('plugins/cache/desktop-mods/mod-manager/' + $metadata.version + '/runtime/node.exe'));dataRoot=$(if ($prior) {$prior.dataRoot} else {$null})
        testedPackage=$tools.packageVersion
    }
    Write-ManagerJson $receiptPath $receipt
    $recovery = Join-Path $root 'windows'
    [void][IO.Directory]::CreateDirectory($recovery)
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'manager/windows/Common.ps1') -Destination $recovery -Force
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'manager/windows/Cleanup.ps1') -Destination $recovery -Force
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'manager/windows/Start-Cleanup.ps1') -Destination $recovery -Force
    if ($replaceSource) { Invoke-PluginCli $tools.cli @('plugin','marketplace','remove','desktop-mods','--json') | Out-Null }
    Invoke-PluginCli $tools.cli @('plugin','marketplace','add',$marketplace) | Out-Null
    Invoke-PluginCli $tools.cli @('plugin','add','mod-manager@desktop-mods','--json') | Out-Null
    $installed = Invoke-PluginCli $tools.cli @('plugin','list','--json') | ConvertFrom-Json
    if (!@($installed.installed | Where-Object { $_.pluginId -eq 'mod-manager@desktop-mods' -and $_.enabled -and $_.version -eq $metadata.version }).Count) { throw 'Plugin installation could not be verified.' }
    $pending = Join-Path $root 'uninstall-request.json'
    if (Test-Path -LiteralPath $pending) { Remove-Item -LiteralPath $pending }
    Write-Output "Installed Mod Manager $($metadata.version). Quit and reopen ChatGPT normally, then choose Explore > Mod Manager. No shortcut or app package was changed."
} finally { $env:CODEX_HOME = $previousHome }
