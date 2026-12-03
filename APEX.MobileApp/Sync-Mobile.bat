@echo off
title APEX Mobile App - Build & Capacitor Sync
cd /d "%~dp0"
echo ====================================================
echo Building Web Assets and Syncing Native Android/iOS...
echo ====================================================
call npm run build
call npx cap sync
echo ====================================================
echo Sync Completed successfully!
echo To open in Android Studio: npx cap open android
echo To open in Xcode:          npx cap open ios
echo ====================================================
pause
