@echo off
rem The same try-out without Claude: it uses nothing of your plan, only knows short orders, and the agents are made up.
if not exist "%~dp0package.json" (
  echo This was started from inside the zip, so most of it is missing.
  echo Close this, right-click the zip, choose "Extract All", and start this file again from the new folder.
  pause
  exit /b 1
)
call "%~dp0Try talking.cmd" practice
