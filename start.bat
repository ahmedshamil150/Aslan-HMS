@echo off
title Asalan Medical Center HMS
cd /d "%~dp0"

rem Use bundled portable Node.js if present, otherwise system Node.js.
set "NODE=%~dp0node\node.exe"
if exist "%NODE%" goto run
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  ERROR: Node.js was not found.
  echo  Keep the "node" folder next to this file, or install Node.js from https://nodejs.org
  echo.
  pause
  exit /b 1
)
set "NODE=node"

:run
echo ===================================================
echo   ASALAN MEDICAL CENTER - Hospital Management System
echo ===================================================
echo.
echo   On this PC:     http://localhost:3000
echo.
echo   Other office devices (same WiFi / LAN):
ipconfig | findstr /i "IPv4"
echo      open  http://THIS-PC-IP:3000
echo.
echo   Keep this window open. Close it to stop the system.
echo ===================================================
echo.
set HOST=0.0.0.0
start "" http://localhost:3000
"%NODE%" "%~dp0server.js"
pause
