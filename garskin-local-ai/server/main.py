import io
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image

from server.database.db import StudioDatabase
from server.renderer.mockup_engine import render_flat_2d_mockup, save_mockup

DATA_DIR = Path(os.getenv("DATA_DIR", "./data"))
OUTPUTS_DIR = DATA_DIR / "outputs"
UPLOADS_DIR = DATA_DIR / "references"
ARTWORKS_DIR = DATA_DIR / "artworks"
WORKER_URL = os.getenv("WORKER_URL", "http://192.168.1.50:8010")

for d in (DATA_DIR, OUTPUTS_DIR, UPLOADS_DIR, ARTWORKS_DIR):
    d.mkdir(parents=True, exist_ok=True)

db = StudioDatabase(os.getenv("SQLITE_PATH", str(DATA_DIR / "garskin.db")))

app = FastAPI(title="Garskin Local AI Mockup Server", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "service": "Garskin MacBook Primary Server",
        "offline_mode": True,
        "worker_url": WORKER_URL,
    }


@app.get("/devices")
def list_devices() -> Dict[str, Any]:
    return {"devices": db.list_devices()}


@app.post("/devices")
def save_device(device: Dict[str, Any]) -> Dict[str, Any]:
    if not device.get("brand") or not device.get("model"):
        raise HTTPException(status_code=400, detail="brand and model are required.")
    if "id" not in device:
        device["id"] = f"dev-{uuid.uuid4().hex[:8]}"
    device["updated_at"] = datetime.now(timezone.utc).isoformat()
    db.upsert_device(device)
    return {"ok": True, "device": device}


@app.post("/render")
async def render_mockup(
    device_id: str = Form(...),
    artwork: UploadFile = File(...),
    reference: Optional[UploadFile] = File(None),
    fit_mode: str = Form("fill"),
    fmt: str = Form("png"),
    cutout_mode: str = Form("per_lens"),
    allow_unvalidated_preview: bool = Form(False),
):
    profile = db.get_device(device_id)
    if not profile:
        raise HTTPException(status_code=404, detail="Device profile not found.")
    if not profile.get("validated") and not allow_unvalidated_preview:
        raise HTTPException(
            status_code=400,
            detail="Profile is not validated. Calibrate in editor or set allow_unvalidated_preview=true.",
        )

    art_bytes = await artwork.read()
    art_img = Image.open(io.BytesIO(art_bytes))

    if reference is not None:
        ref_bytes = await reference.read()
        ref_img = Image.open(io.BytesIO(ref_bytes))
    else:
        cw = int(profile["canvas"]["width"])
        ch = int(profile["canvas"]["height"])
        ref_img = Image.new("RGBA", (cw, ch), (45, 48, 56, 255))

    resolved_cutout = cutout_mode if cutout_mode in ("per_lens", "full_island") else "per_lens"
    result = render_flat_2d_mockup(
        profile,
        art_img,
        ref_img,
        fit_mode=fit_mode,
        cutout_mode=resolved_cutout,
    )
    out_id = f"{profile['brand']}_{profile['model']}_{uuid.uuid4().hex[:6]}".replace(" ", "_").lower()
    out_path = OUTPUTS_DIR / profile["brand"].lower().replace(" ", "_") / profile["model"].lower().replace(" ", "_") / f"{out_id}.{fmt}"
    saved = save_mockup(result, str(out_path), fmt=fmt)
    return FileResponse(str(saved), filename=saved.name)


@app.get("/worker/health")
async def proxy_worker_health() -> Dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            r = await client.get(f"{WORKER_URL.rstrip('/')}/health")
            d = await client.get(f"{WORKER_URL.rstrip('/')}/device")
            return {"online": True, "health": r.json(), "device": d.json()}
    except Exception as exc:
        return {"online": False, "worker_url": WORKER_URL, "error": str(exc)}
