@echo off
title Garskin Studio - One-Click Installer (Windows)
chcp 65001 >nul
echo ================================================================
echo   GARSKIN STUDIO - ONE-CLICK INSTALLER (Windows)
echo ================================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install_windows_oneclick.ps1"
echo.
pause
