@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Capri with her console open: if she does not start, what went wrong shows here
set "EXE=%~dp0node_modules\electron\dist\electron.exe"
if not exist "%EXE%" (
  echo Electron не установлен: сначала запустите Start Capri.cmd
  pause
  exit /b 1
)
node scripts\capri-runtime.cjs
if not errorlevel 1 set "EXE=%~dp0node_modules\electron\dist\Capri.exe"
"%EXE%" "%~dp0." --enable-logging
echo.
echo Capri закрылась, код выхода %errorlevel%. Скопируйте текст выше и пришлите его.
pause
