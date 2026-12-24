@echo off
title Garskin Studio Web App (Port 3000)
chcp 65001 >nul
set "ROOT_DIR=%~dp0"
cd /d "%ROOT_DIR%"

if not exist "node_modules" (
  echo [INFO] node_modules belum ada, menjalankan npm install...
  call npm install
)

if not exist "dist" (
  echo [INFO] Folder dist belum ada, menjalankan npm run build...
  call npm run build
)

echo ================================================================
echo   GARSKIN STUDIO AKTIF
echo   -^> Browser: http://localhost:3000
echo   Tekan Ctrl+C untuk berhenti.
echo ================================================================
echo.

start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
set "NODE_ENV=production"
call npm start
pause
