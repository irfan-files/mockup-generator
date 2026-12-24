@echo off
title Garskin AI Worker (Port 8010)
chcp 65001 >nul
set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%garskin-local-ai"

if not exist ".venv\Scripts\uvicorn.exe" (
  echo [ERROR] Virtualenv belum terpasang. Jalankan install_windows_oneclick.bat terlebih dahulu.
  pause
  exit /b 1
)

echo ================================================================
echo   GARSKIN WINDOWS AI WORKER (PORT 8010)
echo ================================================================
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
  for /f "tokens=1" %%b in ("%%a") do echo   -^> Alamat LAN: http://%%b:8010
)
echo   -^> Lokal     : http://localhost:8010/health
echo   Tekan Ctrl+C untuk berhenti.
echo ================================================================
echo.

".venv\Scripts\uvicorn.exe" worker.main:app --host 0.0.0.0 --port 8010
pause
