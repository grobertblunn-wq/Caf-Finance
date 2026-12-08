@echo off
title Spill The Beans - Organise Cafe Finance
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Organise-CafeFinance.ps1" -AutoRebuildDashboard
echo.
pause
