# Installs the offline engine pack for Prism and checks every engine. No administrator rights needed.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\install-engines.ps1 [-Source D:\prism-engines]
# Prism looks for engines in: PRISM_ENGINE_DIR, a prism-engines folder beside prism.exe (portable/USB),
# then %LOCALAPPDATA%\Prism\prism-engines (used here, so it works with the MSI install in Program Files).
param(
  [string]$Source = '',
  [string]$Target = "$env:LOCALAPPDATA\Prism\prism-engines"
)
$ErrorActionPreference = 'Stop'

if (-not $Source) {
  $candidates = @((Join-Path $PSScriptRoot '..\prism-engines'), (Join-Path $PSScriptRoot 'prism-engines'), "$env:USERPROFILE\prism-engines")
  $Source = $candidates | Where-Object { Test-Path (Join-Path $_ 'ffmpeg.exe') } | Select-Object -First 1
}
if (-not $Source -or -not (Test-Path (Join-Path $Source 'ffmpeg.exe'))) { throw 'No engine pack found. Pass -Source with the prism-engines folder.' }
$Source = (Resolve-Path $Source).Path

if ($Source -ne $Target) {
  Write-Host "Copying engines from $Source to $Target ..."
  New-Item -ItemType Directory -Force $Target | Out-Null
  robocopy $Source $Target /E /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copy failed (robocopy exit $LASTEXITCODE)." }
}

$env:TESSDATA_PREFIX = Join-Path $Target 'tessdata'
# Run each check through cmd so stderr output (llama-server prints its version there) is not
# turned into a PowerShell error by Windows PowerShell 5.1.
function Get-Engine([string]$exe, [string]$arguments) {
  $path = Join-Path $Target $exe
  if (-not (Test-Path $path)) { return $null }
  cmd /c ""$path" $arguments 2>&1"
}
$checks = [ordered]@{
  'FFmpeg'    = { Get-Engine 'ffmpeg.exe' '-hide_banner -version' | Select-Object -First 1 }
  'qpdf'      = { Get-Engine 'qpdf.exe' '--version' | Select-Object -First 1 }
  'Tesseract' = { Get-Engine 'tesseract.exe' '--list-langs' | Where-Object { "$_".Trim() -eq 'eng' } }
  'Kiwix'     = { Get-Engine 'kiwix-serve.exe' '--version' | Select-Object -First 1 }
  'Local AI'  = { if (Test-Path "$Target\models\prism-qwen.gguf") { Get-Engine 'llama-server.exe' '--version' | Where-Object { "$_" -match 'version' } | Select-Object -First 1 } }
}
$failed = 0
foreach ($name in $checks.Keys) {
  $out = try { & $checks[$name] } catch { $null }
  if ($out) { Write-Host ("  OK    {0,-10} {1}" -f $name, "$out") -ForegroundColor Green }
  else { Write-Host ("  FAIL  {0}" -f $name) -ForegroundColor Red; $failed++ }
}
if ($failed) { throw "$failed engine(s) failed. Re-copy the pack and try again." }
Write-Host 'All engines ready. Open Prism and choose Settings > Check engines.' -ForegroundColor Green
