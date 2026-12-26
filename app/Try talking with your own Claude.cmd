@echo off
rem The same try-out, but the agents on the map and the drawings are really made by your Claude. That uses a little of your plan.
if not exist "%~dp0package.json" (
  echo This was started from inside the zip, so most of it is missing.
  echo Close this, right-click the zip, choose "Extract All", and start this file again from the new folder.
  pause
  exit /b 1
)
call "%~dp0Try talking.cmd" real
