@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 goto missing
node -e "if (+process.versions.node.split('.')[0] < 22) process.exit(1)"
if errorlevel 1 goto missing
echo Plasma City - open http://127.0.0.1:8787 in your browser if it does not open automatically.
echo Keep this window open while playing.
node server.cjs
if errorlevel 1 pause
exit /b
:missing
echo Please install Node.js 22 or newer for Windows from https://nodejs.org/
echo Or put a standalone node.exe next to START.cmd.
pause
exit /b 1
