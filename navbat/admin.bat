@echo off
cd /d "%~dp0backend"
if not exist .venv\Scripts\python.exe (echo Avval start.bat ni ishga tushiring. & pause & exit /b 1)
.venv\Scripts\python.exe create_admin.py
pause
