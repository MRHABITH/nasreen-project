@echo off
echo ==================================================
echo   GoGenix-AI  ^|  Development Server Launcher
echo ==================================================
echo.
echo [1/2] Starting Backend (FastAPI) on 0.0.0.0:8000 ...
echo       Mobile URL: http://192.168.31.55:8000
echo.
start "Backend - FastAPI" cmd /k "cd /d ""%~dp0backend"" && python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"

timeout /t 3 >nul

echo [2/2] Starting Frontend (Vite) on all interfaces...
echo       Mobile URL: http://192.168.31.55:5173
echo.
start "Frontend - Vite" cmd /k "cd /d ""%~dp0frontend"" && npm run dev -- --host 0.0.0.0"

echo.
echo ==================================================
echo   Both servers started!
echo.
echo   On this PC:     http://localhost:5173
echo   On mobile/LAN:  http://192.168.31.55:5173
echo.
echo   Make sure your phone is on the SAME WiFi!
echo ==================================================
pause
