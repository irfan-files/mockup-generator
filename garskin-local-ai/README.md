# Garskin Local AI Mockup Generator (Python Companion Stack)

Local-first, offline-capable backend and two-computer LAN worker stack for **Garskin Studio**. Zero paid AI APIs, zero Gemini runtime dependency, zero cloud uploads.

## Hardware Roles

- **Computer A — MacBook Pro M1 Pro (16 GB RAM)**
  - FastAPI Server (`server/main.py`, port `8000`)
  - SQLite Database (`data/garskin.db`)
  - Deterministic Flat 2D Renderer (`server/renderer/mockup_engine.py`, supports `cutout_mode="per_lens"` and `"full_island"`)
  - Local folders under `data/devices/`, `data/artworks/`, `data/references/`, `data/outputs/`
- **Computer B — Windows Laptop (Intel Arc A350M 4 GB VRAM, 32 GB RAM)**
  - FastAPI AI Worker (`worker/main.py`, port `8010`)
  - OpenCV contour & circle candidate detection
  - OpenVINO runtime loader (`worker/openvino_engine/loader.py`) with automatic CPU fallback

## 1. Setup on MacBook Pro (Computer A)

```bash
cd garskin-local-ai
chmod +x scripts/install_mac.sh
./scripts/install_mac.sh
source .venv/bin/activate
uvicorn server.main:app --host 0.0.0.0 --port 8000
```

Test server: `curl http://localhost:8000/health`

## 2. Setup on Windows Laptop (Computer B)

```powershell
cd garskin-local-ai
powershell -ExecutionPolicy Bypass -File .\scripts\install_windows.ps1
```

Allow **Private LAN only** (Administrator PowerShell — never expose port 8010 to the internet):

```powershell
New-NetFirewallRule -DisplayName "Garskin AI Worker LAN" -Direction Inbound -Protocol TCP -LocalPort 8010 -Profile Private -Action Allow
```

Start worker:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn worker.main:app --host 0.0.0.0 --port 8010
```

Test worker:
- `GET http://<windows-lan-ip>:8010/health`
- `GET http://<windows-lan-ip>:8010/device`

## 3. Local Diffusion Models on Windows Worker (SD 3.5 Medium & FLUX.1)

The worker supports **Stable Diffusion 3.5 Medium**, **FLUX.1 [schnell]**, and **FLUX.1 [dev]** via `GET /models` and `POST /generate-image`.

Run the optional diffusion installer on Computer B:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install_windows_diffusion.ps1
```

**Important for Intel Arc A350M (4 GB VRAM) + 32 GB System RAM:**
- Full FP16/BF16 weights for SD 3.5 Medium (~10+ GB) and FLUX.1 (~24 GB) do **not** fit inside 4 GB VRAM alone.
- **Recommended**: Run **FLUX.1 [schnell]** (4-step distilled, Apache 2.0) or **FLUX.1 [dev]** / **SD 3.5 Medium** using:
  1. **GGUF Q4_K_S / Q4_0** via `stable-diffusion.cpp` (`sd-cli` in `PATH` or `SD_CPP_BIN`), **or**
  2. **OpenVINO GenAI INT4** folders placed at `worker/models/sd35-medium-ov-int4`, `worker/models/flux1-schnell-ov-int4`, `worker/models/flux1-dev-ov-int4`, **or**
  3. **Diffusers** with `enable_sequential_cpu_offload()` + tiled VAE across your 32 GB RAM.
- Generated artwork/backgrounds are **always** passed back to Garskin Studio and masked deterministically against the calibrated Device Profile so camera lenses, flash, and sensors stay locked.

## 4. Running Renderer Tests

```bash
pytest tests/test_renderer.py
```

## 5. Troubleshooting

- **Intel Arc GPU not detected by OpenVINO**: Update Intel Graphics Driver for Arc A350M and verify `python -c "import openvino as ov; print(ov.Core().available_devices)"`. The worker automatically falls back to `CPU`.
- **MacBook cannot reach Windows worker**: Confirm both laptops are on the same Private Wi-Fi/LAN subnet, disable public firewall exposure, and use the exact LAN IP shown by `ipconfig` on Windows.
- **Profile blocked from export**: Profiles default to `validated: false`. Open **Calibration Editor** in Garskin Studio, align body & camera cutouts against your real reference photo, and click **Mark Validated**.
