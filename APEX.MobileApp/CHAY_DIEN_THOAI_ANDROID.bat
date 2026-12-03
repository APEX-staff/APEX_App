@echo off
title Khoi dong Dien Thoai Android - APEX Mobile
echo ========================================================
echo DANG KHOI DONG DIEN THOAI ANDROID TREN MAN HINH CUA BAN...
echo ========================================================
start "" "C:\Users\khanh.nguyen\AppData\Local\Android\Sdk\emulator\emulator.exe" -avd apex_api35

echo Dang cho dien thoai khoi dong xong de tu mo APEX...
"C:\Users\khanh.nguyen\AppData\Local\Android\Sdk\platform-tools\adb.exe" wait-for-device
timeout /t 5 >nul
"C:\Users\khanh.nguyen\AppData\Local\Android\Sdk\platform-tools\adb.exe" shell am start -n com.rincovitch.apex/.MainActivity
echo DA MO APEX NATIVE THANH CONG!
timeout /t 3 >nul
exit
