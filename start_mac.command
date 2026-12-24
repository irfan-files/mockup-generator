#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Garskin Studio — One-Click Launcher for macOS (Port 3000 + Opsional Port 8000)
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

PY_PID=""
cleanup() {
  if [[ -n "$PY_PID" ]] && kill -0 "$PY_PID" >/dev/null 2>&1; then
    echo ""
    echo "Menghentikan Python server (PID $PY_PID)..."
    kill "$PY_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

if [[ ! -d "$ROOT_DIR/node_modules" ]]; then
  echo "[INFO] node_modules belum ada, menjalankan npm install..."
  npm install
fi

if [[ ! -d "$ROOT_DIR/dist" ]]; then
  echo "[INFO] Folder dist belum ada, menjalankan npm run build..."
  npm run build
fi

# Jalankan Python FastAPI server pendamping jika virtualenv sudah siap
PY_VENV="$ROOT_DIR/garskin-local-ai/.venv/bin/uvicorn"
if [[ -x "$PY_VENV" ]]; then
  echo "[INFO] Menjalankan Python FastAPI server di http://localhost:8000 ..."
  (
    cd "$ROOT_DIR/garskin-local-ai"
    exec "$PY_VENV" server.main:app --host 0.0.0.0 --port 8000
  ) &
  PY_PID=$!
fi

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
echo "================================================================"
echo "  GARSKIN STUDIO AKTIF"
echo "  -> Web Studio : http://localhost:3000"
if [[ -n "$LAN_IP" ]]; then
  echo "  -> LAN MacBook: http://$LAN_IP:3000"
fi
if [[ -n "$PY_PID" ]]; then
  echo "  -> Python API : http://localhost:8000/health"
fi
echo "  Tekan Ctrl+C atau tutup jendela ini untuk berhenti."
echo "================================================================"

# Buka browser otomatis setelah server siap
(sleep 2 && open "http://localhost:3000" >/dev/null 2>&1 || true) &

export NODE_ENV=production
exec npm start
