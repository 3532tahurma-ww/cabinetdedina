@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cabinet d'Edina - sunucu

where python >nul 2>nul
if errorlevel 1 (
  echo Python bulunamadi. https://www.python.org adresinden kurun.
  pause
  exit /b 1
)

set PORT=8000
echo Cabinet d'Edina http://localhost:%PORT% adresinde calisiyor.
echo Durdurmak icin bu pencereyi kapatin ya da Ctrl+C'ye basin.
start "" http://localhost:%PORT%/
python -m http.server %PORT% --bind 127.0.0.1
pause
