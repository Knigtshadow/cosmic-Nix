# Nix Extensions (Flex GUI Pro first)

This folder installs the Flex CEP bundles into the Nix app at `E:\Nix` and adds
two entry points:

1. **Nix Window menu** — `Window > Extensions > Flex GUI Pro` (and the other Flex
   bundles). These are ScriptUI panels in
   `E:\Nix\NixData\Scripts\ScriptUI Panels\Extensions`.
2. **Windows notification area** — right-click the Nix tray icon and choose
   `Extensions > Flex GUI Pro > Open in After Effects`.

Flex GUI Pro is the primary product and is listed first.

## What gets installed

| Bundle | Name | Version | Adobe host |
|---|---|---|---|
| `com.flexguipro.ext` | Flex GUI Pro | 9.6.2 | After Effects |
| `com.flexultimate.ext` | Flex ULTIMATE | 3.1.0 | Premiere Pro |
| `in.captureflex.flexwheel` | Flex Wheel | 1.0.0 | After Effects, Premiere Pro |

Each bundle is a **junction** from
`E:\Nix\NixData\extensions\<bundle>` to the real CEP folder under
`%APPDATA%\Adobe\CEP\extensions\<bundle>`, so Flex updates are visible in Nix
without copying 150+ MB.

The registry is `E:\Nix\NixData\extensions\extensions.json`.

## Why a junction instead of running CEP in Nix

Nix's engine executes WASM effect plug-ins and ScriptUI panels. It cannot host a
CEP/Chromium panel in-process. The Nix-side panel is therefore a launcher: it
shows the registration and opens the real Flex GUI Pro panel in After Effects,
where CEP runs. Flex GUI Pro has `AutoVisible=true`, so it opens automatically
when After Effects starts.

## Install / refresh

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-nix-extensions.ps1
```

Then rebuild the launcher (adds the tray icon and Extensions menu):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-nix-launcher.ps1
```

Close Nix first (`tray icon > Exit Nix`) before rebuilding.

## Using it

- Start `E:\Nix\Nix.exe`.
- If the tray icon is hidden, click the `^` overflow arrow in the notification
  area and pin Nix.
- Right-click the tray icon:
  - `Extensions > Flex GUI Pro > Open in After Effects`
  - `Extensions > Flex ULTIMATE > Open in Premiere Pro`
  - `Extensions > Flex Wheel > Open in After Effects`
  - `Flex Product Manager`
  - `Open Nix Extensions Folder`
  - `Exit Nix`
- In Nix, use `Window > Extensions > Flex GUI Pro`.

The ScriptUI panel's launch buttons use `File.execute`, so Nix asks for
confirmation. If a button reports that it cannot execute, turn on
`Settings > Scripting & Expressions > Allow Scripts to Write Files and Access
Network`.

## Files

- `scripts/install-nix-extensions.ps1` — junctions, registry, panels
- `scripts/build-nix-launcher.ps1` — compiles `NixLauncher.cs` + `NixTray.cs`
- `scripts/nix-extensions/*.jsx` — Nix-side ScriptUI panels
- `E:\Nix\src\NixTray.cs` — tray icon and Extensions menu
- `E:\Nix\NixData\extensions\extensions.json` — installed registry
- `E:\Nix\NixData\logs\tray.log` — tray diagnostics
