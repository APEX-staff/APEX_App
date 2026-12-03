$ErrorActionPreference = "Stop"
$src = "C:\Program Files (x86)\Android\android-sdk"
$sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
$jdk = "C:\Program Files\Android\openjdk\jdk-21.0.8"
$env:JAVA_HOME = $jdk
$env:ANDROID_SDK_ROOT = $sdk
$env:ANDROID_HOME = $sdk

New-Item -ItemType Directory -Force -Path $sdk | Out-Null
Write-Host "Copy SDK to $sdk"
robocopy $src $sdk /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null

$sdkmanager = Join-Path $sdk "cmdline-tools\latest\bin\sdkmanager.bat"
if (-not (Test-Path $sdkmanager)) {
  throw "sdkmanager not found at $sdkmanager"
}

Write-Host "Accept licenses and install emulator"
$yes = "y`ny`ny`ny`ny`ny`ny`ny`ny`ny"
$yes | & $sdkmanager --sdk_root=$sdk --licenses | Out-Host
& $sdkmanager --sdk_root=$sdk "platform-tools" "emulator" "platforms;android-35" "build-tools;35.0.0" "system-images;android-35;google_apis;x86_64"
if ($LASTEXITCODE -ne 0) { throw "sdkmanager install failed: $LASTEXITCODE" }

$avdmanager = Join-Path $sdk "cmdline-tools\latest\bin\avdmanager.bat"
Write-Host "Create AVD apex_api35"
echo no | & $avdmanager create avd -n apex_api35 -k "system-images;android-35;google_apis;x86_64" -d pixel_5 --force

[Environment]::SetEnvironmentVariable("ANDROID_HOME", $sdk, "User")
[Environment]::SetEnvironmentVariable("ANDROID_SDK_ROOT", $sdk, "User")
[Environment]::SetEnvironmentVariable("JAVA_HOME", $jdk, "User")
Write-Host "Done. SDK is user-local; no admin needed."
