# Cosmic Nix - install the Android app on a tablet over wireless ADB.
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-android-apk.ps1
#   ... -Device 192.168.100.101:5555 -Port 5555 -WaitSeconds 120
#
# Prereqs on the tablet: Developer options -> Wireless debugging ON, same Wi-Fi
# as this PC, and (first time) `adb pair <ip>:<pair-port> <code>`.

param(
    [string]$Device = '192.168.100.101:5555',
    [int]$WaitSeconds = 90,
    [string]$Apk = (Join-Path (Split-Path -Parent $PSScriptRoot) 'android-app\app\build\outputs\apk\debug\app-debug.apk')
)

$ErrorActionPreference = 'Stop'
$adb = if (Test-Path 'C:\Android\platform-tools\adb.exe') {
    'C:\Android\platform-tools\adb.exe'
} else {
    'C:\Users\amr22\AppData\Local\Temp\platform-tools\platform-tools\adb.exe'
}

if (-not (Test-Path -LiteralPath $Apk)) {
    throw "APK not found: $Apk`nBuild it first: cd android-app; .\build.ps1"
}

& $adb start-server | Out-Null

Write-Host "[apk] waiting for $Device (up to ${WaitSeconds}s)..."
$deadline = (Get-Date).AddSeconds($WaitSeconds)
$connected = $false
while ((Get-Date) -lt $deadline) {
    & $adb connect $Device 2>$null | Out-Null
    Start-Sleep -Seconds 2
    if ((& $adb devices) -match [regex]::Escape($Device) + '\s+device') {
        $connected = $true
        break
    }
}
if (-not $connected) {
    Write-Host '[apk] device not reachable. Wireless debugging may be off or the tablet is asleep.'
    Write-Host '[apk] check: adb mdns services'
    exit 2
}

Write-Host "[apk] installing $Apk"
& $adb -s $Device install -r -d "$Apk"
if ($LASTEXITCODE -ne 0) { throw 'adb install failed' }

Write-Host '[apk] launching Cosmic Nix'
& $adb -s $Device shell am start -n com.cosmicnix.android/.MainActivity
Write-Host '[apk] done'
