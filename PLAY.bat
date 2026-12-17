@echo off
setlocal
cd /d "%~dp0"
set "check="
if /I "%~1"=="-VerifyOnly" set "check=-VerifyOnly"
if exist "Nightfall.ps1" goto play
if exist "PlasmaCity\Nightfall.ps1" goto cloned
git clone --branch plasma-native --single-branch https://github.com/szilagyi93/draum-test.git PlasmaCity
if errorlevel 1 goto failed
:cloned
cd /d "PlasmaCity"
:play
(
  powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File ".\Nightfall.ps1" %check%
  if errorlevel 1 (
    if not defined check pause
    exit /b 1
  )
  exit /b 0
)
:failed
echo Clone failed. Check Git and gh auth status.
if not defined check pause
exit /b 1
