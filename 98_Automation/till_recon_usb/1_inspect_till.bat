@echo off
title Spill The Beans - Till Recon (Read-Only)
echo ============================================================
echo   Till Recon Script (100%% Read-Only - Safe for Live Till)
echo ============================================================
echo.
echo Saving report to "%~dp0till_report" ...
echo Please wait ~15 seconds...
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0inspect_till.ps1" -OutDir "%~dp0till_report"

echo.
echo ============================================================
echo   Done! You can safely eject the USB stick now.
echo   Report saved to: "%~dp0till_report"
echo ============================================================
pause
