@echo off
title Cosmic Nix v5.0 - Full Development Environment
cd /d "%~dp0"

echo ===================================================
echo   COSMIC NIX v5.0 - DEV SERVERS (FLASK + VITE)
echo ===================================================

echo [1/2] Starting Flask Backend Server on http://127.0.0.1:5000...
start "Cosmic Nix Flask Backend" cmd /k "python backend\server.py"

echo [2/2] Starting Vite Frontend Server on http://localhost:5173/vite/...
start "Cosmic Nix Vite Dev Server" cmd /k "npm --prefix frontend run dev"

echo Done. Both servers launched.
