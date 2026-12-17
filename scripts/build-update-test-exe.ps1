<#
 Builds the normal release prism.exe and ALSO a copy of the same app stamped with a different
 version (default 0.2.1) into C:\Users\Arjun\prism-test-assets, for scripts\e2e-update.mjs.
 Cargo.toml is restored to the real version afterwards and the release exe is rebuilt.
#>
param([string]$TestVersion = '0.2.1', [string]$OutDir = (Join-Path $env:USERPROFILE 'prism-test-assets'))
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $root
$env:PATH += ";$env:USERPROFILE\.cargo\bin"
$env:CARGO_BUILD_JOBS = '32'
$toml = Join-Path $root 'src-tauri\Cargo.toml'
$original = Get-Content $toml -Raw
$real = [regex]::Match($original, '(?m)^version = "([^"]+)"').Groups[1].Value
New-Item -ItemType Directory -Force $OutDir | Out-Null
try {
  ($original -replace '(?m)^version = "[^"]+"', "version = `"$TestVersion`"") | Set-Content $toml -NoNewline
  cmd /c "npx tauri build --no-bundle 2>&1" | Select-Object -Last 1
  if ($LASTEXITCODE -ne 0) { throw 'test build failed' }
  Copy-Item src-tauri\target\release\prism.exe (Join-Path $OutDir "prism-$TestVersion.exe") -Force
} finally {
  $original | Set-Content $toml -NoNewline
}
cmd /c "npx tauri build --no-bundle 2>&1" | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { throw 'release build failed' }
Write-Host "Real version $real built; test exe: $OutDir\prism-$TestVersion.exe"
