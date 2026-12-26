@echo off
rem The try-out of talking to Cairvio, with made-up projects. Your own Claude reads what you say, draws and answers, and that uses a little of your plan. The projects are only for trying.
cd /d "%~dp0"
if not exist "%~dp0package.json" (
  echo This was started from inside the zip, so most of it is missing.
  echo Close this, right-click the zip, choose "Extract All", and start this file again from the new folder.
  pause
  exit /b 1
)
where node >nul 2>nul || (echo This needs Node.js. Get it at https://nodejs.org and start this again. & pause & exit /b 1)
if not exist node_modules\selfsigned (
  echo Getting the try-out ready. This takes a few minutes the first time.
  call npm install --no-fund --no-audit || (echo That did not work. The reason is above. & pause & exit /b 1)
)
rem The codes for a phone lead to this computer on your own network, and Windows asks before it lets a phone in.
set CAIRVIO_PHONE_ADDRESS=own
if not "%~1"=="practice" set CAIRVIO_REAL_AGENTS=1
call npm run demo || pause
