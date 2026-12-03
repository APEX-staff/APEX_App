@echo off
cd /d "%~dp0"
echo Starting APEX mobile (no Visual Studio)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-android.ps1"
echo.
pause
