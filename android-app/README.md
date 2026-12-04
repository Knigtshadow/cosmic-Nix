# Cosmic Nix — Android App

WebView shell for the Cosmic Nix UI, bundled with the Python backend sources as
assets. This folder is a standard Gradle project (AGP 8.7.3, compileSdk 35,
minSdk 24, targetSdk 34).

## Build

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File android-app\build.ps1
```

Requires the Android SDK (`ANDROID_HOME`, default `C:\Android`) and a JDK 17+.
The debug APK is self-signed and lands at:

```
android-app\app\build\outputs\apk\debug\app-debug.apk
```

## Install over wireless ADB

On the tablet: Developer options → Wireless debugging → ON, same Wi-Fi as this PC.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-android-apk.ps1
```

The script connects to `192.168.100.101:5555` by default (override with
`-Device`), waits for the tablet, installs with `adb install -r -d`, and launches
`com.cosmicnix.android.MainActivity`.

If the tablet shows a pairing prompt instead of a direct connection, pair once:

```powershell
adb pair 192.168.100.101:<pair-port> <six-digit-code>
```

## Runtime notes

- `MainActivity` starts the bundled backend (`assets/android-build/run.sh`, or
  Termux's `RUN_COMMAND` service) and loads `http://127.0.0.1:8080/`.
- `ServerService` keeps the process in the foreground; `ServerBootReceiver`
  restarts it after boot or an app update.
- The app expects the payload under `/data/local/tmp/CosmicNix4/android-build`
  (as referenced by `MainActivity.APP_DIR`); copy it there once with:

```powershell
adb push android-app\app\src\main\assets\android-build /data/local/tmp/CosmicNix4/
```
