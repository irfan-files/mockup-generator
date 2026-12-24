#!/usr/bin/env bash
set -euo pipefail

echo "=== Installing Garskin Local AI Server (MacBook Pro M1 Pro) ==="
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

if [ ! -f .env ]; then
  cp .env.example .env
fi

mkdir -p data/devices data/artworks data/references data/outputs
echo "Done. Start server with:"
echo "  source .venv/bin/activate && uvicorn server.main:app --host 0.0.0.0 --port 8000"
