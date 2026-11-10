@echo off
title Atelier UI Studio — Cosmic Nix Interface Designer
cd /d "%~dp0"

echo ========================================================
echo   Launching Atelier UI Studio (Independent Figma Node)
echo ========================================================

if exist "dist-electron\Atelier-Studio-win-x64\Atelier UI Studio.exe" (
    echo Starting Standalone Desktop Application...
    start "" "dist-electron\Atelier-Studio-win-x64\Atelier UI Studio.exe"
) else (
    echo Starting Atelier in Electron Dev Mode...
    call npm --prefix atelier run desktop
)

echo Atelier UI Studio launched.
exit /b 0
