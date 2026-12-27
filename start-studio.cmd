@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 first.
  pause
  exit /b 1
)
set "STUDIO_SETUP="
if not exist "server\node_modules\jsonrepair\package.json" set "STUDIO_SETUP=1"
if not exist "web\dist\index.html" set "STUDIO_SETUP=1"
if not exist "server\node_modules\aws4fetch\package.json" set "STUDIO_SETUP=1"
if not exist "server\node_modules\quickjs-emscripten-core\package.json" set "STUDIO_SETUP=1"
if not exist "server\node_modules\@jitl\quickjs-wasmfile-release-sync\dist\emscripten-module.wasm" set "STUDIO_SETUP=1"
if exist "package.json" if not exist "server\node_modules\@modelcontextprotocol\sdk\package.json" set "STUDIO_SETUP=1"
if defined STUDIO_SETUP (
  call npm run setup || exit /b 1
  call npm run build || exit /b 1
)
node server\scripts\start.mjs --open %*
if errorlevel 1 pause
