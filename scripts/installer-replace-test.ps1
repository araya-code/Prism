<#
 Tests "replace the old version" in installer\PrismSetup.cs on this PC with a tiny fake payload.
 Uses the REAL per-user registry key and the REAL default per-user folder (%LOCALAPPDATA%\Programs\Prism),
 so it refuses to run when a Prism install already exists there. Everything it creates is removed again.
 Usage: powershell -ExecutionPolicy Bypass -File scripts\installer-replace-test.ps1 [-Setup path\Prism-Setup.exe]
 Not covered (needs administrator rights): removing an all-users copy in C:\Program Files\Prism.
#>
param([string]$Setup = '')
$ErrorActionPreference = 'Stop'
# $PSScriptRoot can be empty inside param() defaults on Windows PowerShell 5.1, so resolve the default here.
$here = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
if (-not $Setup) { $Setup = Join-Path $here '..\installer\out\Prism-Setup.exe' }
$Setup = (Resolve-Path $Setup).Path
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Prism'
$defaultDir = Join-Path $env:LOCALAPPDATA 'Programs\Prism'
$startLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'Prism.lnk'
$deskLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Prism.lnk'
if ((Test-Path $key) -or (Test-Path $defaultDir) -or (Test-Path $startLink) -or (Test-Path $deskLink)) {
  throw 'A real per-user Prism install or shortcut exists on this PC. Remove it (or back it up) before running this test.'
}
$work = Join-Path $env:TEMP ('prism-replace-test-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$payload = Join-Path $work 'payload'
New-Item -ItemType Directory -Force "$payload\app\prism-engines\models" | Out-Null
# Never create fake .exe files: Windows shows an error window if one is ever started. Use hard links to real
# programs (no extra disk space). The real ffmpeg is the only engine Setup requires.
$realEngine = Join-Path $env:USERPROFILE 'prism-engines\ffmpeg.exe'
if (-not (Test-Path $realEngine)) { throw "Needs the real engines folder: $realEngine" }
$realApp = $Setup   # any real, valid program will do for prism.exe / Uninstall.exe; it is never started
function New-RealExe($path, $source) { if ((Get-Item $source).Length -lt 1MB) { Copy-Item $source $path } else { New-Item -ItemType HardLink -Path $path -Target $source | Out-Null } }
New-RealExe "$payload\app\prism.exe" $realApp
New-RealExe "$payload\app\prism-engines\ffmpeg.exe" $realEngine
[IO.File]::WriteAllText("$payload\app\prism-engines\models\shipped.gguf", 'shipped model')
$results = New-Object System.Collections.ArrayList
function Check($name, $ok, $detail = '') { [void]$results.Add([bool]$ok); Write-Host ('{0}  {1}  {2}' -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $name, $detail) }
function New-OldInstall($dir, [bool]$register) {
  New-Item -ItemType Directory -Force "$dir\prism-engines\models" | Out-Null
  New-RealExe "$dir\prism.exe" $realApp
  New-RealExe "$dir\Uninstall.exe" $realApp
  [IO.File]::WriteAllText("$dir\prism-engines\models\mine.gguf", 'model the person downloaded')
  [IO.File]::WriteAllText("$dir\prism-engines\models\shipped.gguf", 'shipped model')
  if ($register) {
    New-Item -Path $key -Force | Out-Null
    Set-ItemProperty $key DisplayName 'Prism'; Set-ItemProperty $key DisplayVersion '0.2.0'
    Set-ItemProperty $key InstallLocation $dir
  }
}
function Clean-All {
  Remove-Item $key -Recurse -Force -EA 0
  Remove-Item $defaultDir -Recurse -Force -EA 0
  Remove-Item $startLink, $deskLink -Force -EA 0
}
function Run-Setup($newDir, [string[]]$more = @()) {
  $log = Join-Path $work 'setup.log'; Remove-Item $log -EA 0
  $p = Start-Process $Setup -ArgumentList (@('/user', '/silent', '/nolaunch', "/dir=$newDir", "/payload=$payload", "/log=$log") + $more) -Wait -PassThru
  return @{ Exit = $p.ExitCode; Log = (Get-Content $log -Raw -EA 0) }
}
try {
  # S1: old per-user copy in the default folder, new copy goes elsewhere -> old removed, downloaded content kept, one entry.
  Clean-All; New-OldInstall $defaultDir $true
  $new = Join-Path $work 'new1'
  $r = Run-Setup $new
  Check 'S1 exit 0' ($r.Exit -eq 0) "exit $($r.Exit)"
  Check 'S1 old folder removed' (-not (Test-Path $defaultDir))
  Check 'S1 new install present' (Test-Path "$new\prism.exe")
  Check 'S1 downloaded content kept' ((Test-Path "$new\prism-engines\models\mine.gguf") -and ((Get-Content "$new\prism-engines\models\mine.gguf" -Raw) -eq 'model the person downloaded'))
  Check 'S1 shipped file is the new one' ((Get-Content "$new\prism-engines\models\shipped.gguf" -Raw) -eq 'shipped model')
  Check 'S1 exactly one entry, pointing at the new folder' ((Get-ItemProperty $key).InstallLocation -eq $new)
  Check 'S1 log says it replaced the old install' ($r.Log -match 'Removed old install')
  Check 'S1 shortcut points at the new exe' (Test-Path $startLink)
  # Uninstall the new copy again.
  $u = Start-Process "$new\Uninstall.exe" -ArgumentList '/uninstall', '/silent' -Wait -PassThru
  Start-Sleep 5
  Check 'S1 silent uninstall removes the entry and the folder' ((-not (Test-Path $key)) -and (-not (Test-Path $new)))

  # S2: /keepold leaves the old folder alone.
  Clean-All; New-OldInstall $defaultDir $true
  $new = Join-Path $work 'new2'
  $r = Run-Setup $new @('/keepold')
  Check 'S2 exit 0' ($r.Exit -eq 0)
  Check 'S2 /keepold keeps the old folder' ((Test-Path "$defaultDir\prism.exe") -and (Test-Path "$defaultDir\prism-engines\models\mine.gguf"))

  # S3: a default-folder copy with no registry entry (leftover) is also replaced.
  Clean-All; New-OldInstall $defaultDir $false
  $new = Join-Path $work 'new3'
  $r = Run-Setup $new
  Check 'S3 exit 0' ($r.Exit -eq 0)
  Check 'S3 orphan old folder removed, content kept' ((-not (Test-Path $defaultDir)) -and (Test-Path "$new\prism-engines\models\mine.gguf"))

  # S4: normal in-place update (no /dir, registered at the default folder): nothing is treated as "old".
  Clean-All; New-OldInstall $defaultDir $true
  $log = Join-Path $work 's4.log'
  $p = Start-Process $Setup -ArgumentList '/user', '/silent', '/nolaunch', "/payload=$payload", "/log=$log" -Wait -PassThru
  $s4 = Get-Content $log -Raw
  Check 'S4 in-place update works' ($p.ExitCode -eq 0 -and (Test-Path "$defaultDir\prism.exe") -and ((Get-ItemProperty $key).InstallLocation -eq $defaultDir))
  # Only a per-user "old" install would be wrong here; an all-users copy on the PC is reported separately (and left alone without admin rights).
  Check 'S4 user content stays, nothing "replaced"' ((Test-Path "$defaultDir\prism-engines\models\mine.gguf") -and $s4 -notmatch 'Replacing old install: .*installed for your account')

  # S5: the old folder cannot be deleted (a file in it is open): install still succeeds, old copy is reported in the log.
  Clean-All; New-OldInstall $defaultDir $true
  $lock = [IO.File]::Open("$defaultDir\prism-engines\models\mine.gguf", 'Open', 'Read', 'None')
  try {
    $new = Join-Path $work 'new5'
    $r = Run-Setup $new
  } finally { $lock.Close() }
  Check 'S5 install still succeeds (exit 0) and new copy works' ($r.Exit -eq 0 -and (Test-Path "$new\prism.exe") -and ((Get-ItemProperty $key).InstallLocation -eq $new))
  Check 'S5 log explains the old copy could not be removed' ($r.Log -match 'Could not remove old install')
} finally {
  Clean-All
  Remove-Item $work -Recurse -Force -EA 0
}
$bad = @($results | Where-Object { -not $_ }).Count
Write-Host ("`n{0}/{1} passed" -f ($results.Count - $bad), $results.Count)
exit $(if ($bad) { 1 } else { 0 })
