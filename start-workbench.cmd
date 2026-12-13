@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" goto setup
if not exist "web\dist\index.html" goto setup
echo FilmHarness http://127.0.0.1:8765
".venv\Scripts\python.exe" -m filmharness.web
if errorlevel 1 pause
exit /b
:setup
echo See README.md for initial setup.
pause
