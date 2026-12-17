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
if not errorlevel 1 goto launch
set "RUNTIME=%ProgramFiles%\nodejs\node.exe"
"%RUNTIME%" -e "process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)" >nul 2>nul
if errorlevel 1 goto linux
:launch
"%RUNTIME%" server.cjs
if errorlevel 1 goto failed
exit /b 0
:linux
echo Looking for Node.js 22+ in Ubuntu-24.04...
where wsl.exe >nul 2>nul
if errorlevel 1 goto missing
set "ACCOUNT="
if /i "%~1"=="gergo" set "ACCOUNT=-u gergo"
set "FINDNODE=export NVM_DIR=${NVM_DIR:-$HOME/.nvm}; if [ -s $NVM_DIR/nvm.sh ]; then source $NVM_DIR/nvm.sh; nvm use --silent default 2>/dev/null || nvm use --silent node; fi; if ! command -v node; then echo Missing Node for $USER; exit 1; fi;"
wsl.exe -d Ubuntu-24.04 %ACCOUNT% --cd "%CD%" -- bash -ic "%FINDNODE% node -v; node -e 'process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)'"
if errorlevel 1 goto missing
echo Starting via WSL. Open http://127.0.0.1:8787 if the browser does not open.
start "" /b powershell.exe -NoProfile -NonInteractive -Command "for ($i=0; $i -lt 20; $i++) { Start-Sleep -Milliseconds 500; try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8787/' -TimeoutSec 1; if ($r.Content.Contains('Plasma City')) { Start-Process 'http://127.0.0.1:8787/'; break } } catch {} }"
wsl.exe -d Ubuntu-24.04 %ACCOUNT% --cd "%CD%" -- bash -ic "%FINDNODE% node server.cjs"
if errorlevel 1 goto failed
exit /b 0
:missing
echo Node.js 22+ required. Install for Windows from https://nodejs.org/
echo Or put a standalone node.exe next to START.cmd.
:failed
pause
exit /b 1
