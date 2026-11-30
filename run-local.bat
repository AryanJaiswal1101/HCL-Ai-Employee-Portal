@echo off
REM One-command local run (Windows):  run-local.bat        (add --rebuild after changing frontend code)
cd /d "%~dp0"
if not exist .env ( copy .env.example .env >nul & echo Created .env - add your free API key there ^(see README^) and re-run. )

cd backend
if not exist .venv ( python -m venv .venv )
call .venv\Scripts\activate.bat
pip install -q -r requirements.txt

cd ..\frontend
set NEED=0
if "%1"=="--rebuild" set NEED=1
if not exist ..\backend\static\index.html set NEED=1
if "%NEED%"=="1" (
  where npm >nul 2>nul
  if errorlevel 1 (
    echo Node.js not found: starting API only. Install Node 20+ from https://nodejs.org to build the UI.
  ) else (
    call npm install --no-audit --no-fund
    call npm run build
    if exist ..\backend\static rmdir /s /q ..\backend\static
    xcopy /e /i /q dist ..\backend\static >nul
  )
)

cd ..\backend
echo Open http://localhost:8000
uvicorn app.main:app --host 0.0.0.0 --port 8000
