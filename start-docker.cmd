@echo off
setlocal
cd /d "%~dp0" || exit /b 1
docker info >nul 2>&1
if errorlevel 1 (
  echo Please install and start Docker Desktop, then try again.
  goto :failed
)
docker compose version >nul 2>&1
if errorlevel 1 (
  echo Please update Docker Desktop to get Docker Compose.
  goto :failed
)
echo Starting AhaBird Studio. The first build may take a few minutes.
docker compose up -d --build --wait --wait-timeout 120
if errorlevel 1 goto :failed
set "STUDIO_PORT="
for /f "delims=" %%P in ('docker compose exec -T studio printenv AHABIRD_STUDIO_PORT') do set "STUDIO_PORT=%%P"
if not defined STUDIO_PORT goto :failed
echo AhaBird Studio is ready at http://127.0.0.1:%STUDIO_PORT%
if /i not "%~1"=="--no-open" start "" "http://127.0.0.1:%STUDIO_PORT%"
exit /b 0
:failed
echo See docs\docker.md for setup and troubleshooting.
pause
exit /b 1
