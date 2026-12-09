# One-click dev launcher for openCHA-CN (Windows PowerShell)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "Starting openCHA-CN Backend (http://127.0.0.1:8000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
Write-Host "Starting openCHA-CN Frontend (http://localhost:5173)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm run dev"
