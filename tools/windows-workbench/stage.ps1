# Run in the publishing account, after building the native-rail experiment.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'WindowsWorkbench'
if (Test-Path -LiteralPath $root) { throw "Workbench is already staged at $root." }
$experiment = (Resolve-Path (Join-Path $PSScriptRoot '../../experiments/native-rail')).Path
$marketFiles = @('.agents/plugins/marketplace.json', 'plugins/rail-entry/plugin.json', 'plugins/rail-entry/mcp.json',
                'plugins/rail-entry/dist/server.cjs', 'plugins/rail-entry/dist/view.js')
foreach ($file in $marketFiles) {
    if (!(Test-Path -LiteralPath (Join-Path $experiment $file) -PathType Leaf)) { throw "Build artifact missing: $file" }
}

# Publish the kit as one directory rename. Workbench users can read queued builds.
$staged = $root + '.stage-' + [guid]::NewGuid().ToString('N')
[void][IO.Directory]::CreateDirectory($staged)
$publisher = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = Get-Acl -LiteralPath $staged
$acl.SetAccessRuleProtection($true, $false)
foreach ($pair in @(@($publisher.Value,'FullControl'), @('S-1-5-18','FullControl'), @('S-1-5-32-544','FullControl'), @('S-1-5-32-545','ReadAndExecute'))) {
    $sid = [Security.Principal.SecurityIdentifier]::new($pair[0])
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid, $pair[1], 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.SetAccessRule($rule)
}
Set-Acl -LiteralPath $staged -AclObject $acl
[IO.File]::WriteAllText((Join-Path $staged 'publisher.sid'), $publisher.Value)
foreach ($dir in 'inbox','builds') { [void][IO.Directory]::CreateDirectory((Join-Path $staged $dir)) }
$hashes = [ordered]@{}
foreach ($file in $marketFiles) {
    $source = Join-Path $experiment $file
    $target = Join-Path $staged ('marketplace/' + $file)
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
    Copy-Item -LiteralPath $source -Destination $target
    if ($file -ne 'plugins/rail-entry/dist/view.js') { $hashes[$file] = (Get-FileHash -LiteralPath $source).Hash.ToLowerInvariant() }
}
[IO.File]::WriteAllText((Join-Path $staged 'host-hashes.json'), ($hashes | ConvertTo-Json))
foreach ($file in 'worker.mjs','backend.mjs','queue.mjs','README.md') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $staged
}
$fx = Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET/Framework64/v4.0.30319'
$exe = Join-Path $staged 'WindowsWorkbench.exe'
& (Join-Path $fx 'csc.exe') /nologo /optimize+ /target:exe "/out:$exe" "/reference:$fx/WPF/UIAutomationClient.dll" "/reference:$fx/WPF/UIAutomationTypes.dll" "/reference:$fx/WPF/WindowsBase.dll" (Join-Path $PSScriptRoot 'WindowsWorkbench.cs') (Join-Path $experiment 'ObserveRail.cs')
if ($LASTEXITCODE -ne 0) { throw 'Workbench compilation failed.' }
[IO.Directory]::Move($staged, $root)
Write-Output "Workbench is staged at $root."
