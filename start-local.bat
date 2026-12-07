@echo off
title Asalan HMS - This PC Only
cd /d "%~dp0"
echo Starting Asalan Medical Center HMS (ONLY usable on this computer)...
start "" http://localhost:3000
set "HOST=127.0.0.1"
set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" "%~dp0server.js"
pause
