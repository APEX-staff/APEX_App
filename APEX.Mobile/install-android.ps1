dotnet workload install maui-android maui-ios
if ($LASTEXITCODE -ne 0) {
  Write-Host "Run this script in an elevated PowerShell if MSI install is blocked."
  exit $LASTEXITCODE
}
dotnet build "$PSScriptRoot\APEX.Mobile.csproj" -c Debug
