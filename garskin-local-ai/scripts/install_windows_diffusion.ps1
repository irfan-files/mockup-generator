# Windows Laptop Setup (Intel Arc A350M 4 GB VRAM + 32 GB RAM)
# Installs optional local diffusion backends for SD 3.5 Medium, FLUX.1 [schnell], and FLUX.1 [dev].
$ErrorActionPreference = "Stop"

Write-Host "=== Installing Garskin Local Diffusion Worker Dependencies ==="
.\.venv\Scripts\Activate.ps1

# 1. OpenVINO GenAI INT4 (lightest native Intel GPU/CPU runtime)
pip install openvino-genai==2024.6.0 huggingface-hub==0.27.1

# 2. Optional Diffusers stack (for sequential CPU offload across 32 GB RAM)
pip install -r worker/requirements_diffusion.txt

New-Item -ItemType Directory -Force -Path "worker/models" | Out-Null

Write-Host ""
Write-Host "=== Model Weight Download Commands (Run manually; gated repos require HF login) ==="
Write-Host "1) FLUX.1 [schnell] (Apache 2.0, RECOMMENDED for Arc A350M 4GB - 4 steps):"
Write-Host "   Place quantized GGUF Q4_K_S inside worker/models/flux1-schnell-Q4_K_S.gguf (for stable-diffusion.cpp)"
Write-Host "   OR OpenVINO INT4 folder inside worker/models/flux1-schnell-ov-int4/"
Write-Host ""
Write-Host "2) Stable Diffusion 3.5 Medium (requires huggingface-cli login & license accept):"
Write-Host "   huggingface-cli download stabilityai/stable-diffusion-3.5-medium --local-dir worker/models/sd35-medium"
Write-Host ""
Write-Host "3) FLUX.1 [dev] (non-commercial gated; requires huggingface-cli login):"
Write-Host "   Place quantized GGUF Q4_K_S inside worker/models/flux1-dev-Q4_K_S.gguf"
Write-Host "   OR export OpenVINO INT4 inside worker/models/flux1-dev-ov-int4/"
Write-Host ""
Write-Host "Note: Standard FP16/BF16 weights exceed 4 GB VRAM; always use GGUF Q4 or INT4 + 32 GB RAM offload."
