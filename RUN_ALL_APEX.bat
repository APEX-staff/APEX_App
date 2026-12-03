@echo off
chcp 65001 >nul
title APEX - Khoi Dong 3 Giao Dien (Desktop, Web, Mobile)
color 0A

echo =====================================================================
echo           APEX PLATFORM - KHOI DONG ALL 3 GIAO DIEN
echo =====================================================================
echo.
echo [1/3] Khoi dong Server Web (Port 5173) & Mobile (Port 5174)...

set "ROOT=d:\KHANHNGUYEN\Tools\nmkhanh\Rincovitch_Revit"
set "ELECTRON_DIR=%ROOT%\APEX.Electron"
set "MOBILE_DIR=%ROOT%\APEX.MobileApp"

:: 1. Start Vite Web server (port 5173)
start "APEX_Vite_Web_5173" /min cmd /c "cd /d %ELECTRON_DIR% && npx vite --mode web --port 5173 --host 0.0.0.0"

:: 2. Start Vite Mobile server (port 5174)
start "APEX_Vite_Mobile_5174" /min cmd /c "cd /d %MOBILE_DIR% && npx vite --port 5174 --host 0.0.0.0"

echo     - Cho server khoi dong trong 2 giay...
timeout /t 2 /nobreak >nul

echo.
echo [2/3] Khoi dong Giao Dien Desktop (Electron)...
start "APEX_Desktop_Electron" cmd /c "cd /d %ELECTRON_DIR% && npx electron ."

echo.
echo [3/3] Khoi dong Giao Dien Web & Mobile...

:: Open Web Browser at port 5173
start http://localhost:5173/

:: Open Mobile View in Phone Frame (412x915) at port 5174
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://localhost:5174/ --window-size=412,915
) else if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app=http://localhost:5174/ --window-size=412,915
) else (
    start http://localhost:5174/
)

:: Also launch Android Emulator if available
if exist "%LOCALAPPDATA%\Android\Sdk\emulator\emulator.exe" (
    echo     - Phat hien Android Emulator (apex_api35), dang bat may ao Android...
    start "" "%LOCALAPPDATA%\Android\Sdk\emulator\emulator.exe" -avd apex_api35
)

echo.
echo =====================================================================
echo  DA KHOI DONG THANH CONG CA 3 GIAO DIEN:
echo    1. Desktop: Cua so Electron native
echo    2. Web:     Trinh duyet Web (http://localhost:5173/)
echo    3. Mobile:  Khung dien thoai (http://localhost:5174/) & May ao Android
echo =====================================================================
echo.
timeout /t 5 >nul
exit
