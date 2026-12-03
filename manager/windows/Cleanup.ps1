param([Parameter(Mandatory=$true)][string]$ReceiptPath, [int]$WaitPid = 0)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Common.ps1')
. (Join-Path $PSScriptRoot 'Activation.ps1')
$previousHome = $env:CODEX_HOME
try {
    $receipt = Read-ManagerReceipt $ReceiptPath
    $root = [IO.Path]::GetFullPath($receipt.installRoot)
    $env:CODEX_HOME = $receipt.codexHome
    Remove-ManagerActivation $receipt
    if ($receipt.dataRoot) {
        $stop = Join-Path (Split-Path (Split-Path $receipt.nodePath -Parent) -Parent) 'dist/stop-entry.cjs'
        if (Test-Path -LiteralPath $stop) {
            & $receipt.nodePath $stop $receipt.dataRoot
            if ($LASTEXITCODE) { throw 'The mod runtime could not stop. No plugin files were removed.' }
        }
    }
    $requestPath = Join-Path $root 'uninstall-request.json'
    $requestId = if (Test-Path -LiteralPath $requestPath) { (Get-Content -LiteralPath $requestPath -Raw | ConvertFrom-Json).requestId } else { [guid]::NewGuid().ToString() }
    Write-ManagerJson (Join-Path $root 'uninstall-status.json') ([pscustomobject]@{requestId=$requestId;status='waiting-for-backend'})
    if ($WaitPid -gt 0) {
        $owner = Get-Process -Id $WaitPid -ErrorAction SilentlyContinue
        if ($owner) {
            if ($owner.Path -ne $receipt.nodePath) { throw 'Unexpected backend process. No files were removed.' }
            $owner.WaitForExit(30000) | Out-Null
            if (!$owner.HasExited) { throw 'The Mod Manager backend has not stopped. Quit ChatGPT and retry uninstall.' }
        }
    }
    if ($WaitPid -gt 0 -and (!(Test-Path -LiteralPath $requestPath) -or (Get-Content -LiteralPath $requestPath -Raw | ConvertFrom-Json).requestId -ne $requestId)) { throw 'Removal was superseded by a newer installation.' }
    Write-ManagerJson (Join-Path $root 'uninstall-status.json') ([pscustomobject]@{requestId=$requestId;status='removing-plugin'})
    $tools = Get-ChatGptTools -CliOnly
    $inventory = Invoke-PluginCli $tools.cli @('plugin','list','--json') | ConvertFrom-Json
    if (@($inventory.installed | Where-Object { $_.pluginId -like '*@desktop-mods' -and $_.pluginId -ne $receipt.pluginId }).Count) { throw 'Another plugin uses this marketplace. Removal stopped.' }
    if (@($inventory.installed | Where-Object { $_.pluginId -eq $receipt.pluginId }).Count) {
        Invoke-PluginCli $tools.cli @('plugin','remove',$receipt.pluginId,'--json') | Out-Null
    }
    $sources = Invoke-PluginCli $tools.cli @('plugin','marketplace','list','--json') | ConvertFrom-Json
    $source = @($sources.marketplaces | Where-Object { $_.name -eq 'desktop-mods' })
    if ($source.Count) {
        if ([IO.Path]::GetFullPath($source[0].root) -ne (Join-Path $root 'marketplace')) { throw 'The marketplace belongs to a different installation. It was not removed.' }
        Invoke-PluginCli $tools.cli @('plugin','marketplace','remove','desktop-mods','--json') | Out-Null
    }
    if ($receipt.dataRoot) {
        $data = [IO.Path]::GetFullPath($receipt.dataRoot).TrimEnd('\','/')
        $parent = Join-Path $receipt.codexHome 'plugins/data/agent-plugins'
        if ([IO.Path]::GetDirectoryName($data) -ne $parent) { throw 'Unexpected plugin data directory. It was not removed.' }
        if (Test-Path -LiteralPath $data) {
            if ((Get-Item -LiteralPath $data).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The data directory cannot be a link.' }
            $ownership = Join-Path $data 'mod-manager-installation.json'
            if (!(Test-Path -LiteralPath $ownership)) { $ownership = Join-Path $data 'mod-manager.json' }
            $marker = Get-Content -LiteralPath $ownership -Raw | ConvertFrom-Json
            if ($marker.installationId -ne $receipt.id) { throw 'The data directory does not belong to this installation.' }
            Remove-ManagerTree $data
        }
    }
    # The exact root was checked against CODEX_HOME/mod-manager before any removal.
    Remove-ManagerTree $root
    Write-Output 'Mod Manager, its mods, settings and saved data have been removed. Restart ChatGPT normally to refresh Explore.'
} catch {
    if ($receipt -and (Test-Path -LiteralPath $receipt.installRoot)) {
        Write-ManagerJson (Join-Path $receipt.installRoot 'uninstall-status.json') ([pscustomobject]@{requestId=$requestId;status='failed';message=$_.Exception.Message})
    }
    Write-Error $_
    exit 1
} finally {
    $env:CODEX_HOME = $previousHome
    $scriptDirectory = [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\','/')
    $temporaryRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\','/')
    if ([IO.Path]::GetDirectoryName($scriptDirectory) -eq $temporaryRoot -and
        [IO.Path]::GetFileName($scriptDirectory) -match '^mod-manager-uninstall-[a-zA-Z0-9]+$') {
        Remove-Item -LiteralPath $scriptDirectory -Recurse -Force -ErrorAction SilentlyContinue
    }
}
