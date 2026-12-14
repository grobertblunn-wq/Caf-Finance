@echo off
title Caf-Finance Windows Setup
echo Launching Caf-Finance Windows Setup...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-windows.ps1"
echo.
pause
