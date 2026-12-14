@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js topilmadi. https://nodejs.org dan o'rnating. & pause & exit /b 1)
where python >nul 2>nul || (echo Python topilmadi. https://python.org dan o'rnating, "Add to PATH" ni belgilang. & pause & exit /b 1)

if not exist backend\.venv\Scripts\python.exe python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -q -r backend\requirements.txt || (echo Python paketlari o'rnatilmadi. & pause & exit /b 1)
if not exist node_modules\.bin\vite.cmd call npm install || (echo npm install bajarilmadi. & pause & exit /b 1)

start "Navbat server" /d "%~dp0backend" cmd /k .venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
start "Navbat sayt" cmd /k npm run dev -- --open
