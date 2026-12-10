$ErrorActionPreference = 'Stop'

function Get-VerifiedNodeRuntime([string]$RuntimeRoot, [string]$ManifestPath = (Join-Path $PSScriptRoot 'node-runtime.json')) {
    $expected = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
    $manifestFile = Join-Path $RuntimeRoot 'runtime.json'
    if (!(Test-Path -LiteralPath $manifestFile -PathType Leaf)) { throw 'Bundled Node runtime is missing. Use the complete Windows release archive or run npm run runtime:prepare and rebuild with --runtime.' }
    $actual = Get-Content -LiteralPath $manifestFile -Raw | ConvertFrom-Json
    foreach ($field in @('version', 'platform', 'arch', 'archive', 'archiveSha256', 'executableSha256', 'licenseSha256')) {
        if (!$expected.$field -or $actual.$field -cne $expected.$field) { throw 'Bundled Node manifest differs from the reviewed release.' }
    }
    if ($expected.platform -ne 'win32' -or $expected.arch -ne 'x64') { throw 'Unsupported bundled runtime platform.' }
    $node = Join-Path $RuntimeRoot 'node.exe'
    $license = Join-Path $RuntimeRoot 'LICENSE'
    foreach ($check in @(@($node, $expected.executableSha256), @($license, $expected.licenseSha256))) {
        if (!(Test-Path -LiteralPath $check[0] -PathType Leaf) -or (Get-ManagerHash $check[0]) -ne $check[1]) { throw 'Bundled Node executable or license failed checksum verification. Installation has not started.' }
    }
    # No unverified executable runs during preflight.
    $identity = & $node -p 'JSON.stringify({version:process.versions.node,platform:process.platform,arch:process.arch})'
    if ($LASTEXITCODE -ne 0) { throw 'Bundled Node could not start.' }
    $identity = $identity | ConvertFrom-Json
    if ($identity.version -ne $expected.version -or $identity.platform -ne $expected.platform -or $identity.arch -ne $expected.arch) { throw 'Bundled Node identity mismatch.' }
    [pscustomobject]@{node=$node;version=$expected.version}
}

function Get-ChatGptTools {
    param([switch]$CliOnly)
    $package = Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1
    if (!$package) { throw 'Install the ChatGPT Windows desktop app before installing Modframe.' }
    $resources = Join-Path $package.InstallLocation 'app/resources'
    $cli = Join-Path $resources 'codex.exe'
    if (!(Test-Path -LiteralPath $cli -PathType Leaf)) { throw 'This ChatGPT installation does not expose the plugin command. No app files have been changed.' }
    [pscustomobject]@{cli=$cli;packageVersion=[string]$package.Version;runtime=(Join-Path $package.InstallLocation 'app/chrome.dll')}
}

function Read-ManagerReceipt([string]$ReceiptPath) {
    $receipt = Get-Content -LiteralPath $ReceiptPath -Raw | ConvertFrom-Json
    $root = [IO.Path]::GetFullPath([string]$receipt.installRoot).TrimEnd('\','/')
    $homePath = [IO.Path]::GetFullPath([string]$receipt.codexHome).TrimEnd('\','/')
    if ($receipt.schema -ne 1 -or $receipt.owner -ne 'mod-manager' -or
        $receipt.pluginId -ne 'mod-manager@desktop-mods' -or
        $root -ne (Join-Path $homePath 'mod-manager') -or
        [IO.Path]::GetFullPath($ReceiptPath) -ne (Join-Path $root 'install.json')) {
        throw 'Invalid Modframe installation receipt. No files were removed.'
    }
    if ((Get-Item -LiteralPath $root).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The installation directory cannot be a link.' }
    $receipt
}

function Invoke-PluginCli([string]$Cli, [string[]]$Arguments) {
    $output = & $Cli @Arguments
    if ($LASTEXITCODE -ne 0) { throw ('ChatGPT plugin command failed: ' + ($Arguments -join ' ')) }
    $output
}

function Get-ManagerRegistrationOwnership([string]$Cli, $Receipt) {
    $inventory = Invoke-PluginCli $Cli @('plugin','list','--json') | ConvertFrom-Json
    if (@($inventory.installed | Where-Object { $_.pluginId -like '*@desktop-mods' -and $_.pluginId -ne $Receipt.pluginId }).Count) { throw 'Another plugin uses this marketplace. Removal stopped.' }
    $installed = @($inventory.installed | Where-Object { $_.pluginId -eq $Receipt.pluginId }).Count -gt 0
    $sources = Invoke-PluginCli $Cli @('plugin','marketplace','list','--json') | ConvertFrom-Json
    $source = @($sources.marketplaces | Where-Object { $_.name -eq 'desktop-mods' })
    if ($source.Count -gt 1 -or ($installed -and !$source.Count)) { throw 'Plugin ownership could not be verified. No registration was removed.' }
    if ($source.Count) {
        $expected = [IO.Path]::GetFullPath((Join-Path $Receipt.installRoot 'marketplace')).TrimEnd('\','/')
        if (!$source[0].root -or [IO.Path]::GetFullPath($source[0].root).TrimEnd('\','/') -ne $expected) { throw 'The marketplace belongs to a different installation. No registration was removed.' }
    }
    [pscustomobject]@{installed=$installed;marketplace=($source.Count -eq 1)}
}

function Remove-ManagerPluginRegistration([string]$Cli, $Receipt) {
    # Recheck immediately before either mutation, including after a backend wait.
    $owned = Get-ManagerRegistrationOwnership $Cli $Receipt
    if ($owned.installed) { Invoke-PluginCli $Cli @('plugin','remove',$Receipt.pluginId,'--json') | Out-Null }
    if ($owned.marketplace) { Invoke-PluginCli $Cli @('plugin','marketplace','remove','desktop-mods','--json') | Out-Null }
}

function Get-ManagerHash([string]$Path) {
    $stream = [IO.File]::OpenRead($Path)
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try { [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-','') }
    finally { $stream.Dispose(); $algorithm.Dispose() }
}

function Save-VerifiedTree([string]$Source, [string]$Destination) {
    $sourcePath = [IO.Path]::GetFullPath($Source).TrimEnd('\','/')
    [void][IO.Directory]::CreateDirectory($Destination)
    $files = @(foreach ($file in Get-ChildItem -LiteralPath $sourcePath -Force -File -Recurse) {
        if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked installation files are not supported.' }
        $relative = $file.FullName.Substring($sourcePath.Length).TrimStart('\','/')
        $target = Join-Path $Destination $relative
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
        Copy-Item -LiteralPath $file.FullName -Destination $target
        $hash = Get-ManagerHash $file.FullName
        if ($hash -ne (Get-ManagerHash $target)) { throw 'Snapshot verification failed.' }
        [pscustomobject]@{path=$relative;sha256=$hash}
    })
    if (!$files.Count) { throw 'Refusing an empty installation snapshot.' }
    $files
}

function Write-ManagerJson([string]$Path, $Value) {
    [IO.File]::WriteAllText($Path, ($Value | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding($false)))
}

function Remove-ManagerTree([string]$Path) {
    # Callers validate the root against the installation receipt. Remove links
    # themselves, never recurse through a nested junction into unrelated data.
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        if ($item.PSIsContainer) { [IO.Directory]::Delete($item.FullName) } else { [IO.File]::Delete($item.FullName) }
        return
    }
    foreach ($child in Get-ChildItem -LiteralPath $item.FullName -Force) {
        if ($child.PSIsContainer) { Remove-ManagerTree $child.FullName }
        else { [IO.File]::Delete($child.FullName) }
    }
    [IO.Directory]::Delete($item.FullName)
}
