@echo off
setlocal enabledelayedexpansion
title Glyphward
cd /d "%~dp0"

set "PYEXE="
where py >nul 2>nul && set "PYEXE=py -3"
if not defined PYEXE (
  where python >nul 2>nul && set "PYEXE=python"
)
if not defined PYEXE goto nopython

if not exist ".venv\Scripts\python.exe" (
  echo.
  echo   First run: creating a private Python environment. This takes about a minute.
  echo.
  %PYEXE% -m venv .venv
  if errorlevel 1 goto novenv
)

".venv\Scripts\python.exe" -c "import django" >nul 2>nul
if errorlevel 1 (
  echo   Installing the one dependency: Django...
  ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check --quiet -r "game\requirements.txt"
  if errorlevel 1 goto nopip
)

".venv\Scripts\python.exe" "launcher.py"
if errorlevel 1 pause
exit /b 0

:nopython
echo.
echo   Python is not installed on this computer.
echo   Install it once from https://www.python.org/downloads/windows/
echo   Tick "Add python.exe to PATH" in the installer, then double-click START-HERE.bat again.
echo.
pause
exit /b 1

:novenv
echo.
echo   Could not create the local environment .venv
echo   Move this folder somewhere you can write to (Desktop, Documents, Downloads), not Program Files.
echo.
pause
exit /b 1

:nopip
echo.
echo   Could not install Django. Check your internet connection and run this file again.
echo.
pause
exit /b 1
