$ErrorActionPreference = 'Stop'

function Get-NodeLicensePath([string]$NodePath) {
    foreach ($name in @('LICENSE', 'LICENSE.txt')) {
        $candidate = Join-Path ([IO.Path]::GetDirectoryName($NodePath)) $name
        if ((Test-Path -LiteralPath $candidate -PathType Leaf) -and (Get-Item -LiteralPath $candidate).Length -gt 0) { return $candidate }
    }
    throw 'The selected Node.js runtime is missing its license text. Use a complete official Node.js distribution; installation has not started.'
}

function Get-ChatGptTools {
    param([switch]$CliOnly)
    $package = Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1
    if (!$package) { throw 'Install the ChatGPT Windows desktop app before installing Mod Manager.' }
    $resources = Join-Path $package.InstallLocation 'app/resources'
    $cli = Join-Path $resources 'codex.exe'
    $node = Join-Path $resources 'cua_node/bin/node.exe'
    if (!(Test-Path -LiteralPath $cli -PathType Leaf)) { throw 'This ChatGPT installation does not expose the plugin command. No app files have been changed.' }
    if ($CliOnly) { return [pscustomobject]@{cli=$cli;packageVersion=[string]$package.Version;runtime=(Join-Path $package.InstallLocation 'app/chrome.dll')} }
    if (!(Test-Path -LiteralPath $node -PathType Leaf)) {
        $command = Get-Command node.exe -ErrorAction SilentlyContinue
        if (!$command) { throw 'A compatible Node.js runtime was not found. Install Node.js 22 or later, then run this installer again.' }
        $node = $command.Source
    }
    $major = & $node -p 'parseInt(process.versions.node)'
    if ($LASTEXITCODE -ne 0 -or [int]$major -lt 22) { throw 'Mod Manager requires Node.js 22 or later.' }
    [pscustomobject]@{ cli=$cli; node=$node; nodeLicense=(Get-NodeLicensePath $node); packageVersion=[string]$package.Version }
}

function Read-ManagerReceipt([string]$ReceiptPath) {
    $receipt = Get-Content -LiteralPath $ReceiptPath -Raw | ConvertFrom-Json
    $root = [IO.Path]::GetFullPath([string]$receipt.installRoot).TrimEnd('\','/')
    $homePath = [IO.Path]::GetFullPath([string]$receipt.codexHome).TrimEnd('\','/')
    if ($receipt.schema -ne 1 -or $receipt.owner -ne 'mod-manager' -or
        $receipt.pluginId -ne 'mod-manager@desktop-mods' -or
        $root -ne (Join-Path $homePath 'mod-manager') -or
        [IO.Path]::GetFullPath($ReceiptPath) -ne (Join-Path $root 'install.json')) {
        throw 'Invalid Mod Manager installation receipt. No files were removed.'
    }
    if ((Get-Item -LiteralPath $root).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The installation directory cannot be a link.' }
    $receipt
}

function Invoke-PluginCli([string]$Cli, [string[]]$Arguments) {
    $output = & $Cli @Arguments
    if ($LASTEXITCODE -ne 0) { throw ('ChatGPT plugin command failed: ' + ($Arguments -join ' ')) }
    $output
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
