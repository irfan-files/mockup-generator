import type {
  ArtworkItem,
  CombinationMode,
  CustomMappingPair,
  DeviceCutout,
  DeviceProfile,
  FitMode,
  NormalizedPoint,
  ResolutionPreset,
} from '../types/studio';

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function clampCutout(cutout: DeviceCutout): DeviceCutout {
  if (cutout.type === 'circle') {
    const r = Math.min(0.45, Math.max(0.005, Number(cutout.radius ?? 0.035)));
    return {
      ...cutout,
      x: round4(clamp01(cutout.x)),
      y: round4(clamp01(cutout.y)),
      radius: round4(r),
    };
  }
  if (cutout.type === 'rounded_rect') {
    const width = Math.min(1, Math.max(0.01, Number(cutout.width ?? 0.2)));
    const height = Math.min(1, Math.max(0.01, Number(cutout.height ?? 0.15)));
    const x = Math.min(1 - width, clamp01(cutout.x));
    const y = Math.min(1 - height, clamp01(cutout.y));
    const cornerRadius = Math.min(0.2, Math.max(0, Number(cutout.cornerRadius ?? 0.03)));
    return {
      ...cutout,
      x: round4(x),
      y: round4(y),
      width: round4(width),
      height: round4(height),
      cornerRadius: round4(cornerRadius),
    };
  }
  const points: NormalizedPoint[] = (cutout.points ?? []).map((pt) => ({
    x: round4(clamp01(pt.x)),
    y: round4(clamp01(pt.y)),
  }));
  return {
    ...cutout,
    x: round4(clamp01(cutout.x)),
    y: round4(clamp01(cutout.y)),
    points,
  };
}

export interface DrawRect {
  x: number;
  y: number;
  width: number;
  height: number;
  distortionRatio: number;
  hasDistortionWarning: boolean;
}

/**
 * Computes destination draw rectangle inside a target body rect according to FitMode.
 * Never mutates the original image aspect ratio unless FitMode === 'stretch'.
 */
export function computeArtworkRect(
  srcWidth: number,
  srcHeight: number,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
  fitMode: FitMode,
  scale = 1,
  offsetX = 0,
  offsetY = 0
): DrawRect {
  if (srcWidth <= 0 || srcHeight <= 0 || dstW <= 0 || dstH <= 0) {
    return {
      x: dstX,
      y: dstY,
      width: dstW,
      height: dstH,
      distortionRatio: 1,
      hasDistortionWarning: false,
    };
  }

  const srcAspect = srcWidth / srcHeight;
  const dstAspect = dstW / dstH;
  const clampedScale = Math.max(0.25, Math.min(4, scale));

  if (fitMode === 'stretch') {
    const ratio = Math.max(srcAspect / dstAspect, dstAspect / srcAspect);
    return {
      x: dstX + offsetX * dstW,
      y: dstY + offsetY * dstH,
      width: dstW,
      height: dstH,
      distortionRatio: round4(ratio),
      hasDistortionWarning: ratio > 1.08,
    };
  }

  let drawW = dstW;
  let drawH = dstH;

  if (fitMode === 'fit') {
    if (srcAspect > dstAspect) {
      drawW = dstW;
      drawH = dstW / srcAspect;
    } else {
      drawH = dstH;
      drawW = dstH * srcAspect;
    }
  } else {
    // 'fill' and 'crop' preserve aspect ratio and cover the full body contour
    if (srcAspect > dstAspect) {
      drawH = dstH;
      drawW = dstH * srcAspect;
    } else {
      drawW = dstW;
      drawH = dstW / srcAspect;
    }
  }

  drawW *= clampedScale;
  drawH *= clampedScale;

  const x = dstX + (dstW - drawW) / 2 + offsetX * dstW;
  const y = dstY + (dstH - drawH) / 2 + offsetY * dstH;

  return {
    x,
    y,
    width: drawW,
    height: drawH,
    distortionRatio: 1,
    hasDistortionWarning: false,
  };
}

export function getResolutionDimensions(
  canvasWidth: number,
  canvasHeight: number,
  preset: ResolutionPreset
): { width: number; height: number } {
  const aspect = canvasWidth > 0 && canvasHeight > 0 ? canvasWidth / canvasHeight : 0.5;
  const targetHeight = preset === '4K' ? 2400 : preset === '2K' ? 1600 : 1024;
  const width = Math.max(256, Math.round(targetHeight * aspect));
  return { width, height: targetHeight };
}

export interface CombinationPair {
  deviceId: string;
  artworkId: string;
}

export function buildCombinationPairs(
  mode: CombinationMode,
  selectedDeviceIds: string[],
  selectedArtworkIds: string[],
  customMappings: CustomMappingPair[]
): CombinationPair[] {
  if (mode === 'custom') {
    return customMappings
      .filter((m) => m.deviceId && m.artworkId)
      .map((m) => ({ deviceId: m.deviceId, artworkId: m.artworkId }));
  }

  if (selectedDeviceIds.length === 0 || selectedArtworkIds.length === 0) {
    return [];
  }

  if (mode === 'single') {
    return [{ deviceId: selectedDeviceIds[0], artworkId: selectedArtworkIds[0] }];
  }

  if (mode === 'one_to_many') {
    const artworkId = selectedArtworkIds[0];
    return selectedDeviceIds.map((deviceId) => ({ deviceId, artworkId }));
  }

  if (mode === 'many_to_one') {
    const deviceId = selectedDeviceIds[0];
    return selectedArtworkIds.map((artworkId) => ({ deviceId, artworkId }));
  }

  // full_matrix
  const pairs: CombinationPair[] = [];
  for (const deviceId of selectedDeviceIds) {
    for (const artworkId of selectedArtworkIds) {
      pairs.push({ deviceId, artworkId });
    }
  }
  return pairs;
}

export function sanitizeFilenameSegment(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase() || 'item';
}

export function buildOutputFilename(
  brand: string,
  model: string,
  artworkName: string,
  format: 'png' | 'jpg',
  pattern = '{brand}/{model}/{model}_{artwork}'
): string {
  const safeBrand = sanitizeFilenameSegment(brand);
  const safeModel = sanitizeFilenameSegment(model);
  const safeArt = sanitizeFilenameSegment(artworkName.replace(/\.[^.]+$/, ''));
  const stem = pattern
    .replace(/\{brand\}/g, safeBrand)
    .replace(/\{model\}/g, safeModel)
    .replace(/\{artwork\}/g, safeArt);
  return `${stem}.${format}`;
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export function validateDeviceProfile(profile: Partial<DeviceProfile>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!profile.brand?.trim()) issues.push({ field: 'brand', message: 'Brand is required.' });
  if (!profile.model?.trim()) issues.push({ field: 'model', message: 'Model name is required.' });
  if (!profile.canvas || profile.canvas.width < 100 || profile.canvas.height < 100) {
    issues.push({ field: 'canvas', message: 'Canvas dimensions must be at least 100×100 px.' });
  }
  if (!profile.body) {
    issues.push({ field: 'body', message: 'Body contour coordinates are required.' });
  } else {
    if (profile.body.width <= 0.05 || profile.body.height <= 0.05) {
      issues.push({ field: 'body', message: 'Body width and height must exceed 0.05 normalized.' });
    }
    if (
      profile.body.x < 0 ||
      profile.body.y < 0 ||
      profile.body.x + profile.body.width > 1.001 ||
      profile.body.y + profile.body.height > 1.001
    ) {
      issues.push({ field: 'body', message: 'Body rectangle must remain within 0..1 bounds.' });
    }
  }
  for (const cutout of profile.cutouts ?? []) {
    if (cutout.type === 'polygon' && (!cutout.points || cutout.points.length < 3)) {
      issues.push({
        field: `cutout:${cutout.name}`,
        message: `Polygon "${cutout.name}" needs at least 3 vertices.`,
      });
    }
  }
  return issues;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getDeviceDisplayName(device: DeviceProfile): string {
  return [device.brand, device.model, device.variant].filter(Boolean).join(' ').trim();
}

export function canExportFinal(device: DeviceProfile, allowUnvalidatedPreview: boolean): boolean {
  return device.validated || allowUnvalidatedPreview;
}

export function filterArtworks(
  artworks: ArtworkItem[],
  query: string,
  category: string
): ArtworkItem[] {
  const q = query.trim().toLowerCase();
  return artworks.filter((art) => {
    const matchesCategory = category === 'All' || art.category === category;
    if (!matchesCategory) return false;
    if (!q) return true;
    return (
      art.name.toLowerCase().includes(q) ||
      art.filename.toLowerCase().includes(q) ||
      art.category.toLowerCase().includes(q) ||
      art.tags.some((t) => t.toLowerCase().includes(q))
    );
  });
}

export const WORKER_MODEL_SPECS = [
  {
    id: 'sd35_medium' as const,
    label: 'Stable Diffusion 3.5 Medium',
    repoId: 'stabilityai/stable-diffusion-3.5-medium',
    license: 'Stability AI Community (Free < $1M rev)',
    defaultSteps: 24,
    defaultGuidance: 4.5,
    minVramGb: 10,
    recommendedRamGb: 32,
    recommendedStrategy: 'int4_ov' as const,
    arcNote:
      'Standard FP16 exceeds 4 GB VRAM. Use OpenVINO INT4 or sequential CPU offload + tiled VAE across your 32 GB RAM.',
  },
  {
    id: 'flux1_schnell' as const,
    label: 'FLUX.1 [schnell]',
    repoId: 'black-forest-labs/FLUX.1-schnell',
    license: 'Apache 2.0 (Open)',
    defaultSteps: 4,
    defaultGuidance: 0.0,
    minVramGb: 12,
    recommendedRamGb: 32,
    recommendedStrategy: 'gguf_q4' as const,
    arcNote:
      'Best choice for Intel Arc A350M (4 GB VRAM): 4-step distilled. Run quantized GGUF Q4_K_S (stable-diffusion.cpp) or OpenVINO INT4 in 32 GB RAM.',
  },
  {
    id: 'flux1_dev' as const,
    label: 'FLUX.1 [dev]',
    repoId: 'black-forest-labs/FLUX.1-dev',
    license: 'Non-Commercial (Gated HF Token)',
    defaultSteps: 20,
    defaultGuidance: 3.5,
    minVramGb: 16,
    recommendedRamGb: 32,
    recommendedStrategy: 'gguf_q4' as const,
    arcNote:
      'Highest detail, slowest on 4 GB VRAM. Requires GGUF Q4 or NF4/INT4 quantization with full CPU offload into 32 GB RAM and tiled VAE.',
  },
];

export function evaluateWorkerModelFit(
  modelId: 'sd35_medium' | 'flux1_schnell' | 'flux1_dev',
  vramGb: number,
  ramGb: number
): { requiresQuantization: boolean; fitsWithOffload: boolean; modeLabel: string } {
  const spec = WORKER_MODEL_SPECS.find((m) => m.id === modelId);
  if (!spec) {
    return { requiresQuantization: true, fitsWithOffload: false, modeLabel: 'Unknown' };
  }
  const requiresQuantization = vramGb < spec.minVramGb;
  const fitsWithOffload = ramGb >= spec.recommendedRamGb || vramGb >= spec.minVramGb;
  const modeLabel = !requiresQuantization
    ? 'Native GPU FP16/BF16'
    : fitsWithOffload
      ? spec.recommendedStrategy === 'gguf_q4'
        ? 'GGUF Q4 + 32 GB RAM Offload'
        : 'OpenVINO INT4 + RAM Offload'
      : 'Insufficient Memory';
  return { requiresQuantization, fitsWithOffload, modeLabel };
}
