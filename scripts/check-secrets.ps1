param([string]$RepositoryRoot = (Join-Path $PSScriptRoot '..'))
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = [IO.Path]::GetFullPath($RepositoryRoot)
$temporaryRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/')
$temporary = Join-Path $temporaryRoot ('modframe-secrets-' + [guid]::NewGuid().ToString('N'))
$version = '8.30.1'
$archiveName = "gitleaks_${version}_windows_x64.zip"
# Official release asset digest, reviewed with the corresponding release checksum.
$expectedHash = 'd29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e'

Push-Location $root
try {
    $shallow = & git rev-parse --is-shallow-repository
    if ($LASTEXITCODE -ne 0 -or $shallow -ne 'false') { throw 'Secret scanning requires the full Git history (fetch-depth: 0).' }
    [void][IO.Directory]::CreateDirectory($temporary)
    $archive = Join-Path $temporary $archiveName
    Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/gitleaks/gitleaks/releases/download/v$version/$archiveName" -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedHash) { throw 'Gitleaks download checksum did not match the reviewed release.' }
    Expand-Archive -LiteralPath $archive -DestinationPath $temporary
    & (Join-Path $temporary 'gitleaks.exe') git $root '--log-opts=--all --full-history' --redact=100 --no-banner --no-color
    if ($LASTEXITCODE -ne 0) { throw 'Secret scan failed. Review redacted findings locally before sharing details.' }
} finally {
    Pop-Location
    $resolved = [IO.Path]::GetFullPath($temporary).TrimEnd('\', '/')
    if ([IO.Path]::GetDirectoryName($resolved) -ne $temporaryRoot -or [IO.Path]::GetFileName($resolved) -notmatch '^modframe-secrets-[a-f0-9]{32}$') { throw 'Unexpected scanner temporary directory; cleanup refused.' }
    if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
