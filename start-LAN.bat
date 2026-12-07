@echo off
title Asalan HMS - Share on Office LAN
cd /d "%~dp0"
echo Starting Asalan Medical Center HMS shared on the local network...
echo.
echo Your PC address (give this to other devices):
ipconfig | findstr /i "IPv4"
echo.
echo Others should open:  http://YOUR-IP:3000
echo.
set HOST=0.0.0.0
start "" http://localhost:3000
set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" "%~dp0server.js"
pause
