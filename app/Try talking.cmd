@echo off
rem The try-out of talking to Cairvio, with made-up projects. The agents are made up too, unless this is started with "real".
cd /d "%~dp0"
where node >nul 2>nul || (echo This needs Node.js. Get it at https://nodejs.org and start this again. & pause & exit /b 1)
if not exist node_modules\sherpa-onnx-node (
  echo Getting the try-out ready. This takes a few minutes the first time.
  call npm install --no-fund --no-audit || (echo That did not work. The reason is above. & pause & exit /b 1)
)
if "%~1"=="real" set CAIRVIO_REAL_AGENTS=1
call npm run demo || pause
