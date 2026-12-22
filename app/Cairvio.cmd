@echo off
rem Starts the Cairvio window. The first start, and the first one after an update, fetches what it needs.
cd /d "%~dp0"
where node >nul 2>nul || (echo Cairvio needs Node.js. Get it at https://nodejs.org and start this again. & pause & exit /b 1)
if not exist node_modules\electron goto install
fc /b package-lock.json node_modules\.cairvio-lock >nul 2>nul && goto start
:install
echo Getting Cairvio ready. This takes a few minutes the first time.
call npm install --no-fund --no-audit || (echo That did not work. The reason is above. & pause & exit /b 1)
copy /y package-lock.json node_modules\.cairvio-lock >nul
:start
call npm start || pause
