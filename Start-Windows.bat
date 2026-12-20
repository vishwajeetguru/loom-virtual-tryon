@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Please install Node.js 22 or newer first. & pause & exit /b)
set HOST=127.0.0.1
set PORT=3000
start "" /b cmd /c "timeout /t 2 >nul & start http://127.0.0.1:3000"
node server.mjs
pause
