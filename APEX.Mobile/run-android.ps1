$ErrorActionPreference = "Stop"
$sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
$jdk = "C:\Program Files\Android\openjdk\jdk-21.0.8"
$emu = Join-Path $sdk "emulator\emulator.exe"
$adb = Join-Path $sdk "platform-tools\adb.exe"
$proj = Join-Path $PSScriptRoot "APEX.Mobile.csproj"

$env:JAVA_HOME = $jdk
$env:ANDROID_SDK_ROOT = $sdk
$env:ANDROID_HOME = $sdk
$env:MSBUILDDISABLENODEREUSE = "1"
$env:PATH = "$sdk\platform-tools;$sdk\emulator;$jdk\bin;" + $env:PATH

if (-not (Test-Path $emu)) {
  throw "Emulator missing. Run setup-user-android.ps1 first."
}

$devices = & $adb devices
$online = $devices | Where-Object { $_ -match "device$" }
if (-not $online) {
  Write-Host "Starting emulator apex_api35 (no admin)..."
  Start-Process -FilePath $emu -ArgumentList "-avd","apex_api35","-netdelay","none","-netspeed","full"
  Write-Host "Waiting for device..."
  & $adb wait-for-device
  for ($i = 0; $i -lt 90; $i++) {
    $boot = & $adb shell getprop sys.boot_completed 2>$null
    if ("$boot".Trim() -eq "1") { break }
    Start-Sleep -Seconds 2
  }
}

Write-Host "Building APK..."
dotnet build $proj -c Debug -f net10.0-android -p:AndroidSdkDirectory="$sdk" -p:JavaSdkDirectory="$jdk" -p:EmbedAssembliesIntoApk=true
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$apk = Get-ChildItem -Path (Join-Path $PSScriptRoot "bin\Debug") -Recurse -Filter "*-Signed.apk" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if (-not $apk) {
  $apk = Get-ChildItem -Path (Join-Path $PSScriptRoot "bin\Debug") -Recurse -Filter "*.apk" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
}
if (-not $apk) {
  throw "APK not found after build."
}

Write-Host "Installing $($apk.FullName)..."
& $adb install -r $apk.FullName
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host "Launching..."
& $adb shell monkey -p com.rincovitch.apex -c android.intent.category.LAUNCHER 1
