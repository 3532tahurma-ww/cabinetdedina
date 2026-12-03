@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cabinet d'Edina - icerik guncelleme

where python >nul 2>nul
if errorlevel 1 (
  echo Python bulunamadi. https://www.python.org adresinden kurun.
  pause
  exit /b 1
)

echo sources\ klasoru taraniyor, content\ yeniden uretiliyor...
python tools\build_content.py
if errorlevel 1 (
  echo.
  echo HATA: Icerik uretilemedi. Yukaridaki mesaji kontrol edin.
  pause
  exit /b 1
)

echo.
echo Tamamlandi. Uygulamayi acikken sayfayi iki kez yenileyin.
pause
