# Install CHIMERA's CLAP and VST3 from this folder into Common Files\CLAP and Common Files\VST3, the
# folders every Windows DAW scans. Those need an administrator, so it asks for one. Shipped in
# CHIMERA-windows.zip beside "Install CHIMERA.cmd" and "Uninstall CHIMERA.cmd", which run it.
#
#   install.ps1 [-Uninstall] [-NoPause]
#   -NoPause  don't wait for Enter at the end (a double-clicked window would otherwise close at once)
param([switch]$Uninstall, [switch]$NoPause)
$ErrorActionPreference = 'Stop'

function Done([int]$code) {
  if (-not $NoPause) { Read-Host 'Press Enter to close' | Out-Null }
  exit $code
}

# C:\Program Files\Common Files, also from a 32-bit PowerShell (whose CommonProgramFiles is the x86 one)
$common = if ($env:CommonProgramW6432) { $env:CommonProgramW6432 } else { $env:CommonProgramFiles }
$plugins = @(
  @{ Name = 'CHIMERA.clap'; Folder = Join-Path $common 'CLAP' },
  @{ Name = 'CHIMERA.vst3'; Folder = Join-Path $common 'VST3' }
)

$identity = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $identity.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  # again as an administrator, in a window of its own that says how it went
  $again = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"")
  if ($Uninstall) { $again += '-Uninstall' }
  if ($NoPause) { $again += '-NoPause' }
  try {
    $p = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList $again
    exit $p.ExitCode
  } catch {
    Write-Host "CHIMERA installs into $common, which needs an administrator: nothing was changed."
    Done 1
  }
}

if ($Uninstall) {
  # and what an install couldn't delete, or was cut off before it could
  foreach ($dest in $plugins | ForEach-Object { (Join-Path $_.Folder $_.Name), (Join-Path $_.Folder ".$($_.Name).old"), (Join-Path $_.Folder ".$($_.Name).installing") }) {
    if (Test-Path -LiteralPath $dest) {
      try { Remove-Item -LiteralPath $dest -Recurse -Force } catch {
        Write-Host "Couldn't remove $dest. Close your DAW, then run this again."
        Done 1
      }
      Write-Host "removed $dest"
    }
  }
  Write-Host 'CHIMERA is uninstalled. Rescan plugins in your DAW.'
  Done 0
}

foreach ($file in 'CHIMERA.clap', 'CHIMERA.vst3\Contents\x86_64-win\CHIMERA.vst3') {
  if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $file))) {
    Write-Host "This folder has no ${file}: nothing was installed. Unzip the whole download, then run this from its folder."
    Done 1
  }
}

# Each new plugin is copied in beside the old one first, under a name no DAW scans. Only once every copy
# has worked is each old one renamed, the new one renamed into its place, and the old one deleted.
# Windows can refuse to rename a plugin a DAW has loaded: that one stays as it was.
$staged = @()
try {
  # an install cut off between the two renames left a plugin under its old name only
  foreach ($p in $plugins) {
    $old = Join-Path $p.Folder ".$($p.Name).old"
    if ((Test-Path -LiteralPath $old) -and -not (Test-Path -LiteralPath (Join-Path $p.Folder $p.Name))) { Rename-Item -LiteralPath $old -NewName $p.Name }
  }
  foreach ($p in $plugins) {
    New-Item -ItemType Directory -Force -Path $p.Folder | Out-Null
    $new = Join-Path $p.Folder ".$($p.Name).installing"
    $old = Join-Path $p.Folder ".$($p.Name).old"
    foreach ($left in $new, $old) { if (Test-Path -LiteralPath $left) { Remove-Item -LiteralPath $left -Recurse -Force } }
    $staged += $new
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $p.Name) -Destination $new -Recurse
    # downloaded files carry the internet's mark, which some hosts and Windows' checks hold against them
    Get-ChildItem -LiteralPath $new -Recurse -File -Force | Unblock-File
  }
  foreach ($p in $plugins) {
    $dest = Join-Path $p.Folder $p.Name
    $new = Join-Path $p.Folder ".$($p.Name).installing"
    $old = Join-Path $p.Folder ".$($p.Name).old"
    $had = Test-Path -LiteralPath $dest
    if ($had) { Rename-Item -LiteralPath $dest -NewName ".$($p.Name).old" }
    try { Rename-Item -LiteralPath $new -NewName $p.Name } catch {
      if ($had) { Rename-Item -LiteralPath $old -NewName $p.Name }
      throw
    }
    # a loaded CLAP can be renamed but not deleted: the next install or uninstall does that
    if ($had) { Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction SilentlyContinue }
  }
} catch {
  $why = $_.Exception.Message
  foreach ($s in $staged) { if (Test-Path -LiteralPath $s) { Remove-Item -LiteralPath $s -Recurse -Force -ErrorAction SilentlyContinue } }
  Write-Host "Couldn't install: $why"
  Write-Host 'If your DAW is open with CHIMERA loaded, close it, then run this again.'
  Done 1
}

Write-Host 'CHIMERA is installed:'
foreach ($p in $plugins) { Write-Host "  $(Join-Path $p.Folder $p.Name)" }
Write-Host 'Rescan plugins in your DAW, and put CHIMERA on an instrument track.'
Done 0
