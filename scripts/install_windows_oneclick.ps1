# ==============================================================================
# Garskin Studio — One-Click Full Installer for Windows
# Cocok untuk Komputer B (Windows Laptop — Intel Arc A350M 4 GB VRAM, 32 GB RAM)
# maupun menjalankan full Garskin Studio secara lokal di Windows.
# ==============================================================================
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
Set-Location $RootDir

function Refresh-SessionPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path = "$machinePath;$userPath"
}

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  GARSKIN STUDIO — ONE-CLICK INSTALLER (WINDOWS)" -ForegroundColor Cyan
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "Folder proyek: $RootDir"
Write-Host ""

$HasWinget = [bool](Get-Command winget -ErrorAction SilentlyContinue)

# 1. Cek / Instal Python 3.11
Write-Host "[1/6] Memeriksa Python 3..." -ForegroundColor Yellow
$PyCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $PyCmd) {
    $PyCmd = Get-Command py -ErrorAction SilentlyContinue
}
if (-not $PyCmd) {
    if ($HasWinget) {
        Write-Host "  -> Python belum ditemukan. Menginstal Python 3.11 via winget..."
        winget install --id Python.Python.3.11 -e --accept-package-agreements --accept-source-agreements
        Refresh-SessionPath
        $PyCmd = Get-Command python -ErrorAction SilentlyContinue
    } else {
        Write-Host "[ERROR] Python 3.10+ belum terpasang dan winget tidak tersedia." -ForegroundColor Red
        Write-Host "Unduh dari https://www.python.org/downloads/ (centang 'Add Python to PATH'), lalu jalankan ulang."
        exit 1
    }
}
$PythonExe = if ($PyCmd) { $PyCmd.Source } else { "python" }
Write-Host "  -> Python OK: $(& $PythonExe --version)" -ForegroundColor Green

# 2. Cek / Instal Node.js LTS
Write-Host "[2/6] Memeriksa Node.js & npm..." -ForegroundColor Yellow
$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $NodeCmd) {
    if ($HasWinget) {
        Write-Host "  -> Node.js belum ditemukan. Menginstal Node.js LTS via winget..."
        winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
        Refresh-SessionPath
        $NodeCmd = Get-Command node -ErrorAction SilentlyContinue
    } else {
        Write-Host "[WARN] Node.js tidak ditemukan dan winget tidak tersedia. Bagian Web Studio akan dilewati." -ForegroundColor DarkYellow
    }
}

# 3. Siapkan .env & folder data + instal Web Studio (npm install & build)
Write-Host "[3/6] Menyiapkan Web Studio & folder data lokal..." -ForegroundColor Yellow
if ((-not (Test-Path "$RootDir\.env")) -and (Test-Path "$RootDir\.env.example")) {
    Copy-Item "$RootDir\.env.example" "$RootDir\.env"
}
foreach ($d in @("data\devices", "data\artworks", "data\references", "data\outputs")) {
    New-Item -ItemType Directory -Force -Path (Join-Path $RootDir $d) | Out-Null
}
if ($NodeCmd) {
    Write-Host "  -> Node.js OK: $(& node -v) | npm: $(& npm -v)" -ForegroundColor Green
    & npm install
    & npm run build
} else {
    Write-Host "  -> Dilewati (pasang Node.js LTS bila ingin menjalankan Web Studio di Windows)." -ForegroundColor DarkYellow
}

# 4. Instal Python AI Worker (FastAPI, OpenCV, Pillow, NumPy, OpenVINO)
Write-Host "[4/6] Menginstal dependensi Python AI Worker (garskin-local-ai\.venv)..." -ForegroundColor Yellow
$PyDir = Join-Path $RootDir "garskin-local-ai"
if (Test-Path $PyDir) {
    Set-Location $PyDir
    if (-not (Test-Path ".venv\Scripts\python.exe")) {
        & $PythonExe -m venv .venv
    }
    $VenvPython = Join-Path $PyDir ".venv\Scripts\python.exe"
    & $VenvPython -m pip install --upgrade pip
    & $VenvPython -m pip install -r requirements.txt

    Write-Host "  -> Menginstal Intel OpenVINO (otomatis fallback CPU jika GPU Intel Arc tidak tersedia)..."
    try {
        & $VenvPython -m pip install openvino==2024.6.0
    } catch {
        Write-Host "  -> [WARN] OpenVINO gagal dipasang untuk versi Python ini. Worker tetap berjalan menggunakan CPU." -ForegroundColor DarkYellow
    }

    if ((-not (Test-Path ".env")) -and (Test-Path ".env.example")) {
        Copy-Item ".env.example" ".env"
    }
    New-Item -ItemType Directory -Force -Path "worker\models" | Out-Null
    foreach ($d in @("data\devices", "data\artworks", "data\references", "data\outputs")) {
        New-Item -ItemType Directory -Force -Path $d | Out-Null
    }

    # Opsional: Dependensi difusi lokal (SD 3.5 Medium & FLUX.1)
    Write-Host ""
    $InstallDiff = Read-Host "Pasang library difusi lokal opsional untuk SD 3.5 Medium & FLUX.1? [y/N]"
    if ($InstallDiff -match "^[Yy]$") {
        Write-Host "  -> Menginstal OpenVINO GenAI & library Diffusers..." -ForegroundColor Yellow
        try {
            & $VenvPython -m pip install openvino-genai==2024.6.0 huggingface-hub==0.27.1
        } catch {
            Write-Host "  -> [WARN] openvino-genai tidak tersedia untuk environment ini, melanjutkan ke Diffusers..." -ForegroundColor DarkYellow
        }
        & $VenvPython -m pip install -r worker\requirements_diffusion.txt
        Write-Host "  -> [CATATAN] Intel Arc A350M (4 GB VRAM) + 32 GB RAM:" -ForegroundColor Cyan
        Write-Host "     Gunakan bobot terkuantisasi GGUF Q4 (stable-diffusion.cpp) atau OpenVINO INT4"
        Write-Host "     di folder garskin-local-ai\worker\models\ agar tidak kehabisan VRAM."
    }

    Write-Host "  -> Memverifikasi library Python & perangkat OpenVINO..."
    & $VenvPython -c "import fastapi, uvicorn, PIL, numpy, cv2, httpx, pydantic; print('  -> Core Python OK (OpenCV', cv2.__version__ + ', Pillow', PIL.__version__ + ')')"
    & $VenvPython -c "try:`n import openvino as ov`n print('  -> OpenVINO Devices:', ov.Core().available_devices)`nexcept Exception as e:`n print('  -> OpenVINO tidak aktif, fallback CPU:', e)"

    Set-Location $RootDir
}

# 5. Aturan Firewall Private LAN (Port 8010)
Write-Host "[5/6] Memeriksa aturan Firewall Windows untuk AI Worker (port 8010 - Private LAN)..." -ForegroundColor Yellow
$IsAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($IsAdmin) {
    $ExistingRule = Get-NetFirewallRule -DisplayName "Garskin AI Worker LAN" -ErrorAction SilentlyContinue
    if (-not $ExistingRule) {
        New-NetFirewallRule -DisplayName "Garskin AI Worker LAN" -Direction Inbound -Protocol TCP -LocalPort 8010 -Profile Private -Action Allow | Out-Null
        Write-Host "  -> Rule firewall Private LAN port 8010 berhasil ditambahkan." -ForegroundColor Green
    } else {
        Write-Host "  -> Rule firewall Private LAN port 8010 sudah ada." -ForegroundColor Green
    }
} else {
    Write-Host "  -> Tidak berjalan sebagai Administrator. Bila MacBook tidak bisa terhubung, jalankan di PowerShell Admin:" -ForegroundColor DarkYellow
    Write-Host '     New-NetFirewallRule -DisplayName "Garskin AI Worker LAN" -Direction Inbound -Protocol TCP -LocalPort 8010 -Profile Private -Action Allow'
}

# 6. Tampilkan IP LAN & cara menjalankan
Write-Host "[6/6] Selesai! Ringkasan alamat lokal:" -ForegroundColor Yellow
$LanIP = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -First 1 -ExpandProperty IPAddress)

Write-Host ""
Write-Host "================================================================" -ForegroundColor Green
Write-Host "  INSTALASI SELESAI!" -ForegroundColor Green
Write-Host "================================================================" -ForegroundColor Green
Write-Host "Launcher double-click siap pakai:"
Write-Host "  1) start_windows_worker.bat  -> Jalankan AI Worker (port 8010)"
Write-Host "  2) start_windows_studio.bat  -> Jalankan Web Studio (port 3000)"
if ($LanIP) {
    Write-Host ""
    Write-Host "Masukkan URL ini di Garskin Studio (MacBook) -> Menu AI Worker:" -ForegroundColor Cyan
    Write-Host "  http://$($LanIP):8010" -ForegroundColor White
}
Write-Host ""

$StartNow = Read-Host "Jalankan Windows AI Worker sekarang? [Y/n]"
if (($StartNow -eq "") -or ($StartNow -match "^[Yy]$")) {
    & "$RootDir\start_windows_worker.bat"
}
