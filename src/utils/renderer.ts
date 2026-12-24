import type {
  DeviceCutout,
  DeviceProfile,
  RenderOptions,
} from '../types/studio';
import {
  computeArtworkRect,
  getResolutionDimensions,
} from './geometry';

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  if (!src) {
    return Promise.reject(new Error('Image source is empty.'));
  }
  const cached = imageCache.get(src);
  if (cached) return cached;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(src);
      reject(new Error('Failed to load image asset.'));
    };
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

export function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function traceCutoutPath(
  ctx: CanvasRenderingContext2D,
  cutout: DeviceCutout,
  width: number,
  height: number
): void {
  if (cutout.type === 'circle') {
    const cx = cutout.x * width;
    const cy = cutout.y * height;
    const r = (cutout.radius ?? 0.035) * width;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }

  if (cutout.type === 'rounded_rect') {
    const rx = cutout.x * width;
    const ry = cutout.y * height;
    const rw = (cutout.width ?? 0.25) * width;
    const rh = (cutout.height ?? 0.16) * height;
    const rr = (cutout.cornerRadius ?? 0.04) * width;
    traceRoundedRect(ctx, rx, ry, rw, rh, rr);
    return;
  }

  const pts = cutout.points ?? [];
  if (pts.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x * width, pts[0].y * height);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i].x * width, pts[i].y * height);
    }
    ctx.closePath();
  }
}

export interface RenderedMockupOutput {
  dataUrl: string;
  width: number;
  height: number;
  hasDistortionWarning: boolean;
  distortionRatio: number;
}

/**
 * Deterministic Flat 2D Mockup Engine.
 * 1. Paints clean studio background.
 * 2. Draws the smartphone reference photo clipped to normalized body contour.
 * 3. Renders the Garskin artwork into an offscreen buffer clipped to the exact body contour.
 * 4. Punches out every camera, flash, sensor, lidar, and polygon cutout using destination-out
 *    so hardware lenses beneath remain completely visible and unobstructed.
 * 5. Composites the vinyl skin layer over the device reference.
 */
export async function renderFlat2DMockup(
  device: DeviceProfile,
  artworkUrl: string,
  options: RenderOptions,
  overrideDeviceRefUrl?: string
): Promise<RenderedMockupOutput> {
  const { width, height } = getResolutionDimensions(
    device.canvas.width,
    device.canvas.height,
    options.resolution
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D rendering context.');
  }

  // 1. Studio background
  if (options.backgroundPreset === 'image' && options.backgroundImageUrl) {
    try {
      const bgImg = await loadImage(options.backgroundImageUrl);
      const rect = computeArtworkRect(bgImg.naturalWidth, bgImg.naturalHeight, 0, 0, width, height, 'fill');
      ctx.drawImage(bgImg, rect.x, rect.y, rect.width, rect.height);
    } catch {
      ctx.fillStyle = '#f5f6f8';
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    ctx.fillStyle =
      options.backgroundPreset === 'light_gray'
        ? '#f2f3f5'
        : options.backgroundPreset === 'custom'
          ? options.backgroundColor || '#ffffff'
          : '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  const bx = device.body.x * width;
  const by = device.body.y * height;
  const bw = device.body.width * width;
  const bh = device.body.height * height;
  const br = device.body.cornerRadius * width;

  // Very subtle flat grounding rim so light skins separate from white catalog canvas
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
  ctx.shadowBlur = Math.round(width * 0.022);
  ctx.shadowOffsetY = Math.round(width * 0.008);
  traceRoundedRect(ctx, bx, by, bw, bh, br);
  ctx.fillStyle = device.bodyColorHex || '#27272a';
  ctx.fill();
  ctx.restore();

  // 2. Draw smartphone reference clipped to body contour
  const refUrl = overrideDeviceRefUrl || device.referenceImageUrl;
  let refImg: HTMLImageElement | null = null;
  if (refUrl) {
    try {
      refImg = await loadImage(refUrl);
    } catch {
      refImg = null;
    }
  }

  ctx.save();
  traceRoundedRect(ctx, bx, by, bw, bh, br);
  ctx.clip();
  if (refImg) {
    ctx.drawImage(refImg, 0, 0, width, height);
  } else {
    ctx.fillStyle = device.bodyColorHex || '#2d3138';
    ctx.fillRect(bx, by, bw, bh);
  }
  ctx.restore();

  // 3. Build vinyl artwork layer with exact contour + cutout punch-outs
  const skinCanvas = document.createElement('canvas');
  skinCanvas.width = width;
  skinCanvas.height = height;
  const sctx = skinCanvas.getContext('2d');
  if (!sctx) {
    throw new Error('Could not initialize skin mask canvas.');
  }

  const artImg = await loadImage(artworkUrl);
  const drawRect = computeArtworkRect(
    artImg.naturalWidth || 1000,
    artImg.naturalHeight || 2000,
    bx,
    by,
    bw,
    bh,
    options.fitMode,
    options.artworkScale,
    options.artworkOffsetX,
    options.artworkOffsetY
  );

  sctx.save();
  traceRoundedRect(sctx, bx, by, bw, bh, br);
  sctx.clip();
  sctx.globalAlpha = Math.max(0.1, Math.min(1, options.artworkOpacity));
  sctx.drawImage(artImg, drawRect.x, drawRect.y, drawRect.width, drawRect.height);
  sctx.restore();

  // Realistic vinyl surface finish + subtle physical edge contour shading
  sctx.save();
  sctx.globalCompositeOperation = 'source-atop';
  const finish = options.vinylFinish ?? 'satin';
  const sheen = sctx.createLinearGradient(bx, by, bx + bw, by + bh);
  if (finish === 'glossy') {
    sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
    sheen.addColorStop(0.28, 'rgba(255,255,255,0.06)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(0.85, 'rgba(0,0,0,0.06)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.16)');
  } else if (finish === 'matte') {
    sheen.addColorStop(0, 'rgba(255,255,255,0.05)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.05)');
  } else {
    // Satin (balanced catalog finish)
    sheen.addColorStop(0, 'rgba(255,255,255,0.11)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.10)');
  }
  sctx.fillStyle = sheen;
  sctx.fillRect(bx, by, bw, bh);

  // Subtle side-frame depth shading so phone back curves cleanly like a real photo
  const edgeGrad = sctx.createLinearGradient(bx, by, bx + bw, by);
  edgeGrad.addColorStop(0, 'rgba(0,0,0,0.20)');
  edgeGrad.addColorStop(0.05, 'rgba(0,0,0,0.03)');
  edgeGrad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  edgeGrad.addColorStop(0.95, 'rgba(0,0,0,0.03)');
  edgeGrad.addColorStop(1, 'rgba(0,0,0,0.20)');
  sctx.fillStyle = edgeGrad;
  sctx.fillRect(bx, by, bw, bh);
  sctx.restore();

  // 4. Punch out camera, flash, sensor, and polygon cutouts
  // In 'per_lens' mode (matching Seedream 5.5 workflow), artwork wraps through the
  // camera island glass area while ONLY individual lenses, flash, and sensors are cut out!
  const cutoutMode = options.cutoutMode ?? 'per_lens';
  if (options.preserveRefInCutouts) {
    sctx.save();
    sctx.globalCompositeOperation = 'destination-out';
    for (const cutout of device.cutouts) {
      if (cutoutMode === 'per_lens' && cutout.purpose === 'camera_module') {
        continue;
      }
      traceCutoutPath(sctx, cutout, width, height);
      sctx.fillStyle = '#000000';
      sctx.fill();
    }
    sctx.restore();
  }

  // 5. Composite vinyl skin onto final catalog canvas
  ctx.drawImage(skinCanvas, 0, 0);

  // 5b. Render subtle translucent glass rim around camera_module in 'per_lens' mode
  // plus crisp metallic lens rings so lenses appear physically mounted on top of the vinyl skin
  if (cutoutMode === 'per_lens') {
    for (const cutout of device.cutouts) {
      if (cutout.purpose !== 'camera_module') continue;
      ctx.save();
      traceCutoutPath(ctx, cutout, width, height);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = Math.max(1.8, width * 0.003);
      ctx.stroke();

      // Subtle outer drop border for raised camera glass illusion
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = Math.max(1, width * 0.0018);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Subtle hairline cutout edge finish + body outline
  if (options.showBodyOutline) {
    ctx.save();
    traceRoundedRect(ctx, bx, by, bw, bh, br);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.30)';
    ctx.lineWidth = Math.max(2, width * 0.0035);
    ctx.stroke();

    // Inner micro-bezel highlight
    traceRoundedRect(ctx, bx + width * 0.004, by + width * 0.004, bw - width * 0.008, bh - width * 0.008, Math.max(4, br - width * 0.004));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = Math.max(1, width * 0.0015);
    ctx.stroke();

    for (const cutout of device.cutouts) {
      if (cutoutMode === 'per_lens' && cutout.purpose === 'camera_module') continue;
      traceCutoutPath(ctx, cutout, width, height);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.40)';
      ctx.lineWidth = Math.max(1.2, width * 0.0022);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Optional calibration mask overlay for inspection
  if (options.showMaskOverlay) {
    ctx.save();
    traceRoundedRect(ctx, bx, by, bw, bh, br);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = Math.max(2, width * 0.004);
    ctx.setLineDash([width * 0.012, width * 0.008]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (device.safeArea) {
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = Math.max(1.5, width * 0.0025);
      ctx.strokeRect(
        device.safeArea.x * width,
        device.safeArea.y * height,
        device.safeArea.width * width,
        device.safeArea.height * height
      );
    }

    for (const cutout of device.cutouts) {
      traceCutoutPath(ctx, cutout, width, height);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
      ctx.fill();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = Math.max(2, width * 0.003);
      ctx.stroke();
    }
    ctx.restore();
  }

  const mime = options.format === 'jpg' ? 'image/jpeg' : 'image/png';
  const quality = options.format === 'jpg' ? Math.max(0.5, Math.min(1, options.jpgQuality)) : undefined;
  const dataUrl = canvas.toDataURL(mime, quality);

  return {
    dataUrl,
    width,
    height,
    hasDistortionWarning: drawRect.hasDistortionWarning,
    distortionRatio: drawRect.distortionRatio,
  };
}

/**
 * Pure local browser heuristic candidate detector for body boundary
 * (samples luminance against corners to estimate bounding box).
 * Always presented strictly as an editable candidate—never guaranteed accurate.
 */
export async function detectBodyCandidateLocally(
  imageUrl: string
): Promise<{ x: number; y: number; width: number; height: number; note: string }> {
  const img = await loadImage(imageUrl);
  const w = 160;
  const h = Math.max(160, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { x: 0.14, y: 0.08, width: 0.72, height: 0.84, note: 'Fallback candidate bounds.' };
  }
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  // Sample corner background average
  const sample = (px: number, py: number) => {
    const i = (py * w + px) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const corners = [sample(2, 2), sample(w - 3, 2), sample(2, h - 3), sample(w - 3, h - 3)];
  const bg = corners.reduce((acc, c) => [acc[0] + c[0] / 4, acc[1] + c[1] / 4, acc[2] + c[2] / 4], [0, 0, 0]);

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  let found = 0;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const dist =
        Math.abs(data[i] - bg[0]) +
        Math.abs(data[i + 1] - bg[1]) +
        Math.abs(data[i + 2] - bg[2]);
      if (dist > 45) {
        found += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (found < w * h * 0.05 || maxX <= minX || maxY <= minY) {
    return {
      x: 0.14,
      y: 0.08,
      width: 0.72,
      height: 0.84,
      note: 'Low foreground contrast; suggested default guide. Adjust handles manually.',
    };
  }

  return {
    x: Math.round((minX / w) * 1000) / 1000,
    y: Math.round((minY / h) * 1000) / 1000,
    width: Math.round(((maxX - minX) / w) * 1000) / 1000,
    height: Math.round(((maxY - minY) / h) * 1000) / 1000,
    note: 'Local contrast contour candidate detected. Review and correct before validating.',
  };
}
