import base64
import io
import os
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image

MODEL_REGISTRY: Dict[str, Dict[str, Any]] = {
    "sd35_medium": {
        "label": "Stable Diffusion 3.5 Medium",
        "repo_id": "stabilityai/stable-diffusion-3.5-medium",
        "dir_name": "sd35-medium",
        "gguf_hints": ["sd3.5_medium", "sd35_medium"],
        "default_steps": 24,
        "default_guidance": 4.5,
    },
    "flux1_schnell": {
        "label": "FLUX.1 [schnell]",
        "repo_id": "black-forest-labs/FLUX.1-schnell",
        "dir_name": "flux1-schnell",
        "gguf_hints": ["flux1-schnell", "flux_schnell"],
        "default_steps": 4,
        "default_guidance": 0.0,
    },
    "flux1_dev": {
        "label": "FLUX.1 [dev]",
        "repo_id": "black-forest-labs/FLUX.1-dev",
        "dir_name": "flux1-dev",
        "gguf_hints": ["flux1-dev", "flux_dev"],
        "default_steps": 20,
        "default_guidance": 3.5,
    },
}


class LocalDiffusionEngine:
    """
    Real multi-backend local diffusion engine for Windows AI Worker
    (Intel Arc A350M 4 GB VRAM + 32 GB RAM).

    Priority / memory strategies:
      1. stable-diffusion.cpp (sd-cli) with GGUF Q4 weights (best for 4 GB VRAM + 32 GB RAM)
      2. OpenVINO GenAI INT4 (Text2ImagePipeline on Intel GPU with automatic CPU fallback)
      3. Hugging Face diffusers with enable_sequential_cpu_offload() + tiled VAE (XPU or CPU)

    Never fabricates fake model weights or fake generated images.
    """

    def __init__(self, models_dir: Optional[str] = None) -> None:
        self.models_dir = Path(models_dir or os.getenv("WORKER_MODELS_DIR", "./worker/models"))
        self.models_dir.mkdir(parents=True, exist_ok=True)
        self.sd_cpp_bin = os.getenv("SD_CPP_BIN") or shutil.which("sd") or shutil.which("sd-cli")
        self.backends = self._detect_backends()
        self._ov_pipelines: Dict[str, Any] = {}
        self._diffusers_pipelines: Dict[str, Any] = {}

    def _detect_backends(self) -> List[str]:
        found: List[str] = []
        if self.sd_cpp_bin:
            found.append("sd_cpp_gguf")
        try:
            import openvino_genai  # type: ignore  # noqa: F401

            found.append("openvino_genai")
        except Exception:
            pass
        try:
            import diffusers  # type: ignore  # noqa: F401
            import torch  # type: ignore

            found.append("diffusers_xpu" if hasattr(torch, "xpu") and torch.xpu.is_available() else "diffusers_cpu_offload")
        except Exception:
            pass
        return found

    def _find_gguf_file(self, model_id: str) -> Optional[Path]:
        spec = MODEL_REGISTRY[model_id]
        for p in self.models_dir.rglob("*.gguf"):
            name = p.name.lower()
            if any(h in name for h in spec["gguf_hints"]):
                return p
        return None

    def _find_ov_dir(self, model_id: str) -> Optional[Path]:
        spec = MODEL_REGISTRY[model_id]
        candidate = self.models_dir / f"{spec['dir_name']}-ov-int4"
        if candidate.exists() and (candidate / "model_index.json").exists():
            return candidate
        return None

    def _find_diffusers_dir(self, model_id: str) -> Optional[Path]:
        spec = MODEL_REGISTRY[model_id]
        candidate = self.models_dir / spec["dir_name"]
        if candidate.exists() and (candidate / "model_index.json").exists():
            return candidate
        return None

    def list_model_statuses(self) -> List[Dict[str, Any]]:
        statuses: List[Dict[str, Any]] = []
        for model_id, spec in MODEL_REGISTRY.items():
            gguf = self._find_gguf_file(model_id)
            ov_dir = self._find_ov_dir(model_id)
            diff_dir = self._find_diffusers_dir(model_id)
            if gguf:
                statuses.append({
                    "id": model_id,
                    "label": spec["label"],
                    "installed": True,
                    "path": str(gguf),
                    "backend": "sd_cpp_gguf",
                    "format": "GGUF",
                })
            elif ov_dir:
                statuses.append({
                    "id": model_id,
                    "label": spec["label"],
                    "installed": True,
                    "path": str(ov_dir),
                    "backend": "openvino_genai",
                    "format": "OpenVINO INT4",
                })
            elif diff_dir:
                statuses.append({
                    "id": model_id,
                    "label": spec["label"],
                    "installed": True,
                    "path": str(diff_dir),
                    "backend": "diffusers",
                    "format": "Diffusers",
                })
            else:
                statuses.append({
                    "id": model_id,
                    "label": spec["label"],
                    "installed": False,
                    "format": "Missing",
                })
        return statuses

    def _encode_png_data_url(self, image: Image.Image) -> str:
        buf = io.BytesIO()
        image.save(buf, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

    def generate(
        self,
        model_id: str,
        prompt: str,
        width: int = 768,
        height: int = 1344,
        steps: Optional[int] = None,
        guidance_scale: Optional[float] = None,
        quantization: str = "gguf_q4",
        seed: Optional[int] = None,
    ) -> Dict[str, Any]:
        if model_id not in MODEL_REGISTRY:
            raise ValueError(f"Unsupported model_id: {model_id}")

        spec = MODEL_REGISTRY[model_id]
        run_steps = int(steps if steps is not None else spec["default_steps"])
        run_cfg = float(guidance_scale if guidance_scale is not None else spec["default_guidance"])
        t0 = time.time()

        # 1. Try GGUF via stable-diffusion.cpp (lowest VRAM footprint for Arc A350M 4 GB)
        gguf_path = self._find_gguf_file(model_id)
        if gguf_path and self.sd_cpp_bin and quantization in ("gguf_q4", "int4_ov", "fp16_cpu_offload"):
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
                out_file = Path(tmp.name)
            try:
                cmd = [
                    self.sd_cpp_bin,
                    "--diffusion-model" if "flux" in model_id else "-m",
                    str(gguf_path),
                    "-p",
                    prompt,
                    "-W",
                    str(width),
                    "-H",
                    str(height),
                    "--steps",
                    str(run_steps),
                    "--cfg-scale",
                    str(run_cfg),
                    "-o",
                    str(out_file),
                ]
                if seed is not None:
                    cmd.extend(["--seed", str(int(seed))])
                subprocess.run(cmd, check=True, timeout=600)
                img = Image.open(out_file).convert("RGB")
                return {
                    "image_data_url": self._encode_png_data_url(img),
                    "backend": "sd_cpp_gguf",
                    "device_used": "GGUF Q4 / Vulkan or CPU",
                    "elapsed_sec": round(time.time() - t0, 2),
                    "model_id": model_id,
                }
            finally:
                out_file.unlink(missing_ok=True)

        # 2. Try OpenVINO GenAI INT4 (GPU -> fallback CPU)
        ov_dir = self._find_ov_dir(model_id)
        if ov_dir and "openvino_genai" in self.backends:
            import openvino_genai as ov_genai  # type: ignore

            device = os.getenv("OPENVINO_DIFFUSION_DEVICE", "GPU")
            cache_key = f"{model_id}:{device}"
            if cache_key not in self._ov_pipelines:
                try:
                    self._ov_pipelines[cache_key] = ov_genai.Text2ImagePipeline(str(ov_dir), device)
                except Exception:
                    device = "CPU"
                    cache_key = f"{model_id}:CPU"
                    self._ov_pipelines[cache_key] = ov_genai.Text2ImagePipeline(str(ov_dir), "CPU")
            pipe = self._ov_pipelines[cache_key]
            ov_tensor = pipe.generate(
                prompt,
                width=width,
                height=height,
                num_inference_steps=run_steps,
                guidance_scale=run_cfg,
            )
            img = Image.fromarray(ov_tensor.data[0])
            return {
                "image_data_url": self._encode_png_data_url(img),
                "backend": "openvino_genai",
                "device_used": device,
                "elapsed_sec": round(time.time() - t0, 2),
                "model_id": model_id,
            }

        # 3. Try Diffusers with sequential CPU offload + tiled VAE (fits 32 GB RAM)
        diff_dir = self._find_diffusers_dir(model_id)
        if diff_dir and any(b.startswith("diffusers") for b in self.backends):
            import torch  # type: ignore
            from diffusers import FluxPipeline, StableDiffusion3Pipeline  # type: ignore

            use_xpu = hasattr(torch, "xpu") and torch.xpu.is_available()
            dtype = torch.float16 if use_xpu else torch.float32
            if model_id not in self._diffusers_pipelines:
                cls = StableDiffusion3Pipeline if model_id == "sd35_medium" else FluxPipeline
                pipe = cls.from_pretrained(str(diff_dir), torch_dtype=dtype)
                if hasattr(pipe, "vae") and hasattr(pipe.vae, "enable_tiling"):
                    pipe.vae.enable_tiling()
                if use_xpu:
                    pipe.enable_sequential_cpu_offload(device="xpu")
                else:
                    pipe.enable_model_cpu_offload() if hasattr(pipe, "enable_model_cpu_offload") else pipe.to("cpu")
                self._diffusers_pipelines[model_id] = pipe

            pipe = self._diffusers_pipelines[model_id]
            generator = torch.Generator(device="cpu").manual_seed(int(seed)) if seed is not None else None
            out = pipe(
                prompt=prompt,
                width=width,
                height=height,
                num_inference_steps=run_steps,
                guidance_scale=run_cfg,
                generator=generator,
            )
            return {
                "image_data_url": self._encode_png_data_url(out.images[0]),
                "backend": "diffusers",
                "device_used": "Intel Arc XPU (Sequential Offload)" if use_xpu else "CPU (32 GB RAM)",
                "elapsed_sec": round(time.time() - t0, 2),
                "model_id": model_id,
            }

        raise FileNotFoundError(
            f"Local weights or runtime for '{spec['label']}' ({spec['repo_id']}) not found in "
            f"{self.models_dir.resolve()}. Run scripts/install_windows_diffusion.ps1 to install "
            "OpenVINO INT4, GGUF Q4 (stable-diffusion.cpp), or diffusers models."
        )
