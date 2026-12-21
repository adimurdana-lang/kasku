$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting KasKu v2.0 API (http://127.0.0.1:3001)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root'; npx tsx server/dev.ts"

Start-Sleep -Seconds 2

Write-Host "Starting KasKu Frontend (http://localhost:5173)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm run dev -- --host localhost --port 5173"

Write-Host "KasKu v2.0 is starting! Open http://localhost:5173 in your browser." -ForegroundColor Green
