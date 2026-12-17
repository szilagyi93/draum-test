@echo off
setlocal
cd /d "%~dp0"
if exist "Overkill\Overkill.uproject" goto run
if not exist "PlasmaOverkill\Overkill\Overkill.uproject" (
    git clone --single-branch --branch overkill-ue5 https://github.com/szilagyi93/draum-test.git PlasmaOverkill
    if errorlevel 1 (
        pause
        exit /b 1
    )
)
cd /d PlasmaOverkill
:run
(
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\Overkill\Launch.ps1" %*
    if errorlevel 1 (
        pause
        exit /b 1
    )
    exit /b 0
)
