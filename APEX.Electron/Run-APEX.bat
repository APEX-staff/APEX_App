@echo off
title APEX Desktop Launcher
cd /d "%~dp0"
start "" ".\node_modules\electron\dist\electron.exe" .
exit
