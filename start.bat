@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
where py >nul 2>&1
if %errorlevel%==0 (
  py -3 "%SCRIPT_DIR%start.py" %*
  exit /b %errorlevel%
)
where python >nul 2>&1
if %errorlevel%==0 (
  python "%SCRIPT_DIR%start.py" %*
  exit /b %errorlevel%
)
echo Error: Python 3 is required to run IntelliRoute EMS.
exit /b 1
