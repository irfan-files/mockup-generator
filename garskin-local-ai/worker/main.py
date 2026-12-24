import base64
import platform
import socket
from typing import Any, Dict, List, Optional

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from worker.diffusion_engine.engine import LocalDiffusionEngine
from worker.openvino_engine.loader import OpenVINOEngineLoader

loader = OpenVINOEngineLoader()
diffusion = LocalDiffusionEngine()

app = FastAPI(title="Garskin Windows AI Worker", version="1.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ImagePayload(BaseModel):
    image_data_url: str
    filename: str = "reference.png"


class GenerateImagePayload(BaseModel):
    model_id: str = "flux1_schnell"
    prompt: str
    width: int = 768
    height: int = 1344
    steps: Optional[int] = None
    guidance_scale: Optional[float] = None
    quantization: str = "gguf_q4"
    seed: Optional[int] = None
    image_data_url: Optional[str] = None


def _decode_image(data_url: str) -> np.ndarray:
    b64 = data_url.split(",", 1)[1] if "," in data_url else data_url
    raw = base64.b64decode(b64)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Unable to decode image payload.")
    return img


def _detect_body_and_circles(img: np.ndarray) -> Dict[str, Any]:
    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)

    contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    body = {"x": 0.14, "y": 0.08, "width": 0.72, "height": 0.84, "cornerRadius": 0.06}
    if contours:
        largest = max(contours, key=cv2.contourArea)
        if cv2.contourArea(largest) > (w * h * 0.12):
            x, y, bw, bh = cv2.boundingRect(largest)
            body = {
                "x": round(x / w, 4),
                "y": round(y / h, 4),
                "width": round(bw / w, 4),
                "height": round(bh / h, 4),
                "cornerRadius": 0.06,
            }

    upper_roi = blurred[0 : int(h * 0.45), :]
    circles = cv2.HoughCircles(
        upper_roi,
        cv2.HOUGH_GRADIENT,
        dp=1.2,
        minDist=max(20, int(w * 0.08)),
        param1=100,
        param2=34,
        minRadius=max(8, int(w * 0.018)),
        maxRadius=max(16, int(w * 0.14)),
    )

    cutouts: List[Dict[str, Any]] = []
    if circles is not None:
        detected = np.round(circles[0, :]).astype("int")
        for idx, (cx, cy, cr) in enumerate(detected[:8]):
            cutouts.append(
                {
                    "id": f"cand-cam-{idx + 1}",
                    "name": f"candidate_camera_{idx + 1}",
                    "type": "circle",
                    "purpose": "camera",
                    "x": round(float(cx) / w, 4),
                    "y": round(float(cy) / h, 4),
                    "radius": round(float(cr) / w, 4),
                    "preserveReference": True,
                }
            )

    return {
        "engine": loader.info()["runtime"],
        "device_used": loader.info()["active_device"],
        "note": "Candidate detections only. Review and adjust in Visual Calibration Editor before validating.",
        "body": body,
        "cutouts": cutouts,
    }


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "hostname": socket.gethostname(),
        "os": platform.platform(),
        "runtime": loader.info()["runtime"],
        "diffusion_backends": diffusion.backends,
    }


@app.get("/device")
def device_info() -> Dict[str, Any]:
    return {
        "device_name": socket.gethostname(),
        **loader.info(),
        "diffusion_backends": diffusion.backends,
        "model_statuses": diffusion.list_model_statuses(),
    }


@app.get("/models")
def list_models() -> Dict[str, Any]:
    return {
        "backends": diffusion.backends,
        "models_dir": str(diffusion.models_dir.resolve()),
        "models": diffusion.list_model_statuses(),
    }


@app.post("/analyze-reference")
def analyze_reference(payload: ImagePayload) -> Dict[str, Any]:
    img = _decode_image(payload.image_data_url)
    h, w = img.shape[:2]
    detection = _detect_body_and_circles(img)
    return {
        "filename": payload.filename,
        "width": w,
        "height": h,
        **detection,
    }


@app.post("/detect-cutouts")
def detect_cutouts(payload: ImagePayload) -> Dict[str, Any]:
    img = _decode_image(payload.image_data_url)
    return _detect_body_and_circles(img)


@app.post("/generate-image")
def generate_image(payload: GenerateImagePayload) -> Dict[str, Any]:
    try:
        return diffusion.generate(
            model_id=payload.model_id,
            prompt=payload.prompt,
            width=max(256, min(1536, payload.width)),
            height=max(256, min(2048, payload.height)),
            steps=payload.steps,
            guidance_scale=payload.guidance_scale,
            quantization=payload.quantization,
            seed=payload.seed,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Diffusion generation error: {exc}")
