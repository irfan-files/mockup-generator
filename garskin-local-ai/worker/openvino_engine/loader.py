import os
from pathlib import Path
from typing import Any, Dict, List


class OpenVINOEngineLoader:
    """
    Honest OpenVINO model loader for Intel Arc A350M / CPU fallback.
    Checks driver/runtime availability without fabricating fake model weights.
    """

    def __init__(self, models_dir: str = "./worker/models") -> None:
        self.models_dir = Path(models_dir)
        self.models_dir.mkdir(parents=True, exist_ok=True)
        self.runtime_available = False
        self.available_devices: List[str] = ["CPU"]
        self.active_device = "CPU"
        self.gpu_available = False
        self.loaded_models: List[str] = []
        self._probe()

    def _probe(self) -> None:
        try:
            import openvino as ov  # type: ignore

            core = ov.Core()
            self.runtime_available = True
            devices = list(core.available_devices)
            self.available_devices = devices if devices else ["CPU"]
            if any("GPU" in d for d in self.available_devices):
                self.gpu_available = True
                self.active_device = next(d for d in self.available_devices if "GPU" in d)
            else:
                self.active_device = "CPU"
        except Exception:
            self.runtime_available = False
            self.gpu_available = False
            self.available_devices = ["CPU"]
            self.active_device = "CPU"

        # List any user-provided .xml / .onnx models in models_dir
        self.loaded_models = sorted(
            [p.name for p in self.models_dir.glob("*") if p.suffix.lower() in (".xml", ".onnx")]
        )

    def info(self) -> Dict[str, Any]:
        return {
            "runtime": "OpenVINO" if self.runtime_available else "OpenCV CPU Fallback",
            "openvino_installed": self.runtime_available,
            "gpu_available": self.gpu_available,
            "active_device": self.active_device,
            "available_devices": self.available_devices,
            "models_dir": str(self.models_dir.resolve()),
            "models_loaded": self.loaded_models,
            "ram_gb": int(os.getenv("WORKER_RAM_GB", "32")),
        }
