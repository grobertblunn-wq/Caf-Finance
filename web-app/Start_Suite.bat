@echo off
title Spill The Beans
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%PATH%"
echo Syncing latest workspace finance and H&S data...
python scripts\sync_workspace_data.py
echo.
echo Opening browser to http://localhost:5173 ...
start "" "http://localhost:5173"
echo Starting Spill The Beans (PC + Phone/Tablet over Wi-Fi)...
echo Keep this window open while using the app.
echo.
call "C:\Program Files\nodejs\npm.cmd" run dev -- --host
pause
