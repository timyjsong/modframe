# Build-time acquisition only. The release installer is offline and never downloads Node.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $root 'manager/windows/Common.ps1')
$manifestPath = Join-Path $root 'manager/windows/node-runtime.json'
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($manifest.version -notmatch '^\d+\.\d+\.\d+$' -or $manifest.archive -ne "node-v$($manifest.version)-win-x64.zip") { throw 'Invalid pinned Node release.' }
$cache = Join-Path $root "work/node-runtime/$($manifest.version)-win-x64"
if (Test-Path -LiteralPath $cache) {
    [void](Get-VerifiedNodeRuntime $cache $manifestPath)
    Write-Output "Verified cached Node $($manifest.version)."
    exit 0
}
$work = Join-Path $root 'work/node-runtime'
[void][IO.Directory]::CreateDirectory($work)
$temporary = Join-Path $work ('download-' + [guid]::NewGuid().ToString('N'))
try {
    [void][IO.Directory]::CreateDirectory($temporary)
    $archive = Join-Path $temporary $manifest.archive
    Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$($manifest.version)/$($manifest.archive)" -OutFile $archive
    if ((Get-ManagerHash $archive) -ne $manifest.archiveSha256) { throw 'Node archive differs from the reviewed official checksum.' }
    $payload = Join-Path $temporary 'payload'
    [void][IO.Directory]::CreateDirectory($payload)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        foreach ($name in @('node.exe', 'LICENSE')) {
            $entry = $zip.GetEntry("node-v$($manifest.version)-win-x64/$name")
            if (!$entry) { throw "Official Node archive is missing $name." }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $payload $name))
        }
    } finally { $zip.Dispose() }
    Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $payload 'runtime.json')
    [void](Get-VerifiedNodeRuntime $payload $manifestPath)
    # Both resolved move targets stay inside this build cache.
    if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($cache)) -ne $work -or [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($payload)) -ne $temporary) { throw 'Unexpected runtime cache path.' }
    Move-Item -LiteralPath $payload -Destination $cache
    Write-Output "Prepared verified Node $($manifest.version)."
} finally {
    if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($temporary)) -ne $work -or [IO.Path]::GetFileName($temporary) -notmatch '^download-[a-f0-9]{32}$') { throw 'Unexpected runtime cleanup path.' }
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Recurse -Force }
}
