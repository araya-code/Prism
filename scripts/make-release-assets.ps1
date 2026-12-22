# Prepares GitHub Release assets from prism-engines:
# - Copies/hard-links files <= MaxPartBytes (default 1.9 GB < 2 GB GitHub asset limit)
# - Splits larger files into <file>.part001, <file>.part002, ...
# - Computes exact byte lengths and SHA-256 hashes for every file and part
# - Writes content-manifest.json ready to upload alongside the assets.
# Does NOT upload anything or use any tokens.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\make-release-assets.ps1 [-Engines C:\Users\you\prism-engines] [-Out C:\Users\you\Prism-Release-Assets]
param(
  [string]$Engines = "$env:USERPROFILE\prism-engines",
  [string]$Out = "$env:USERPROFILE\Prism-Release-Assets",
  [string]$SeedManifest = '',
  [string]$ReleaseBaseUrl = '',
  [string]$Version = '',
  [int64]$MaxPartBytes = 1900000000
)
$ErrorActionPreference = 'Stop'
# $PSScriptRoot can be empty inside param() defaults on Windows PowerShell 5.1, so resolve the default here.
$here = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
if (-not $SeedManifest) { $SeedManifest = Join-Path $here '..\src\content-manifest.json' }

if ($MaxPartBytes -le 0) { throw 'MaxPartBytes must be positive.' }
if (-not (Test-Path -LiteralPath $SeedManifest)) { throw "Missing SeedManifest: $SeedManifest" }
if (-not (Test-Path -LiteralPath $Engines)) { throw "Missing Engines directory: $Engines" }

$manifest = Get-Content -LiteralPath $SeedManifest -Raw | ConvertFrom-Json
if ($ReleaseBaseUrl) { $manifest.releaseBaseUrl = $ReleaseBaseUrl.TrimEnd('/') }
if ($Version) { $manifest.version = $Version }

New-Item -ItemType Directory -Force -Path $Out | Out-Null
$OutResolved = (Resolve-Path -LiteralPath $Out).Path
$EnginesResolved = (Resolve-Path -LiteralPath $Engines).Path
$sameDrive = (Split-Path -Qualifier $OutResolved) -eq (Split-Path -Qualifier $EnginesResolved)

function Get-Sha256Hex([string]$FilePath) {
  (Get-FileHash -Algorithm SHA256 -LiteralPath $FilePath).Hash.ToLowerInvariant()
}

function Stage-Asset([string]$SourcePath, [string]$FileName, [psobject]$Entry) {
  if (-not (Test-Path -LiteralPath $SourcePath)) {
    throw "Missing source asset: $SourcePath"
  }
  $info = Get-Item -LiteralPath $SourcePath
  $totalBytes = [int64]$info.Length
  $fullSha = Get-Sha256Hex $SourcePath
  $Entry.bytes = $totalBytes
  $Entry.sha256 = $fullSha

  if ($totalBytes -le $MaxPartBytes) {
    $dest = Join-Path $OutResolved $FileName
    if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Force }
    if ($sameDrive) {
      New-Item -ItemType HardLink -Path $dest -Target $SourcePath | Out-Null
    } else {
      Copy-Item -LiteralPath $SourcePath -Destination $dest -Force
    }
    if ($Entry.PSObject.Properties['parts']) {
      $Entry.PSObject.Properties.Remove('parts')
    }
    return ,@($FileName)
  }

  $parts = New-Object System.Collections.ArrayList
  $createdNames = New-Object System.Collections.ArrayList
  $buffer = New-Object byte[] (4 * 1024 * 1024)
  $reader = [System.IO.File]::Open($SourcePath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
  try {
    $index = 1
    while ($reader.Position -lt $reader.Length) {
      $partName = "{0}.part{1:D3}" -f $FileName, $index
      $partPath = Join-Path $OutResolved $partName
      if (Test-Path -LiteralPath $partPath) { Remove-Item -LiteralPath $partPath -Force }

      $sha = [System.Security.Cryptography.SHA256]::Create()
      $writer = [System.IO.File]::Create($partPath)
      [int64]$written = 0
      try {
        while ($written -lt $MaxPartBytes) {
          $toRead = [int][Math]::Min([int64]$buffer.Length, $MaxPartBytes - $written)
          $read = $reader.Read($buffer, 0, $toRead)
          if ($read -le 0) { break }
          $writer.Write($buffer, 0, $read)
          $sha.TransformBlock($buffer, 0, $read, $null, 0) | Out-Null
          $written += $read
        }
        $sha.TransformFinalBlock([byte[]]@(), 0, 0) | Out-Null
      } finally {
        $writer.Dispose()
      }
      $partSha = ([System.BitConverter]::ToString($sha.Hash) -replace '-', '').ToLowerInvariant()
      $sha.Dispose()

      [void]$parts.Add([PSCustomObject]@{
        name = $partName
        bytes = $written
        sha256 = $partSha
      })
      [void]$createdNames.Add($partName)
      $index++
    }
  } finally {
    $reader.Dispose()
  }

  $Entry | Add-Member -MemberType NoteProperty -Name 'parts' -Value ($parts.ToArray()) -Force
  return ,($createdNames.ToArray())
}

$assetCount = 0
$splitCount = 0

foreach ($model in $manifest.models) {
  $src = Join-Path (Join-Path $EnginesResolved 'models') $model.file
  $names = Stage-Asset $src $model.file $model
  $assetCount += $names.Count
  if ($names.Count -gt 1) { $splitCount++ }
  Write-Host ("  Model  {0,-28} {1,12:N0} bytes  ({2} asset{3})" -f $model.file, $model.bytes, $names.Count, $(if ($names.Count -eq 1) { '' } else { 's' }))
}

foreach ($pack in $manifest.packs) {
  foreach ($file in $pack.files) {
    $src = Join-Path (Join-Path $EnginesResolved $pack.kind) $file.name
    $names = Stage-Asset $src $file.name $file
    $assetCount += $names.Count
    if ($names.Count -gt 1) { $splitCount++ }
    Write-Host ("  Pack   {0,-42} {1,12:N0} bytes  ({2} asset{3})" -f $file.name, $file.bytes, $names.Count, $(if ($names.Count -eq 1) { '' } else { 's' }))
  }
}

$manifestOut = Join-Path $OutResolved 'content-manifest.json'
$json = $manifest | ConvertTo-Json -Depth 10
[System.IO.File]::WriteAllText($manifestOut, $json, (New-Object System.Text.UTF8Encoding $false))

Write-Host ""
Write-Host ("Release assets ready in {0}: {1} asset files ({2} split), plus content-manifest.json" -f $OutResolved, $assetCount, $splitCount) -ForegroundColor Green
Write-Host "Upload all files in that folder to your GitHub Release when ready."
