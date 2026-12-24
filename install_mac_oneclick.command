#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Garskin Studio — One-Click Full Installer for macOS (Komputer A)
# Double-click file ini di Finder atau jalankan: ./install_mac_oneclick.command
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

echo "================================================================"
echo "  GARSKIN STUDIO — ONE-CLICK INSTALLER (macOS / MacBook Pro)"
echo "================================================================"
echo "Folder proyek: $ROOT_DIR"
echo ""

# 1. Pastikan Homebrew tersedia jika perlu menginstal Node.js / Python
ensure_brew() {
  if command -v brew >/dev/null 2>&1; then
    return 0
  fi
  echo "[INFO] Homebrew belum terpasang."
  read -r -p "Pasang Homebrew otomatis untuk menginstal Node.js & Python? [Y/n]: " install_brew
  install_brew="${install_brew:-Y}"
  if [[ "$install_brew" =~ ^[Yy]$ ]]; then
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    if [[ -x /opt/homebrew/bin/brew ]]; then
      eval "$(/opt/homebrew/bin/brew shellenv)"
    elif [[ -x /usr/local/bin/brew ]]; then
      eval "$(/usr/local/bin/brew shellenv)"
    fi
  else
    echo "[ERROR] Silakan pasang Node.js 20+ dan Python 3.10+ terlebih dahulu, lalu jalankan ulang script ini."
    exit 1
  fi
}

# 2. Cek Node.js (>= 18/20)
echo "[1/6] Memeriksa Node.js & npm..."
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  ensure_brew
  brew install node
fi
echo "  -> Node.js: $(node -v) | npm: $(npm -v)"

# 3. Cek Python 3 (>= 3.10)
echo "[2/6] Memeriksa Python 3..."
if ! command -v python3 >/dev/null 2>&1; then
  ensure_brew
  brew install python@3.11
fi
PY_BIN="$(command -v python3)"
echo "  -> Python: $($PY_BIN --version)"

# 4. Siapkan .env & folder data lokal
echo "[3/6] Menyiapkan konfigurasi & folder data lokal..."
if [[ ! -f "$ROOT_DIR/.env" && -f "$ROOT_DIR/.env.example" ]]; then
  cp "$ROOT_DIR/.env.example" "$ROOT_DIR/.env"
fi
mkdir -p "$ROOT_DIR/data/devices" "$ROOT_DIR/data/artworks" "$ROOT_DIR/data/references" "$ROOT_DIR/data/outputs"

# 5. Instal dependensi Node.js & build aplikasi web
echo "[4/6] Menginstal dependensi Web Studio (npm install)..."
npm install
echo "  -> Membangun versi produksi lokal (npm run build)..."
npm run build

# 6. Instal stack pendamping Python (FastAPI, OpenCV, Pillow, NumPy, dll.)
echo "[5/6] Menginstal dependensi Python di garskin-local-ai/.venv..."
PY_DIR="$ROOT_DIR/garskin-local-ai"
if [[ -d "$PY_DIR" ]]; then
  cd "$PY_DIR"
  if [[ ! -d ".venv" ]]; then
    "$PY_BIN" -m venv .venv
  fi
  # shellcheck disable=SC1091
  source ".venv/bin/activate"
  python -m pip install --upgrade pip
  pip install -r requirements.txt
  if [[ ! -f ".env" && -f ".env.example" ]]; then
    cp ".env.example" ".env"
  fi
  mkdir -p data/devices data/artworks data/references data/outputs

  echo "  -> Memverifikasi library Python..."
  python -c "import fastapi, uvicorn, PIL, numpy, cv2, httpx, pydantic; print('  -> Semua library Python OK (OpenCV', cv2.__version__ + ', Pillow', PIL.__version__ + ')')"
  deactivate
  cd "$ROOT_DIR"
else
  echo "  -> [WARN] Folder garskin-local-ai tidak ditemukan, langkah Python dilewati."
fi

# 7. Pastikan script launcher bisa dijalankan dengan double-click
echo "[6/6] Mengatur izin eksekusi launcher..."
chmod +x "$ROOT_DIR/install_mac_oneclick.command" 2>/dev/null || true
chmod +x "$ROOT_DIR/start_mac.command" 2>/dev/null || true
if [[ -f "$ROOT_DIR/garskin-local-ai/scripts/install_mac.sh" ]]; then
  chmod +x "$ROOT_DIR/garskin-local-ai/scripts/install_mac.sh" 2>/dev/null || true
fi

echo ""
echo "================================================================"
echo "  INSTALASI SELESAI!"
echo "================================================================"
echo "Cara menjalankan kapan saja:"
echo "  - Double-click file: start_mac.command"
echo "  - Atau di Terminal : ./start_mac.command"
echo "  - Alamat lokal     : http://localhost:3000"
LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
if [[ -n "$LAN_IP" ]]; then
  echo "  - IP LAN MacBook   : http://$LAN_IP:3000"
fi
echo ""

read -r -p "Jalankan Garskin Studio sekarang? [Y/n]: " run_now
run_now="${run_now:-Y}"
if [[ "$run_now" =~ ^[Yy]$ ]]; then
  exec "$ROOT_DIR/start_mac.command"
fi
