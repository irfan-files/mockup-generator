# Run in PowerShell on Computer B (Windows Laptop - Intel Arc A350M)
$ErrorActionPreference = "Stop"

Write-Host "=== Installing Garskin Windows AI Worker ==="
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install --upgrade pip
pip install -r requirements.txt

# Optional Intel OpenVINO acceleration (falls back to CPU automatically if unsupported)
pip install openvino==2024.6.0

if (!(Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
}

Write-Host ""
Write-Host "To allow Private LAN access from your MacBook ONLY (Run as Administrator):"
Write-Host 'New-NetFirewallRule -DisplayName "Garskin AI Worker LAN" -Direction Inbound -Protocol TCP -LocalPort 8010 -Profile Private -Action Allow'
Write-Host ""
Write-Host "Start worker with:"
Write-Host "  .\.venv\Scripts\Activate.ps1"
Write-Host "  uvicorn worker.main:app --host 0.0.0.0 --port 8010"
