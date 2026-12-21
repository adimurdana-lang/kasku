# KasKu v2.0 Local Wi-Fi (LAN) Launcher
# Only exposes Vite frontend (port 5173) on the local Wi-Fi network.
# API server stays localhost-only (127.0.0.1:3001) behind Vite's /api proxy.

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$FrontendDir = Join-Path $Root "frontend"

$LanIp = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } | Select-Object -First 1).IPv4Address.IPAddress
if (-not $LanIp) {
    Write-Host "Tidak menemukan IP Wi-Fi/LAN aktif. Pastikan laptop tersambung ke Wi-Fi." -ForegroundColor Red
    exit 1
}

$Allowed = "http://localhost:5173,http://127.0.0.1:5173,http://${LanIp}:5173,http://localhost:3001,http://127.0.0.1:3001"
Write-Host ""
Write-Host "=== KasKu v2.0 LAN Server ===" -ForegroundColor Cyan
Write-Host "Buka di HP (Wi-Fi yang sama): http://${LanIp}:5173" -ForegroundColor Green
Write-Host "Buka di Laptop:               http://localhost:5173" -ForegroundColor White
Write-Host "API lokal (privat):           http://127.0.0.1:3001" -ForegroundColor DarkGray
Write-Host "ALLOWED_ORIGINS:              $Allowed" -ForegroundColor DarkGray
Write-Host "Tekan Ctrl+C untuk menghentikan kedua server." -ForegroundColor Yellow
Write-Host ""

$env:ALLOWED_ORIGINS = $Allowed
$apiProc = Start-Process -FilePath "npx.cmd" -ArgumentList "tsx", "server/dev.ts" -WorkingDirectory $Root -NoNewWindow -PassThru
try {
    Set-Location $FrontendDir
    npm run dev -- --host 0.0.0.0 --port 5173 --strictPort
} finally {
    if ($apiProc -and -not $apiProc.HasExited) {
        Stop-Process -Id $apiProc.Id -Force -ErrorAction SilentlyContinue
    }
}
