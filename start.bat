@echo off
title CareHub - Hospital Management System
echo Starting CareHub on http://localhost:3000 ...
start "" http://localhost:3000
node "%~dp0server.js"
pause
