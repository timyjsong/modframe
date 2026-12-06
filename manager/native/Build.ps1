param([Parameter(Mandatory=$true)][string]$HeadersArchive)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$output = Join-Path $root 'work/native-attach'
[void][IO.Directory]::CreateDirectory($output)
$buildFile = Join-Path $PSScriptRoot 'qualified-build.json'
$build = Get-Content -LiteralPath $buildFile -Raw | ConvertFrom-Json
foreach ($version in @($build.packageVersion, $build.v8Version)) {
    if ($version -notmatch '^\d+\.\d+\.\d+\.\d+$') { throw 'Invalid qualified build version.' }
}
foreach ($hash in @($build.runtimeSha256, $build.headersSha256)) {
    if ($hash -notmatch '^[a-f0-9]{64}$') { throw 'Invalid qualified build hash.' }
}
if ((Get-FileHash -LiteralPath $HeadersArchive -Algorithm SHA256).Hash -ne $build.headersSha256) { throw "Expected the official V8 $($build.v8Version) include archive." }
$headers = Join-Path $output 'include'
[void][IO.Directory]::CreateDirectory($headers)
& tar.exe -xf $HeadersArchive -C $headers
if ($LASTEXITCODE) { throw 'Header extraction failed.' }
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
$visualStudio = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$visualStudio) { throw 'The Windows C++ build tools are required for this experiment.' }
$vcvars = Join-Path $visualStudio 'VC/Auxiliary/Build/vcvars64.bat'
$package = Get-AppxPackage -Name OpenAI.Codex
if ([string]$package.Version -ne $build.packageVersion) { throw 'The installed host does not match qualified-build.json.' }
$runtime = Join-Path $package.InstallLocation 'app/chrome.dll'
if ((Get-FileHash -LiteralPath $runtime -Algorithm SHA256).Hash -ne $build.runtimeSha256) { throw 'The runtime does not match the qualified build.' }
$digest = ([regex]::Matches($build.runtimeSha256, '..') | ForEach-Object { '0x' + $_.Value }) -join ','
@('#pragma once', 'namespace qualified {',
    ('inline constexpr wchar_t packageName[] = L"OpenAI.Codex_' + $build.packageVersion + '_x64__2p2nqsd0c76g0";'),
    ('inline constexpr char packageVersion[] = "' + $build.packageVersion + '";'),
    ('inline constexpr char v8Version[] = "' + $build.v8Version + '";'),
    ('inline constexpr unsigned char runtimeSha256[32] = {' + $digest + '};'), '}') |
    Set-Content -LiteralPath (Join-Path $output 'qualified-build.h') -Encoding ASCII
$exportScript = '@call "' + $vcvars + '" >nul' + "`r`n" + '@dumpbin /nologo /exports "' + $runtime + '"'
$exportFile = Join-Path $output 'exports.cmd'
Set-Content -LiteralPath $exportFile -Value $exportScript -Encoding ASCII
$symbols = & cmd.exe /d /c $exportFile | ForEach-Object { if ($_ -match '^\s+\d+\s+[0-9A-F]+\s+[0-9A-F]+\s+(\S+)') { $Matches[1] } }
if (!$symbols) { throw 'No runtime exports found.' }
@('LIBRARY chrome.dll', 'EXPORTS') + $symbols | Set-Content -LiteralPath (Join-Path $output 'chrome.def') -Encoding ASCII
$source = Join-Path $PSScriptRoot 'adapter.cpp'
$compile = '@call "' + $vcvars + '" >nul' + "`r`n" + '@lib /nologo /def:chrome.def /machine:x64 /out:chrome.lib' + "`r`nif errorlevel 1 exit /b 1`r`n" + '@cl /nologo /LD /MT /W4 /WX /wd4505 /EHsc /std:c++20 /Zc:__cplusplus /I . /external:I include /external:W0 /DUSING_V8_SHARED "' + $source + '" user32.lib shell32.lib bcrypt.lib chrome.lib delayimp.lib /link /DELAYLOAD:chrome.dll /OUT:adapter.dll' + "`r`nif errorlevel 1 exit /b 1`r`n" + '@cl /nologo /MT /W4 /WX /EHsc /std:c++17 /I . /DMOD_MANAGER_DRIVER "' + $source + '" user32.lib shell32.lib bcrypt.lib /link /OUT:attach.exe'
$compileFile = Join-Path $output 'compile.cmd'
Set-Content -LiteralPath $compileFile -Value $compile -Encoding ASCII
Push-Location $output
$hiddenSource = Join-Path $PSScriptRoot 'hidden-start.cpp'
$hiddenBuild = '@cl /nologo /MT /W4 /WX /EHsc /std:c++17 "' + $hiddenSource + '" shell32.lib /link /SUBSYSTEM:WINDOWS /OUT:hidden-start.exe'
Add-Content -LiteralPath $compileFile -Value ("`r`nif errorlevel 1 exit /b 1`r`n" + $hiddenBuild) -Encoding ASCII
try { & cmd.exe /d /c $compileFile; if ($LASTEXITCODE) { throw 'Native experiment compilation failed.' } }
finally { Pop-Location }
Copy-Item -LiteralPath $buildFile -Destination (Join-Path $output 'qualified-build.json') -Force
Write-Output 'Built the version-qualified native adapter.'
