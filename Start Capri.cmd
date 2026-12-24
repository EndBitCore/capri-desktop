@echo off
if /i not "%~1"=="--background" (
  wscript.exe "%~dp0Start Capri.vbs"
  exit /b
)
chcp 65001 >nul
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"
set "HERE=%~dp0"
set "EXE=%HERE%node_modules\electron\dist\electron.exe"

rem v47: on a clean PC everything she needs is set up here, in one go, with no second run:
rem   Node.js (winget, else a portable one, no admin), every npm part (checked one by one, so a part added in a
rem   newer version is fetched too), the Visual C++ runtime (her brain and ears need it); her brain, ears and the
rem   rest of her downloads then come down by themselves once she starts (Settings > Brain on this PC).

call :need_deps
if "!NEED!"=="0" goto :runtime

echo ============================================================
echo  Capri: первая настройка на этом ПК (один раз)
echo ============================================================
call :find_node
if errorlevel 1 (
  echo.
  echo Не получилось поставить Node.js. Проверьте интернет/VPN/антивирус и запустите файл снова,
  echo или установите Node.js LTS вручную: https://nodejs.org
  exit /b 1
)
echo Node.js: готов.
echo Ставлю её части: Electron, ffmpeg, уши, чтение PDF...
call :setup
call :need_deps
if not "!NEED!"=="0" (
  echo Не всё скачалось, пробую ещё раз...
  if exist "node_modules\electron\install.js" if not exist "%EXE%" call node node_modules\electron\install.js
  call :setup
  call :need_deps
)
if not "!NEED!"=="0" (
  echo.
  echo Не получилось скачать: !MISSING!
  echo Проверьте интернет/VPN/антивирус и запустите файл снова: скачанное не пропадёт.
  exit /b 1
)

:runtime
rem her brain (llama.cpp) and ears (sherpa-onnx) need the Visual C++ runtime: a clean Windows may not have it
if not exist "%SystemRoot%\System32\vcruntime140_1.dll" call :vcredist
if not exist "%SystemRoot%\System32\msvcp140.dll" call :vcredist
if exist "%LOCALAPPDATA%\Capri\node\node.exe" set "PATH=%LOCALAPPDATA%\Capri\node;%PATH%"
where node >nul 2>nul
if not errorlevel 1 (
  node "%HERE%scripts\capri-runtime.cjs"
  if not errorlevel 1 set "EXE=%HERE%node_modules\electron\dist\Capri.exe"
)
if /i "%~2"=="--prepare-only" exit /b 0
rem Electron starts on its own and this window closes: no black console behind Capri
echo [%DATE% %TIME%] Starting Capri from "%HERE%."
start "" "%EXE%" "%HERE%." >nul 2>&1
if errorlevel 1 (
  echo Failed to launch "%EXE%" with error !errorlevel!
  exit /b 1
)
exit /b 0

:need_deps
set "NEED=0"
set "MISSING="
if not exist "%EXE%" (set "NEED=1" & set "MISSING=!MISSING! electron")
for %%d in (ffmpeg-static sherpa-onnx-node jsqr pdf-parse tar unbzip2-stream @fontsource\chakra-petch @fontsource\jetbrains-mono) do (
  if not exist "%HERE%node_modules\%%d\package.json" (set "NEED=1" & set "MISSING=!MISSING! %%d")
)
exit /b 0

:find_node
where node >nul 2>nul && where npm >nul 2>nul && exit /b 0
if exist "%ProgramFiles%\nodejs\node.exe" (set "PATH=%ProgramFiles%\nodejs;%PATH%" & exit /b 0)
if exist "%LOCALAPPDATA%\Capri\node\node.exe" (set "PATH=%LOCALAPPDATA%\Capri\node;%PATH%" & exit /b 0)
where winget >nul 2>nul
if not errorlevel 1 (
  echo Node.js не найден, ставлю через winget...
  winget install -e --id OpenJS.NodeJS.LTS --silent --accept-source-agreements --accept-package-agreements
  rem the new PATH reaches only new windows: Node is picked up here straight away instead of "run me again"
  if exist "%ProgramFiles%\nodejs\node.exe" (set "PATH=%ProgramFiles%\nodejs;%PATH%" & exit /b 0)
)
echo Скачиваю Node.js (портативный, без прав администратора)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%HERE%tools\setup-node.ps1"
if exist "%LOCALAPPDATA%\Capri\node\node.exe" (set "PATH=%LOCALAPPDATA%\Capri\node;%PATH%" & exit /b 0)
exit /b 1

:vcredist
powershell -NoProfile -ExecutionPolicy Bypass -File "%HERE%tools\setup-vcredist.ps1"
exit /b 0

:setup
rem (v71) the packages come first, WITHOUT their install scripts; then tools\get-parts.js fetches Electron and ffmpeg
rem at once from several sources, with progress and a 20 s stall limit, so it can't hang on a dead mirror.
rem A partial extraction can leave npm's hidden lock claiming packages are present. Remove only broken
rem dependency folders (those without package.json) so npm actually fetches them on the next install.
call :repair_deps
call npm install --ignore-scripts --no-audit --no-fund --fetch-timeout=30000 --fetch-retries=1 --registry=https://registry.npmmirror.com
if not exist "%HERE%node_modules\sherpa-onnx-node\package.json" (
  echo Через зеркало не вышло, пробую обычные источники...
  call npm install --ignore-scripts --no-audit --no-fund --fetch-timeout=30000 --fetch-retries=1 --registry=https://registry.npmjs.org
)
if exist "%HERE%tools\get-parts.js" call node "%HERE%tools\get-parts.js" "%HERE%"
if not exist "%EXE%" if exist "%HERE%node_modules\electron\install.js" (
  echo Пробую штатную установку Electron...
  call node "%HERE%node_modules\electron\install.js"
)
exit /b 0

:repair_deps
for %%d in (electron ffmpeg-static sherpa-onnx-node jsqr pdf-parse tar unbzip2-stream @fontsource\chakra-petch @fontsource\jetbrains-mono) do (
  if exist "%HERE%node_modules\%%d" if not exist "%HERE%node_modules\%%d\package.json" rmdir /s /q "%HERE%node_modules\%%d"
)
exit /b 0
