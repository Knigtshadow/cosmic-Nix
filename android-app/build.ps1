# Build the Cosmic Nix Android APK (debug, self-signed).
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File android-app\build.ps1
#
# Output: android-app\app\build\outputs\apk\debug\app-debug.apk

$ErrorActionPreference = 'Stop'

# Locate a JDK that Gradle 8.13 can run on (17 or 21; JDK 25 is too new).
$jdkCandidates = @(
    'C:\Program Files\Microsoft\jdk-21.0.12.101-hotspot',
    'C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot',
    'C:\Program Files\Android\Android Studio\jbr'
)
$jdk = $jdkCandidates | Where-Object { Test-Path (Join-Path $_ 'bin\java.exe') } | Select-Object -First 1
if ($jdk) {
    $env:JAVA_HOME = $jdk
} elseif (-not $env:JAVA_HOME -or -not (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
    throw 'No JDK found. Install JDK 17 or 21 and set JAVA_HOME.'
}
if (-not $env:ANDROID_HOME -and (Test-Path 'C:\Android')) { $env:ANDROID_HOME = 'C:\Android' }
if ($env:ANDROID_HOME) { $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME }

$gradleCandidates = @(
    'C:\Users\amr22\AppData\Local\Temp\gradle813\gradle-8.13\bin\gradle.bat'
) + @(
    Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists\gradle-*-bin\*\gradle-*\bin\gradle.bat" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending |
        Select-Object -ExpandProperty FullName
)
$gradle = $gradleCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $gradle) {
    throw 'No Gradle found. Install Gradle 8.13+ or download it from https://services.gradle.org/distributions/'
}

& $gradle -p $PSScriptRoot assembleDebug --console=plain
exit $LASTEXITCODE
