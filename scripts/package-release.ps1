# Builds the Prism installer folder: Prism-Setup.exe + payload (app, engines, WebView2).
# Usage: powershell -ExecutionPolicy Bypass -File scripts\package-release.ps1 [-Out C:\Users\you\Prism-Setup]
# The engines are hard-linked (not copied) when the output is on the same drive, so staging uses no extra disk.
param(
  [string]$Out = "$env:USERPROFILE\Prism-Setup",
  [string]$Engines = "$env:USERPROFILE\prism-engines",
  [string]$Samples = "$env:USERPROFILE\prism-demo-files",
  [string]$WebView2 = "$env:USERPROFILE\prism-installer-assets\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
)
$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..')
$exe = Join-Path $repo 'src-tauri\target\release\prism.exe'
foreach ($need in @($exe, (Join-Path $Engines 'ffmpeg.exe'), $WebView2, $Samples)) { if (-not (Test-Path -LiteralPath $need)) { throw "Missing: $need" } }
$sig = Get-AuthenticodeSignature $WebView2
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Microsoft Corporation') { throw 'The WebView2 installer is not signed by Microsoft.' }

# Same checks as the demo bundle: only Computer Science libraries, and every library must be complete.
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

& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo 'installer\build.ps1') -Out (Join-Path $repo 'installer\out')
if ($LASTEXITCODE -ne 0) { throw 'Setup build failed.' }

New-Item -ItemType Directory -Force $Out | Out-Null
$app = Join-Path $Out 'payload\app'
if (Test-Path $app) { Remove-Item $app -Recurse -Force }
New-Item -ItemType Directory -Force $app, (Join-Path $Out 'payload\webview2') | Out-Null
Copy-Item (Join-Path $repo 'installer\out\Prism-Setup.exe') $Out -Force
Copy-Item $exe $app -Force
Copy-Item $WebView2 (Join-Path $Out 'payload\webview2') -Force

$sameDrive = (Split-Path -Qualifier $Out) -eq (Split-Path -Qualifier $Engines)
$dest = Join-Path $app 'prism-engines'
foreach ($file in Get-ChildItem $Engines -Recurse -File) {
  $target = Join-Path $dest $file.FullName.Substring($Engines.TrimEnd('\').Length + 1)
  New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
  if ($sameDrive) { New-Item -ItemType HardLink -Path $target -Target $file.FullName | Out-Null }
  else { Copy-Item $file.FullName $target }
}

$examples = Join-Path $app 'Examples'
robocopy $Samples $examples /MIR /XD extra /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Example copy failed ($LASTEXITCODE)." }
$readme = Join-Path $examples 'README.txt'
if (Test-Path $readme) { (Get-Content $readme -Raw) -replace '\bdemo\b', 'example' | Set-Content -Encoding utf8 $readme }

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
"@ | Set-Content -Encoding utf8 (Join-Path $Out 'READ-ME.txt')

$size = (Get-ChildItem $Out -Recurse -File | Measure-Object Length -Sum).Sum / 1GB
Write-Host ("Prism installer ready: {0} ({1:N2} GB)" -f $Out, $size) -ForegroundColor Green
