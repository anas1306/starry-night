@echo off
rem Double-click this file to run Starry Night on this computer.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Starry Night needs Node.js, and this computer does not have it yet.
  echo Install the LTS version from https://nodejs.org and then double-click this file again.
  pause
  exit /b 1
)
node tools\serve.js --open
echo.
echo Starry Night has stopped. If there is an error above, copy it to Claude.
pause
