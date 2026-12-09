param([string]$CodexHome = $env:CODEX_HOME, [string]$DevelopmentProfile, [switch]$AllowCodeRollback)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'manager/windows/Common.ps1')
. (Join-Path $PSScriptRoot 'manager/windows/Activation.ps1')
if (!$CodexHome) { $CodexHome = Join-Path $env:USERPROFILE '.codex' }
$CodexHome = [IO.Path]::GetFullPath($CodexHome).TrimEnd('\','/')
$tools = Get-ChatGptTools
$payload = Join-Path $PSScriptRoot 'dist/mod-manager'
$metadataPath = Join-Path $payload 'plugins/mod-manager/plugin.json'
if (!(Test-Path -LiteralPath $metadataPath)) { throw 'Use the Windows release archive, or run npm ci and npm run build in a source checkout first.' }
$metadata = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
$hasNative = Test-Path -LiteralPath (Join-Path $payload 'plugins/mod-manager/native/adapter.dll')
if ($hasNative -and !$DevelopmentProfile -and $CodexHome -ne (Join-Path $env:USERPROFILE '.codex')) {
    throw 'A non-default Codex home requires an explicit DevelopmentProfile for native activation.'
}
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
    if ($prior -and [version]$metadata.version -lt [version]$prior.version -and !$AllowCodeRollback) { throw 'This installer will not downgrade an installed version. Use Restore.ps1 with a verified rollback snapshot.' }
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
    # The marketplace contains only receipt-owned copies, never mod data. Avoid
    # retaining a native payload when installing a plugin-only build later.
    if (Test-Path -LiteralPath $marketplace) {
        if ([IO.Path]::GetFullPath($marketplace) -ne (Join-Path $root 'marketplace')) { throw 'Unexpected marketplace path.' }
        Remove-ManagerTree $marketplace
    }
    $runtime = Join-Path $marketplace 'plugins/mod-manager/runtime'
    [void][IO.Directory]::CreateDirectory($runtime)
    $nodePath = Join-Path $runtime 'node.exe'
    Copy-Item -LiteralPath $tools.node -Destination $nodePath -Force
    if ((Get-ManagerHash $nodePath) -ne $nodeHash) { throw 'Runtime copy verification failed.' }
    $runtimeLicense = Join-Path $runtime 'LICENSE'
    Copy-Item -LiteralPath $tools.nodeLicense -Destination $runtimeLicense -Force
    if ((Get-ManagerHash $tools.nodeLicense) -ne (Get-ManagerHash $runtimeLicense)) { throw 'Runtime license copy verification failed.' }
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
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'manager/windows/Activation.ps1') -Destination $recovery -Force
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'manager/windows/Verify-Start.ps1') -Destination $recovery -Force
    if ($replaceSource) { Invoke-PluginCli $tools.cli @('plugin','marketplace','remove','desktop-mods','--json') | Out-Null }
    Invoke-PluginCli $tools.cli @('plugin','marketplace','add',$marketplace) | Out-Null
    Invoke-PluginCli $tools.cli @('plugin','add','mod-manager@desktop-mods','--json') | Out-Null
    $installed = Invoke-PluginCli $tools.cli @('plugin','list','--json') | ConvertFrom-Json
    if (!@($installed.installed | Where-Object { $_.pluginId -eq 'mod-manager@desktop-mods' -and $_.enabled -and $_.version -eq $metadata.version }).Count) { throw 'Plugin installation could not be verified.' }
    $pending = Join-Path $root 'uninstall-request.json'
    if (Test-Path -LiteralPath $pending) { Remove-Item -LiteralPath $pending }
    if ($hasNative) {
        $installedPlugin = Split-Path (Split-Path $receipt.nodePath -Parent) -Parent
        & $receipt.nodePath (Join-Path $installedPlugin 'dist/install-entry.cjs') $receiptPath $tools.cli (Join-Path $installedPlugin 'library')
        if ($LASTEXITCODE) { throw 'Mod Manager could not initialize its bundled library.' }
        $receipt = Read-ManagerReceipt $receiptPath
        $taskName = Register-ManagerActivation $receipt $DevelopmentProfile
        $receipt | Add-Member activation ([pscustomobject]@{taskName=$taskName;mode=$(if ($DevelopmentProfile) {'development'} else {'everyday'});profile=$DevelopmentProfile}) -Force
        Write-ManagerJson $receiptPath $receipt
    } elseif ($prior) { Remove-ManagerActivation $prior }
    Write-Output "Installed Mod Manager $($metadata.version). Quit and reopen ChatGPT normally, then choose Explore > Mod Manager. No shortcut or app package was changed."
} finally { $env:CODEX_HOME = $previousHome }
