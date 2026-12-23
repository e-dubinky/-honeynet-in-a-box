# start_demo.ps1 - Starts all 4 HoneyNet-in-a-Box services in separate windows

$root = $PSScriptRoot

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; uvicorn backend.main:app --reload --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; python honeypot/server.py"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm.cmd run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; uvicorn school_portal.app:app --reload --port 8001"

Write-Host "All 4 services launched!" -ForegroundColor Green