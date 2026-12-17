@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>nul || (echo Install Node.js 22 or newer with npm. & pause & exit /b 1)
if not exist "node_modules\@huggingface\transformers\package.json" (
 echo Installing local speech recognition for the game...
 call npm.cmd install --prefix . --no-save --package-lock=false --no-audit --no-fund @huggingface/transformers@3.8.1
 if errorlevel 1 (echo Install failed. Check npm and internet access. & pause & exit /b 1)
)
node server.cjs --mic
popd
pause
