@echo off
REM Indoor Cycling Studio - uruchamia backend (FastAPI) i frontend (Vite) jedna komenda.
setlocal
cd /d "%~dp0"
set "BACK=%~dp0backend"
set "FRONT=%~dp0frontend"

where python >nul 2>nul
if errorlevel 1 (
  echo [BLAD] Nie znaleziono Pythona. Zainstaluj: https://www.python.org/downloads/
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [BLAD] Nie znaleziono npm. Zainstaluj Node.js: https://nodejs.org
  pause
  exit /b 1
)

if not exist "%BACK%\.venv\Scripts\python.exe" (
  echo [setup] Tworzenie wirtualnego srodowiska Python...
  python -m venv "%BACK%\.venv"
  "%BACK%\.venv\Scripts\pip.exe" install -q -r "%BACK%\requirements.txt"
)

if not exist "%FRONT%\node_modules" (
  echo [setup] Instalowanie paczek npm...
  pushd "%FRONT%"
  call npm install --no-audit --no-fund
  popd
)

echo.
echo   Indoor Cycling Studio
echo   ---------------------
echo   Panel trenera : http://127.0.0.1:5173/admin
echo   API / docs    : http://127.0.0.1:8000/docs
echo.

start "Indoor Cycling - Backend" cmd /k "cd /d "%BACK%" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
start "Indoor Cycling - Frontend" cmd /k "cd /d "%FRONT%" && npm run dev"
endlocal