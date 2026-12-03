param([Parameter(Mandatory=$true)][string]$HeadersArchive)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$output = Join-Path $root 'work/native-attach'
[void][IO.Directory]::CreateDirectory($output)
if ((Get-FileHash -LiteralPath $HeadersArchive -Algorithm SHA256).Hash -ne '7224445E0B8684BC2B05E722F28C7D41ED2FF135B3670ED340B9E6A580430D66') { throw 'Expected the official V8 15.8.62.31 include archive.' }
$headers = Join-Path $output 'include'
[void][IO.Directory]::CreateDirectory($headers)
& tar.exe -xf $HeadersArchive -C $headers
if ($LASTEXITCODE) { throw 'Header extraction failed.' }
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
$visualStudio = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$visualStudio) { throw 'The Windows C++ build tools are required for this experiment.' }
$vcvars = Join-Path $visualStudio 'VC/Auxiliary/Build/vcvars64.bat'
$package = Get-AppxPackage -Name OpenAI.Codex
if ([string]$package.Version -ne '26.1123.13983.0') { throw 'This experiment has not qualified the installed host version.' }
$runtime = Join-Path $package.InstallLocation 'app/chrome.dll'
if ((Get-FileHash -LiteralPath $runtime -Algorithm SHA256).Hash -ne '57E6AFA882DB9F4A5389FDB3B1DDC4B74B71B3B849E0A0C1AD23149DCACFB30D') { throw 'The runtime does not match the qualified build.' }
$exportScript = '@call "' + $vcvars + '" >nul' + "`r`n" + '@dumpbin /nologo /exports "' + $runtime + '"'
$exportFile = Join-Path $output 'exports.cmd'
Set-Content -LiteralPath $exportFile -Value $exportScript -Encoding ASCII
$symbols = & cmd.exe /d /c $exportFile | ForEach-Object { if ($_ -match '^\s+\d+\s+[0-9A-F]+\s+[0-9A-F]+\s+(\S+)') { $Matches[1] } }
if (!$symbols) { throw 'No runtime exports found.' }
@('LIBRARY chrome.dll', 'EXPORTS') + $symbols | Set-Content -LiteralPath (Join-Path $output 'chrome.def') -Encoding ASCII
$source = Join-Path $PSScriptRoot 'adapter.cpp'
$compile = '@call "' + $vcvars + '" >nul' + "`r`n" + '@lib /nologo /def:chrome.def /machine:x64 /out:chrome.lib' + "`r`nif errorlevel 1 exit /b 1`r`n" + '@cl /nologo /LD /MT /W4 /WX /wd4505 /EHsc /std:c++20 /Zc:__cplusplus /external:I include /external:W0 /DUSING_V8_SHARED "' + $source + '" user32.lib shell32.lib bcrypt.lib chrome.lib delayimp.lib /link /DELAYLOAD:chrome.dll /OUT:adapter.dll' + "`r`nif errorlevel 1 exit /b 1`r`n" + '@cl /nologo /MT /W4 /WX /EHsc /std:c++17 /DMOD_MANAGER_DRIVER "' + $source + '" user32.lib shell32.lib bcrypt.lib /link /OUT:attach.exe'
$compileFile = Join-Path $output 'compile.cmd'
Set-Content -LiteralPath $compileFile -Value $compile -Encoding ASCII
Push-Location $output
$hiddenSource = Join-Path $PSScriptRoot 'hidden-start.cpp'
$hiddenBuild = '@cl /nologo /MT /W4 /WX /EHsc /std:c++17 "' + $hiddenSource + '" shell32.lib /link /SUBSYSTEM:WINDOWS /OUT:hidden-start.exe'
Add-Content -LiteralPath $compileFile -Value ("`r`nif errorlevel 1 exit /b 1`r`n" + $hiddenBuild) -Encoding ASCII
try { & cmd.exe /d /c $compileFile; if ($LASTEXITCODE) { throw 'Native experiment compilation failed.' } }
finally { Pop-Location }
Write-Output 'Built the version-qualified native adapter.'
