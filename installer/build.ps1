# Builds Prism-Setup.exe with the C# compiler that ships with Windows (no SDK needed).
# Usage: powershell -ExecutionPolicy Bypass -File installer\build.ps1 [-Out installer\out]
param([string]$Out = (Join-Path $PSScriptRoot 'out'))
$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..')
$version = (Get-Content (Join-Path $repo 'package.json') -Raw | ConvertFrom-Json).version
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw 'The Windows C# compiler was not found (.NET Framework 4).' }
New-Item -ItemType Directory -Force $Out | Out-Null
$gen = Join-Path $Out 'BuildInfo.g.cs'
"static class BuildInfo { public const string Version = `"$version`"; }" | Set-Content -Encoding utf8 $gen
$exe = Join-Path $Out 'Prism-Setup.exe'
& $csc /nologo /target:winexe /platform:x64 /optimize+ /warnaserror+ /codepage:65001 `
  "/win32icon:$repo\src-tauri\icons\icon.ico" "/win32manifest:$PSScriptRoot\app.manifest" `
  "/resource:$repo\src-tauri\icons\128x128.png,logo.png" `
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:Microsoft.CSharp.dll `
  "/out:$exe" "$PSScriptRoot\PrismSetup.cs" "$PSScriptRoot\Payload.cs" $gen
if ($LASTEXITCODE -ne 0) { throw "csc failed ($LASTEXITCODE)" }
# PrismPack.exe (build tool only, never shipped): packs a payload folder into a single-file setup exe.
$pack = Join-Path $Out 'PrismPack.exe'
& $csc /nologo /target:exe /platform:x64 /optimize+ /warnaserror+ /codepage:65001 /main:PrismSetup.PackTool `
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:Microsoft.CSharp.dll `
  "/out:$pack" "$PSScriptRoot\PackTool.cs" "$PSScriptRoot\PrismSetup.cs" "$PSScriptRoot\Payload.cs" $gen
if ($LASTEXITCODE -ne 0) { throw "csc (PrismPack) failed ($LASTEXITCODE)" }
Write-Host ("Built {0} ({1:N0} KB)" -f $exe, ((Get-Item $exe).Length / 1KB)) -ForegroundColor Green
