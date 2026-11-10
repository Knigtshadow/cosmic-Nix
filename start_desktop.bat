@echo off
title Cosmic Nix v5.0 - Desktop Launcher
cd /d "%~dp0"

echo ===================================================
echo   COSMIC NIX v5.0 - NATIVE ELECTRON DESKTOP APP
echo ===================================================

echo [1/2] Checking Flask Backend Server (:5000)...
netstat -ano | findstr :5000 >nul 2>&1
if %errorlevel% neq 0 (
    echo Starting Flask Backend Server in background...
    start /b python backend\server.py
    timeout /t 2 /nobreak >nul
) else (
    echo Flask Backend Server is already active on :5000.
)

echo [2/2] Launching Cosmic Nix Electron Desktop Shell...
npm --prefix frontend run desktop:electron

pause
