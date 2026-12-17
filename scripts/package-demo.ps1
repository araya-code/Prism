# Builds the offline Computer Science demo bundle from the release build.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\package-demo.ps1 [-Out C:\Users\you\Prism-Demo]
param(
  [string]$Out = "$env:USERPROFILE\Prism-Demo",
  [string]$Engines = "$env:USERPROFILE\prism-engines",
  [string]$Samples = "$env:USERPROFILE\prism-demo-files",
  [switch]$Release
)
$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..')
$exe = Join-Path $repo 'src-tauri\target\release\prism.exe'
$msi = Get-ChildItem (Join-Path $repo 'src-tauri\target\release\bundle\msi\*.msi') | Sort-Object LastWriteTime | Select-Object -Last 1
foreach ($need in @($exe, $msi, (Join-Path $Engines 'ffmpeg.exe'))) { if (-not $need -or -not (Test-Path $need)) { throw "Missing: $need. Build the release and stage the engines first." } }

$libraries = @(Get-ChildItem (Join-Path $Engines 'zim') -File -Filter '*.zim')
$excludedLibraries = @($libraries | Where-Object { $_.Name -match 'libretexts|biology|biotech|chemistry|medicine' })
if ($excludedLibraries.Count) {
  throw "Remove excluded libraries from the Computer Science demo source: $($excludedLibraries.Name -join ', ')"
}
foreach ($library in $libraries) {
  $reader = [System.IO.File]::Open($library.FullName, 'Open', 'Read', 'ReadWrite')
  try {
    $header = New-Object byte[] 80
    $complete = $reader.Read($header, 0, 80) -eq 80 -and
      [BitConverter]::ToUInt32($header, 0) -eq 0x044D495A -and
      $reader.Length -eq ([BitConverter]::ToUInt64($header, 72) + 16)
    if (-not $complete) { throw "Library download is incomplete: $($library.Name)" }
  } finally {
    $reader.Dispose()
  }
}
if (-not (Test-Path -LiteralPath $Samples -PathType Container)) {
  throw "Missing demo samples: $Samples"
}

$portable = Join-Path $Out 'Prism-Portable'
$samplesFolder = if ($Release) { 'Examples' } else { 'Demo-Files' }
$heading = if ($Release) { 'PRISM FOR WINDOWS' } else { 'PRISM OFFLINE DEMO' }
New-Item -ItemType Directory -Force $portable, (Join-Path $Out 'Installer') | Out-Null
Copy-Item $exe $portable -Force
robocopy $Engines (Join-Path $portable 'prism-engines') /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Engine copy failed ($LASTEXITCODE)." }
robocopy $Samples (Join-Path $Out $samplesFolder) /MIR /XD extra /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Demo sample copy failed ($LASTEXITCODE)." }
Copy-Item $msi.FullName (Join-Path $Out 'Installer') -Force
Copy-Item (Join-Path $PSScriptRoot 'install-engines.ps1') (Join-Path $Out 'Installer') -Force

@"
$heading

Option A, portable (recommended, nothing to install):
  Open Prism-Portable and double-click prism.exe.
  The engines in Prism-Portable\prism-engines are found automatically.
  Needs Windows 10/11 x64 with Microsoft Edge WebView2 (built into Windows 11).

Option B, installer:
  1. Run Installer\$($msi.Name) and accept the prompts.
  2. Right-click Installer\install-engines.ps1 > Run with PowerShell, or run:
     powershell -ExecutionPolicy Bypass -File Installer\install-engines.ps1 -Source Prism-Portable\prism-engines
     This copies the engines to %LOCALAPPDATA%\Prism\prism-engines (no admin needed) and checks each one.

In Prism, open Settings > Check engines. Every engine should say Available.
Sample files are in $samplesFolder. See $samplesFolder\README.txt.
Prism works offline with the included engines, models and libraries.
"@ | Set-Content -Encoding utf8 (Join-Path $Out 'START-HERE.txt')

$size = (Get-ChildItem $Out -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("Prism bundle ready: {0} ({1:N0} MB)" -f $Out, $size) -ForegroundColor Green
