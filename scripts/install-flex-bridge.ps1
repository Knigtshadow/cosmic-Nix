# Cosmic Nix - install a Cosmic Nix-aware Flex Product Manager.
#
# Flex Product Manager lives in "C:\Program Files" (not writable without an
# administrator), so this script never touches the official install. It makes a
# portable copy under %LOCALAPPDATA%\CosmicNix\FlexProductManager, extracts the
# Electron app.asar to a plain app/ directory (the shipped build has the
# OnlyLoadAppFromAsar fuse off), and patches it so that:
#
#   * a panel installed in Flex is registered in Cosmic Nix immediately;
#   * a panel removed in Flex is removed from Cosmic Nix;
#   * installs made while Cosmic Nix is offline are queued and applied later;
#   * the top bar shows "Cosmic Nix · N Flex" when the backend is reachable.
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-flex-bridge.ps1
#   ... -Refresh     # re-copy + re-patch (run after Flex Product Manager updates)
#   ... -Launch      # open the portable copy when it is ready
#   ... -Shortcut    # also add a Desktop shortcut
#
# The official Flex Product Manager keeps working exactly as before.

param(
  [switch]$Refresh,
  [switch]$Launch,
  [switch]$Shortcut
)

$ErrorActionPreference = 'Stop'

$sourceDir = 'C:\Program Files\Flex Product Manager'
$sourceResources = Join-Path $sourceDir 'resources'
$destRoot = Join-Path $env:LOCALAPPDATA 'CosmicNix\FlexProductManager'
$destResources = Join-Path $destRoot 'resources'
$destExe = Join-Path $destRoot 'Flex Product Manager.exe'
$markerFile = Join-Path $destRoot 'cosmic-nix-portable.json'
$patchScript = Join-Path $PSScriptRoot 'flex_bridge_patch.py'
$repoRoot = Split-Path -Parent $PSScriptRoot

function Write-Step($text) { Write-Host "[flex] $text" -ForegroundColor Cyan }
function Write-Ok($text) { Write-Host "[flex] $text" -ForegroundColor Green }
function Write-Warn2($text) { Write-Host "[flex] $text" -ForegroundColor Yellow }

if (-not (Test-Path -LiteralPath (Join-Path $sourceDir 'Flex Product Manager.exe'))) {
  throw "Flex Product Manager is not installed at '$sourceDir'."
}
if (-not (Test-Path -LiteralPath (Join-Path $sourceResources 'app.asar')) -and
    -not (Test-Path -LiteralPath (Join-Path $sourceResources 'app\app\main.js'))) {
  throw "Flex Product Manager resources not found in '$sourceResources'."
}

# A running Flex blocks its own files. Only the portable copy is closed; the
# official app can keep running while its files are read.
$portableRunning = Get-Process -Name 'Flex Product Manager' -ErrorAction SilentlyContinue |
  Where-Object { $_.Path -and $_.Path.StartsWith($destRoot, [StringComparison]::OrdinalIgnoreCase) }
$portableWasRunning = [bool]$portableRunning
if ($portableRunning) {
  Write-Step 'Closing the running portable Flex Product Manager.'
  $portableRunning | Stop-Process -Force
  Start-Sleep -Milliseconds 900
}

function Start-PortableFlex {
  Start-Process -FilePath $destExe -WorkingDirectory $destRoot
  Write-Ok 'Launched the portable Flex Product Manager.'
}

if (Test-Path -LiteralPath $destExe) {
  $marker = $null
  if (Test-Path -LiteralPath $markerFile) {
    try { $marker = Get-Content -LiteralPath $markerFile -Raw | ConvertFrom-Json } catch { $marker = $null }
  }
  if ($marker -and -not $Refresh) {
    Write-Step "Portable copy already installed (version $($marker.sourceVersion)). Re-applying the bridge only."
    & python $patchScript $destResources
    if ($LASTEXITCODE -ne 0) { throw "Patching the portable Flex Product Manager failed." }
    Write-Ok 'Portable Flex Product Manager is ready.'
    if ($portableWasRunning -or $Launch) { Start-PortableFlex }
    exit 0
  }
  if (-not $Refresh) {
    Write-Warn2 'A portable copy exists but is not marked as a Cosmic Nix build. Rebuilding it.'
  }
}

Write-Step "Copying Flex Product Manager to $destRoot"
if (Test-Path -LiteralPath $destRoot) {
  # Remove only the app files; the extracted app/ directory is rebuilt below.
  if (Test-Path -LiteralPath $destResources) {
    Remove-Item -LiteralPath $destResources -Recurse -Force
  }
  Get-ChildItem -LiteralPath $destRoot -Force | Where-Object { $_.Name -ne 'cosmic-nix-portable.json' } |
    Remove-Item -Recurse -Force
} else {
  New-Item -ItemType Directory -Force -Path $destRoot | Out-Null
}

# robocopy returns 0-7 for success (1 = files copied). Anything >= 8 is a failure.
$roboArgs = @($sourceDir, $destRoot, '/E', '/R:1', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP')
& robocopy @roboArgs | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Copying Flex Product Manager failed (robocopy exit $LASTEXITCODE)." }
$global:LASTEXITCODE = 0

Write-Step 'Extracting app.asar and adding the Cosmic Nix bridge'
& python $patchScript $destResources
if ($LASTEXITCODE -ne 0) { throw 'Patching the portable Flex Product Manager failed.' }

# Record what this copy was built from so -Refresh knows when to rebuild.
$version = ''
$display = ''
try {
  $pkg = Get-Content -LiteralPath (Join-Path $destResources 'app\package.json') -Raw | ConvertFrom-Json
  $version = [string]$pkg.version
  $display = [string]$pkg.flexDisplayVersion
} catch { }
$marker = [ordered]@{
  source        = $sourceDir
  sourceVersion = $version
  display       = $display
  builtAt       = (Get-Date).ToString('o')
  bridge        = 'COSMIC_NIX_BRIDGE'
}
$marker | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $markerFile -Encoding UTF8

# The bridge directory is shared with the backend; create it now so the first
# queued install does not race the backend's first sync.
$bridgeEvents = Join-Path $env:LOCALAPPDATA 'CosmicNix\flex_bridge\events'
New-Item -ItemType Directory -Force -Path $bridgeEvents | Out-Null

function New-CnShortcut([string]$linkPath) {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($linkPath)
  $link.TargetPath = $destExe
  $link.WorkingDirectory = $destRoot
  $link.IconLocation = "$destExe,0"
  $link.Description = 'Flex Product Manager (Cosmic Nix bridge)'
  $link.Save()
  Write-Ok "Shortcut: $linkPath"
}

$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Cosmic Nix'
New-Item -ItemType Directory -Force -Path $startMenu | Out-Null
New-CnShortcut (Join-Path $startMenu 'Flex Product Manager (Cosmic Nix).lnk')
if ($Shortcut) {
  New-CnShortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Flex Product Manager (Cosmic Nix).lnk')
}

# Nudge the backend so the Flex library is current the moment the app opens.
try {
  Invoke-RestMethod -Uri 'http://127.0.0.1:5000/api/ae/flex/sync' -Method Post -TimeoutSec 25 | Out-Null
  Write-Ok 'Cosmic Nix accepted the Flex sync.'
} catch {
  Write-Warn2 'Cosmic Nix is not running right now; the portable app will sync when it starts.'
}

Write-Ok "Installed: $destExe"
Write-Ok 'The official Flex Product Manager in Program Files was not modified.'
if ($portableWasRunning -or $Launch) { Start-PortableFlex }
