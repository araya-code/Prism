# Builds the Prism installer folder: Prism-Setup.exe (or Prism-Setup-Lite.exe + .zip with -Lite) + payload.
# Usage:
#   Full offline bundle: powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1 [-Out C:\Users\you\Prism-Setup]
#   Lite GitHub release: powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1 -Lite [-Out C:\Users\you\Prism-Setup-Lite]
#   Single-file Lite setup (one exe, payload packed inside): powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1 -SingleFile [-SingleOut C:\Users\you\Downloads\Prism-Setup-Single]
#     -> <SingleOut>\Prism-Setup-<version>.exe (the Lite contents; staged in %TEMP% and removed afterwards)
# The engines are hard-linked (not copied) when the output is on the same drive, so staging uses no extra disk.
param(
  [string]$Out = '',
  [string]$Engines = "$env:USERPROFILE\prism-engines",
  [string]$Samples = "$env:USERPROFILE\prism-demo-files",
  [string]$WebView2 = "$env:USERPROFILE\prism-installer-assets\MicrosoftEdgeWebView2RuntimeInstallerX64.exe",
  [switch]$Lite,
  [switch]$SingleFile,
  [string]$SingleOut = "$env:USERPROFILE\Downloads\Prism-Setup-Single"
)
$ErrorActionPreference = 'Stop'
if ($SingleFile) {
  # Same contents as -Lite, staged in a fresh private folder (same drive as the engines, so hard links work).
  $Lite = $true
  $Out = Join-Path $env:TEMP ("Prism-Single-stage-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
}
if (-not $Out) {
  $Out = if ($Lite) { "$env:USERPROFILE\Prism-Setup-Lite" } else { "$env:USERPROFILE\Prism-Setup" }
}
$repo = Resolve-Path (Join-Path $PSScriptRoot '..')
$exe = Join-Path $repo 'src-tauri\target\release\prism.exe'
foreach ($need in @($exe, (Join-Path $Engines 'ffmpeg.exe'), $WebView2, $Samples)) { if (-not (Test-Path -LiteralPath $need)) { throw "Missing: $need" } }
$sig = Get-AuthenticodeSignature $WebView2
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Microsoft Corporation') { throw 'The WebView2 installer is not signed by Microsoft.' }

if (-not $Lite) {
  # Full offline package checks: only Computer Science libraries, and every library must be complete.
  $libraries = @(Get-ChildItem (Join-Path $Engines 'zim') -File -Filter '*.zim')
  $excluded = @($libraries | Where-Object { $_.Name -match 'libretexts|biology|biotech|chemistry|medicine' })
  if ($excluded.Count) { throw "Remove excluded libraries first: $($excluded.Name -join ', ')" }
  foreach ($library in $libraries) {
    $reader = [System.IO.File]::Open($library.FullName, 'Open', 'Read', 'ReadWrite')
    try {
      $header = New-Object byte[] 80
      $complete = $reader.Read($header, 0, 80) -eq 80 -and [BitConverter]::ToUInt32($header, 0) -eq 0x044D495A -and $reader.Length -eq ([BitConverter]::ToUInt64($header, 72) + 16)
      if (-not $complete) { throw "Library download is incomplete: $($library.Name)" }
    } finally { $reader.Dispose() }
  }
}

& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo 'installer\build.ps1') -Out (Join-Path $repo 'installer\out')
if ($LASTEXITCODE -ne 0) { throw 'Setup build failed.' }

New-Item -ItemType Directory -Force $Out | Out-Null
$app = Join-Path $Out 'payload\app'
if (Test-Path $app) { Remove-Item $app -Recurse -Force }
New-Item -ItemType Directory -Force $app, (Join-Path $Out 'payload\webview2') | Out-Null
$setupName = if ($Lite) { 'Prism-Setup-Lite.exe' } else { 'Prism-Setup.exe' }
Copy-Item (Join-Path $repo 'installer\out\Prism-Setup.exe') (Join-Path $Out $setupName) -Force
Copy-Item $exe $app -Force
Copy-Item $WebView2 (Join-Path $Out 'payload\webview2') -Force

$sameDrive = (Split-Path -Qualifier $Out) -eq (Split-Path -Qualifier $Engines)
$dest = Join-Path $app 'prism-engines'
$enginesRootLen = $Engines.TrimEnd('\').Length + 1
foreach ($file in Get-ChildItem $Engines -Recurse -File) {
  $rel = $file.FullName.Substring($enginesRootLen)
  if ($Lite -and $rel -match '^(models|zim)(\\|$)') { continue }
  $target = Join-Path $dest $rel
  New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
  if ($sameDrive) { New-Item -ItemType HardLink -Path $target -Target $file.FullName | Out-Null }
  else { Copy-Item $file.FullName $target }
}

$examples = Join-Path $app 'Examples'
robocopy $Samples $examples /MIR /XD extra /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Example copy failed ($LASTEXITCODE)." }
$readme = Join-Path $examples 'README.txt'
if (Test-Path $readme) { (Get-Content $readme -Raw) -replace '\bdemo\b', 'example' | Set-Content -Encoding utf8 $readme }

if ($SingleFile) {
  try {
    $version = (Get-Content (Join-Path $repo 'package.json') -Raw | ConvertFrom-Json).version
    New-Item -ItemType Directory -Force $SingleOut | Out-Null
    Get-ChildItem -LiteralPath $SingleOut -File | Where-Object { $_.Name -like 'Prism-Setup-*.exe' -or $_.Name -like '*.part' } | Remove-Item -Force
    $single = Join-Path $SingleOut "Prism-Setup-$version.exe"
    & (Join-Path $repo 'installer\out\PrismPack.exe') (Join-Path $repo 'installer\out\Prism-Setup.exe') (Join-Path $Out 'payload') $single
    if ($LASTEXITCODE -ne 0) { throw "PrismPack failed ($LASTEXITCODE)." }
  } finally {
    # Only the staging folder this run created (hard links: the engines themselves are not touched).
    if ($Out -like "$env:TEMP\Prism-Single-stage-*" -and (Test-Path -LiteralPath $Out)) { Remove-Item -LiteralPath $Out -Recurse -Force }
  }
  $others = @(Get-ChildItem -LiteralPath $SingleOut | Where-Object { $_.FullName -ne $single })
  if ($others.Count) { Write-Warning ("Other files are in {0}: {1}" -f $SingleOut, ($others.Name -join ', ')) }
  $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $single).Hash
  Write-Host ("Prism single-file setup ready: {0} ({1:N1} MB) SHA-256 {2}" -f $single, ((Get-Item $single).Length / 1MB), $hash) -ForegroundColor Green
} elseif ($Lite) {
  @"
PRISM FOR WINDOWS 10 / 11 (64-bit) - LITE INSTALLER

HOW TO INSTALL
  1. Extract the whole folder (keep "payload" next to Prism-Setup-Lite.exe).
  2. Double-click Prism-Setup-Lite.exe.
  3. Windows asks "Do you want to allow this app to make changes?" Click Yes.
  4. Wait while Prism installs (under a minute). Then click "Open Prism".

All 51 file tools, Learn to code, Document editor, Daily planner, and Focus timer work offline right away.
On first launch, Prism lets you pick your study field(s) and AI model tier to download, or skip for tools only.
To remove Prism: Windows Settings > Apps > Installed apps > Prism > Uninstall.
"@ | Set-Content -Encoding utf8 (Join-Path $Out 'READ-ME.txt')

  $zipPath = Join-Path (Split-Path (Resolve-Path $Out) -Parent) 'Prism-Setup-Lite.zip'
  if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::CreateFromDirectory((Resolve-Path $Out).Path, $zipPath, [System.IO.Compression.CompressionLevel]::Optimal, $true)
  $zipBytes = (Get-Item $zipPath).Length
  if ($zipBytes -ge 2000000000) { throw "Lite zip exceeds 2 GB GitHub release asset limit ($zipBytes bytes)." }
  Write-Host ("Prism Lite installer ready: {0} ({1:N2} GB), zip: {2} ({3:N1} MB)" -f $Out, ((Get-ChildItem $Out -Recurse -File | Measure-Object Length -Sum).Sum / 1GB), $zipPath, ($zipBytes / 1MB)) -ForegroundColor Green
} else {
  @"
PRISM FOR WINDOWS 10 / 11 (64-bit)

HOW TO INSTALL
  1. Double-click Prism-Setup.exe.
  2. Windows asks "Do you want to allow this app to make changes?" Click Yes.
  3. Wait while Prism installs (a few minutes). Then click "Open Prism".

That is all. Nothing else needs to be installed, and Prism works without internet.
Keep the "payload" folder next to Prism-Setup.exe until Setup finishes.
It needs about 19 GB of free disk space (it includes the AI models and the offline study libraries).

If your account can't give administrator permission, Setup offers to install just for you.
To remove Prism: Windows Settings > Apps > Installed apps > Prism > Uninstall.
Example files to try each tool are installed in the Examples folder inside the Prism folder.
If an older Prism is already installed, Setup offers to replace it so Prism appears only once. Your settings and downloads are kept.
Files you make with Prism are saved in your Downloads\Prism folder (change it in Settings > Save files to).
"@ | Set-Content -Encoding utf8 (Join-Path $Out 'READ-ME.txt')

  $size = (Get-ChildItem $Out -Recurse -File | Measure-Object Length -Sum).Sum / 1GB
  Write-Host ("Prism installer ready: {0} ({1:N2} GB)" -f $Out, $size) -ForegroundColor Green
}
