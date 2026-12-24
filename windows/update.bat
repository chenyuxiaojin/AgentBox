@echo off
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0startup.ps1" update %*
set "rc=%errorlevel%"
if not "%rc%"=="0" pause
exit /b %rc%
