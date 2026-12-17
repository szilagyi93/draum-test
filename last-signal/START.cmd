@echo off
setlocal
cd /d "%~dp0"
echo Plasma City - http://127.0.0.1:8787
echo Keep this window open while playing.
if exist "%~dp0node.exe" (
  set "RUNTIME=%~dp0node.exe"
) else (
  set "RUNTIME=node.exe"
)
"%RUNTIME%" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" >nul 2>nul
if errorlevel 1 goto linux
"%RUNTIME%" server.cjs
if errorlevel 1 goto failed
exit /b 0
:linux
echo Looking for Node.js 22+ in Ubuntu-24.04...
where wsl.exe >nul 2>nul
if errorlevel 1 goto missing
wsl.exe -d Ubuntu-24.04 --cd "%CD%" -- bash -ic "node -v; node -e 'process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)'"
if errorlevel 1 goto missing
echo Starting via WSL. Open http://127.0.0.1:8787 if the browser does not open.
start "" /b powershell.exe -NoProfile -NonInteractive -Command "for ($i=0; $i -lt 20; $i++) { Start-Sleep -Milliseconds 500; try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8787/' -TimeoutSec 1; if ($r.Content.Contains('Plasma City')) { Start-Process 'http://127.0.0.1:8787/'; break } } catch {} }"
wsl.exe -d Ubuntu-24.04 --cd "%CD%" -- bash -ic "node server.cjs"
if errorlevel 1 goto failed
exit /b 0
:missing
echo Node.js 22+ required. Install for Windows from https://nodejs.org/
echo Or put a standalone node.exe next to START.cmd.
:failed
pause
exit /b 1
