<#
.SYNOPSIS
  Builds a Prism app update (zip + signed latest.json) and optionally publishes it to the GitHub
  Release tagged `app-feed`, which every installed Prism checks.

.DESCRIPTION
  1. Packs prism.exe (+ update-info.json) into prism-update-X.Y.Z.zip.
  2. Signs the zip's SHA-256 with the owner's ed25519 key (outside the repo) and writes latest.json.
  3. With -Upload: replaces both assets on the `app-feed` release using the token in -TokenFile.
  The token and the private key are read into memory only. They are never printed or stored.

.EXAMPLE
  scripts\make-update-release.ps1 -Version 0.2.0 -NotesFile notes.txt -Upload -TokenFile C:\path\gh-token.txt
#>
param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$ExePath = '',
  [string]$NotesFile = '-',
  [string]$MinVersion = '0.2.0',
  [string]$OutDir = '',
  [string]$Repo = 'araya-code/Prism',
  [string]$FeedTag = 'app-feed',
  [string]$TokenFile = '',
  [string]$ExtraDir = '',
  [switch]$Upload,
  [switch]$KeepOldAssets
)
$ErrorActionPreference = 'Stop'
# $PSScriptRoot can be empty inside param() defaults on Windows PowerShell 5.1, so resolve defaults here.
$here = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
if (-not $ExePath) { $ExePath = Join-Path $here '..\src-tauri\target\release\prism.exe' }
if (-not $OutDir) { $OutDir = Join-Path $here '..\release\update' }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must look like 1.2.3, got '$Version'." }
if (-not (Test-Path $ExePath)) { throw "Missing $ExePath. Build first: npx tauri build --no-bundle" }
$ExePath = (Resolve-Path $ExePath).Path
New-Item -ItemType Directory -Force $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path
$zipName = "prism-update-$Version.zip"
$zipPath = Join-Path $OutDir $zipName
$jsonPath = Join-Path $OutDir 'latest.json'
Remove-Item $zipPath, $jsonPath -ErrorAction SilentlyContinue

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
try {
  [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $ExePath, 'prism.exe', 'Optimal')
  $info = [System.Text.Encoding]::UTF8.GetBytes((@{ version = $Version } | ConvertTo-Json -Compress))
  $entry = $zip.CreateEntry('update-info.json')
  $s = $entry.Open(); $s.Write($info, 0, $info.Length); $s.Dispose()
  if ($ExtraDir -and (Test-Path $ExtraDir)) {
    $base = (Resolve-Path $ExtraDir).Path.TrimEnd('\')
    Get-ChildItem $base -Recurse -File | ForEach-Object {
      $rel = $_.FullName.Substring($base.Length + 1).Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal')
    }
  }
} finally { $zip.Dispose() }

$url = "https://github.com/$Repo/releases/download/$FeedTag/$zipName"
& node (Join-Path $PSScriptRoot 'sign-update.mjs') $zipPath $Version $url $NotesFile $MinVersion $jsonPath
if ($LASTEXITCODE -ne 0) { throw 'Signing failed.' }
Write-Host ("zip: {0:N1} MB" -f ((Get-Item $zipPath).Length / 1MB))

if (-not $Upload) { Write-Host "Built only (no -Upload). Files are in $OutDir"; return }
if (-not $TokenFile -or -not (Test-Path $TokenFile)) { throw 'Pass -TokenFile with a GitHub token file to upload.' }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$token = (Get-Content -Raw $TokenFile).Trim()
$h = @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'prism-release-script' }
$api = "https://api.github.com/repos/$Repo"
try { $rel = Invoke-RestMethod -Headers $h -Uri "$api/releases/tags/$FeedTag" }
catch {
  Write-Host "Creating release $FeedTag"
  $body = @{ tag_name = $FeedTag; target_commitish = 'main'; name = 'Prism app updates (feed)'; body = 'Update feed read by installed copies of Prism. Do not delete. Contains latest.json and the newest prism-update zip.'; prerelease = $false } | ConvertTo-Json
  $rel = Invoke-RestMethod -Headers $h -Method Post -Uri "$api/releases" -Body $body -ContentType 'application/json'
}
$assets = Invoke-RestMethod -Headers $h -Uri "$api/releases/$($rel.id)/assets?per_page=100"
function Remove-Asset($a) { Invoke-RestMethod -Headers $h -Method Delete -Uri "$api/releases/assets/$($a.id)" | Out-Null }
# Upload the zip first, latest.json last, so the feed never points at a missing file.
foreach ($a in $assets) { if ($a.name -eq $zipName) { Remove-Asset $a } }
$up = "https://uploads.github.com/repos/$Repo/releases/$($rel.id)/assets"
Invoke-RestMethod -Headers $h -Method Post -Uri "${up}?name=$zipName" -InFile $zipPath -ContentType 'application/zip' | Out-Null
foreach ($a in $assets) { if ($a.name -eq 'latest.json') { Remove-Asset $a } }
Invoke-RestMethod -Headers $h -Method Post -Uri "${up}?name=latest.json" -InFile $jsonPath -ContentType 'application/json' | Out-Null
if (-not $KeepOldAssets) {
  foreach ($a in $assets) { if ($a.name -like 'prism-update-*.zip' -and $a.name -ne $zipName) { Remove-Asset $a } }
}
$token = $null
Write-Host "Published $zipName and latest.json to release '$FeedTag' on $Repo."
