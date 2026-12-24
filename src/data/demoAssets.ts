import type {
  AppSettings,
  ArtworkItem,
  DeviceBrand,
  DeviceCutout,
  DeviceProfile,
  ImageReferenceItem,
} from '../types/studio';

export const ALL_BRANDS: DeviceBrand[] = [
  'Apple',
  'Samsung',
  'Xiaomi',
  'Redmi',
  'POCO',
  'OPPO',
  'Vivo',
  'Realme',
  'Google Pixel',
  'OnePlus',
  'Other',
];

export const ARTWORK_CATEGORIES = [
  'All',
  'Japanese',
  'Minimal',
  'Geometric',
  'Carbon & Texture',
  'Botanical',
  'Abstract',
  'Custom',
];

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

/**
 * Generates a clean flat 2D straight rear-view DEMO smartphone reference SVG
 * whose lenses, flash, and sensors align EXACTLY with its normalized profile
 * coordinates so deterministic masking can be verified immediately out of the box.
 */
export function buildDemoReferenceSvg(profile: {
  canvasW: number;
  canvasH: number;
  body: { x: number; y: number; width: number; height: number; cornerRadius: number };
  bodyColor: string;
  frameColor: string;
  cutouts: DeviceCutout[];
  subtleLabel: string;
}): string {
  const { canvasW, canvasH, body, bodyColor, frameColor, cutouts, subtleLabel } = profile;
  const bx = body.x * canvasW;
  const by = body.y * canvasH;
  const bw = body.width * canvasW;
  const bh = body.height * canvasH;
  const br = body.cornerRadius * canvasW;

  const cutoutMarkup = cutouts
    .map((c) => {
      if (c.type === 'rounded_rect') {
        const rx = c.x * canvasW;
        const ry = c.y * canvasH;
        const rw = (c.width ?? 0.25) * canvasW;
        const rh = (c.height ?? 0.16) * canvasH;
        const rr = (c.cornerRadius ?? 0.04) * canvasW;
        return `
          <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="${rr}" fill="#1b1c20" stroke="#3f4148" stroke-width="4" />
          <rect x="${rx + 5}" y="${ry + 5}" width="${rw - 10}" height="${rh - 10}" rx="${Math.max(4, rr - 4)}" fill="url(#islandGrad)" />
        `;
      }
      if (c.type === 'polygon' && c.points && c.points.length >= 3) {
        const pts = c.points.map((p) => `${p.x * canvasW},${p.y * canvasH}`).join(' ');
        return `<polygon points="${pts}" fill="#1b1c20" stroke="#3f4148" stroke-width="4" />`;
      }
      const cx = c.x * canvasW;
      const cy = c.y * canvasH;
      const r = (c.radius ?? 0.035) * canvasW;

      if (c.purpose === 'flash') {
        return `
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="#2b2d33" stroke="#52555e" stroke-width="3" />
          <circle cx="${cx}" cy="${cy}" r="${r * 0.72}" fill="#f5e6c4" />
          <circle cx="${cx}" cy="${cy}" r="${r * 0.45}" fill="#fff8e3" />
        `;
      }
      if (c.purpose === 'sensor' || c.purpose === 'lidar') {
        return `
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="#141518" stroke="#3e4149" stroke-width="3" />
          <circle cx="${cx}" cy="${cy}" r="${r * 0.55}" fill="#232938" />
        `;
      }
      // Realistic flat 2D camera lens
      return `
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="#121316" stroke="#4c4f57" stroke-width="5" />
        <circle cx="${cx}" cy="${cy}" r="${r * 0.8}" fill="#1c1e24" stroke="#2d3038" stroke-width="2" />
        <circle cx="${cx}" cy="${cy}" r="${r * 0.56}" fill="#0a0c10" />
        <circle cx="${cx}" cy="${cy}" r="${r * 0.42}" fill="url(#lensGrad)" />
        <circle cx="${cx}" cy="${cy}" r="${r * 0.22}" fill="#05070c" />
        <circle cx="${cx - r * 0.16}" cy="${cy - r * 0.18}" r="${r * 0.1}" fill="#ffffff" opacity="0.48" />
        <circle cx="${cx + r * 0.14}" cy="${cy + r * 0.14}" r="${r * 0.055}" fill="#7db4ff" opacity="0.45" />
      `;
    })
    .join('\n');

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
  <defs>
    <linearGradient id="bodyGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bodyColor}" />
      <stop offset="55%" stop-color="${frameColor}" />
      <stop offset="100%" stop-color="${bodyColor}" />
    </linearGradient>
    <linearGradient id="islandGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2c2e35" />
      <stop offset="50%" stop-color="#191a1f" />
      <stop offset="100%" stop-color="#26282f" />
    </linearGradient>
    <radialGradient id="lensGrad" cx="38%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#2a3c63" />
      <stop offset="50%" stop-color="#0d1322" />
      <stop offset="100%" stop-color="#05060a" />
    </radialGradient>
  </defs>
  <rect width="${canvasW}" height="${canvasH}" fill="#ffffff" />
  <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${br}" fill="url(#bodyGrad)" stroke="#5b5e66" stroke-width="5" />
  <rect x="${bx + 6}" y="${by + 6}" width="${bw - 12}" height="${bh - 12}" rx="${Math.max(6, br - 6)}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2" />
  ${cutoutMarkup}
  <text x="${bx + bw / 2}" y="${by + bh * 0.88}" font-family="system-ui, sans-serif" font-size="20" fill="rgba(255,255,255,0.28)" text-anchor="middle" letter-spacing="3">${subtleLabel}</text>
</svg>`;
  return svgToDataUrl(svg);
}

const DEMO_DEVICES_BASE: Array<Omit<DeviceProfile, 'referenceImageUrl'>> = [
  {
    id: 'demo-iphone-triple',
    brand: 'Apple',
    series: 'iPhone Demo',
    model: 'DEMO Triple-Lens Pro',
    variant: 'Square Island',
    canvas: { width: 1000, height: 2000 },
    body: { x: 0.14, y: 0.08, width: 0.72, height: 0.84, cornerRadius: 0.105 },
    safeArea: { x: 0.18, y: 0.34, width: 0.64, height: 0.54 },
    bodyColorHex: '#3f4248',
    cutouts: [
      {
        id: 'ip-mod',
        name: 'camera_module',
        type: 'rounded_rect',
        purpose: 'camera_module',
        x: 0.18,
        y: 0.105,
        width: 0.32,
        height: 0.165,
        cornerRadius: 0.065,
        preserveReference: true,
      },
      { id: 'ip-c1', name: 'camera_top', type: 'circle', purpose: 'camera', x: 0.255, y: 0.145, radius: 0.056, preserveReference: true },
      { id: 'ip-c2', name: 'camera_bottom', type: 'circle', purpose: 'camera', x: 0.255, y: 0.228, radius: 0.056, preserveReference: true },
      { id: 'ip-c3', name: 'camera_mid', type: 'circle', purpose: 'camera', x: 0.415, y: 0.186, radius: 0.056, preserveReference: true },
      { id: 'ip-fl', name: 'flash', type: 'circle', purpose: 'flash', x: 0.415, y: 0.129, radius: 0.022, preserveReference: true },
      { id: 'ip-ld', name: 'lidar_sensor', type: 'circle', purpose: 'lidar', x: 0.415, y: 0.244, radius: 0.022, preserveReference: true },
    ],
    referenceImageName: 'demo_iphone_triple_ref.svg',
    validated: false,
    isDemo: true,
    version: 1,
    notes: 'DEMO template only. Calibrate against your actual reference photo before final export.',
    updatedAt: '2026-12-24T09:00:00Z',
    calibrationHistory: [
      { version: 1, timestamp: '2026-12-24T09:00:00Z', note: 'Initial DEMO template generated locally', validated: false },
    ],
  },
  {
    id: 'demo-samsung-vertical',
    brand: 'Samsung',
    series: 'Galaxy S Demo',
    model: 'DEMO Ultra Vertical',
    variant: 'Individual Rings',
    canvas: { width: 1000, height: 2000 },
    body: { x: 0.14, y: 0.075, width: 0.72, height: 0.85, cornerRadius: 0.032 },
    safeArea: { x: 0.18, y: 0.34, width: 0.64, height: 0.54 },
    bodyColorHex: '#2f333a',
    cutouts: [
      { id: 'ss-c1', name: 'camera_1', type: 'circle', purpose: 'camera', x: 0.255, y: 0.145, radius: 0.052, preserveReference: true },
      { id: 'ss-c2', name: 'camera_2', type: 'circle', purpose: 'camera', x: 0.255, y: 0.215, radius: 0.052, preserveReference: true },
      { id: 'ss-c3', name: 'camera_3', type: 'circle', purpose: 'camera', x: 0.255, y: 0.285, radius: 0.052, preserveReference: true },
      { id: 'ss-s1', name: 'sensor_top', type: 'circle', purpose: 'sensor', x: 0.395, y: 0.145, radius: 0.032, preserveReference: true },
      { id: 'ss-fl', name: 'flash', type: 'circle', purpose: 'flash', x: 0.395, y: 0.205, radius: 0.019, preserveReference: true },
      { id: 'ss-s2', name: 'tele_aux', type: 'circle', purpose: 'camera', x: 0.395, y: 0.275, radius: 0.036, preserveReference: true },
    ],
    referenceImageName: 'demo_samsung_vertical_ref.svg',
    validated: false,
    isDemo: true,
    version: 1,
    notes: 'DEMO template only. Verify ring centers and diameters against real rear-view reference.',
    updatedAt: '2026-12-24T09:00:00Z',
    calibrationHistory: [
      { version: 1, timestamp: '2026-12-24T09:00:00Z', note: 'Initial DEMO template generated locally', validated: false },
    ],
  },
  {
    id: 'demo-vivo-circular',
    brand: 'Vivo',
    series: 'X Series Demo',
    model: 'DEMO Cinema Ring',
    variant: 'Center Island',
    canvas: { width: 1000, height: 2000 },
    body: { x: 0.145, y: 0.08, width: 0.71, height: 0.84, cornerRadius: 0.085 },
    safeArea: { x: 0.18, y: 0.36, width: 0.64, height: 0.52 },
    bodyColorHex: '#353942',
    cutouts: [
      { id: 'vv-ring', name: 'camera_ring', type: 'circle', purpose: 'camera_module', x: 0.5, y: 0.215, radius: 0.215, preserveReference: true },
      { id: 'vv-c1', name: 'main_cam', type: 'circle', purpose: 'camera', x: 0.425, y: 0.185, radius: 0.048, preserveReference: true },
      { id: 'vv-c2', name: 'ultra_cam', type: 'circle', purpose: 'camera', x: 0.575, y: 0.185, radius: 0.048, preserveReference: true },
      { id: 'vv-c3', name: 'portrait_cam', type: 'circle', purpose: 'camera', x: 0.425, y: 0.248, radius: 0.048, preserveReference: true },
      { id: 'vv-c4', name: 'periscope_cam', type: 'circle', purpose: 'camera', x: 0.575, y: 0.248, radius: 0.048, preserveReference: true },
      { id: 'vv-fl', name: 'aura_flash', type: 'circle', purpose: 'flash', x: 0.735, y: 0.132, radius: 0.025, preserveReference: true },
    ],
    referenceImageName: 'demo_vivo_circular_ref.svg',
    validated: false,
    isDemo: true,
    version: 1,
    notes: 'DEMO circular camera island template. Not calibrated to a retail SKU.',
    updatedAt: '2026-12-24T09:00:00Z',
    calibrationHistory: [
      { version: 1, timestamp: '2026-12-24T09:00:00Z', note: 'Initial DEMO template generated locally', validated: false },
    ],
  },
  {
    id: 'demo-pixel-visor',
    brand: 'Google Pixel',
    series: 'Pixel Demo',
    model: 'DEMO Bar Visor',
    variant: 'Horizontal Pill',
    canvas: { width: 1000, height: 2000 },
    body: { x: 0.14, y: 0.085, width: 0.72, height: 0.83, cornerRadius: 0.09 },
    safeArea: { x: 0.18, y: 0.28, width: 0.64, height: 0.58 },
    bodyColorHex: '#3c4045',
    cutouts: [
      {
        id: 'px-bar',
        name: 'visor_module',
        type: 'rounded_rect',
        purpose: 'camera_module',
        x: 0.21,
        y: 0.15,
        width: 0.58,
        height: 0.082,
        cornerRadius: 0.07,
        preserveReference: true,
      },
      { id: 'px-c1', name: 'wide_lens', type: 'circle', purpose: 'camera', x: 0.32, y: 0.191, radius: 0.044, preserveReference: true },
      { id: 'px-c2', name: 'ultra_lens', type: 'circle', purpose: 'camera', x: 0.45, y: 0.191, radius: 0.044, preserveReference: true },
      { id: 'px-c3', name: 'tele_lens', type: 'circle', purpose: 'camera', x: 0.58, y: 0.191, radius: 0.044, preserveReference: true },
      { id: 'px-fl', name: 'flash', type: 'circle', purpose: 'flash', x: 0.71, y: 0.178, radius: 0.018, preserveReference: true },
      { id: 'px-s1', name: 'temp_sensor', type: 'circle', purpose: 'sensor', x: 0.71, y: 0.205, radius: 0.014, preserveReference: true },
    ],
    referenceImageName: 'demo_pixel_visor_ref.svg',
    validated: false,
    isDemo: true,
    version: 1,
    notes: 'DEMO horizontal visor template.',
    updatedAt: '2026-12-24T09:00:00Z',
    calibrationHistory: [
      { version: 1, timestamp: '2026-12-24T09:00:00Z', note: 'Initial DEMO template generated locally', validated: false },
    ],
  },
  {
    id: 'demo-xiaomi-quad',
    brand: 'Xiaomi',
    series: 'Redmi / Xiaomi Demo',
    model: 'DEMO Quad Island',
    variant: 'Rounded Corner Module',
    canvas: { width: 1000, height: 2000 },
    body: { x: 0.145, y: 0.08, width: 0.71, height: 0.84, cornerRadius: 0.068 },
    safeArea: { x: 0.18, y: 0.34, width: 0.64, height: 0.54 },
    bodyColorHex: '#2c3037',
    cutouts: [
      {
        id: 'xm-mod',
        name: 'camera_module',
        type: 'rounded_rect',
        purpose: 'camera_module',
        x: 0.185,
        y: 0.11,
        width: 0.29,
        height: 0.17,
        cornerRadius: 0.048,
        preserveReference: true,
      },
      { id: 'xm-c1', name: 'main_cam', type: 'circle', purpose: 'camera', x: 0.265, y: 0.155, radius: 0.052, preserveReference: true },
      { id: 'xm-c2', name: 'ultra_cam', type: 'circle', purpose: 'camera', x: 0.265, y: 0.235, radius: 0.052, preserveReference: true },
      { id: 'xm-c3', name: 'macro_cam', type: 'circle', purpose: 'camera', x: 0.405, y: 0.155, radius: 0.036, preserveReference: true },
      { id: 'xm-fl', name: 'flash', type: 'circle', purpose: 'flash', x: 0.405, y: 0.235, radius: 0.022, preserveReference: true },
    ],
    referenceImageName: 'demo_xiaomi_quad_ref.svg',
    validated: false,
    isDemo: true,
    version: 1,
    notes: 'DEMO rectangular island template for Xiaomi/Redmi/POCO testing.',
    updatedAt: '2026-12-24T09:00:00Z',
    calibrationHistory: [
      { version: 1, timestamp: '2026-12-24T09:00:00Z', note: 'Initial DEMO template generated locally', validated: false },
    ],
  },
];

export const INITIAL_DEVICES: DeviceProfile[] = DEMO_DEVICES_BASE.map((d) => ({
  ...d,
  referenceImageUrl: buildDemoReferenceSvg({
    canvasW: d.canvas.width,
    canvasH: d.canvas.height,
    body: d.body,
    bodyColor: d.bodyColorHex ?? '#3c3f46',
    frameColor: '#25272d',
    cutouts: d.cutouts,
    subtleLabel: 'DEMO TEMPLATE',
  }),
}));

const ART_CRIMSON_SUN = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="2000" viewBox="0 0 1000 2000">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f2e6cf"/>
      <stop offset="55%" stop-color="#e8d6b8"/>
      <stop offset="100%" stop-color="#cbb292"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#d63b2f"/>
      <stop offset="100%" stop-color="#9e1e18"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="2000" fill="url(#bg)"/>
  <circle cx="540" cy="780" r="320" fill="url(#sun)"/>
  <g fill="#1c1f26">
    <path d="M0,1260 Q180,1150 370,1260 T760,1240 T1000,1180 L1000,2000 L0,2000 Z"/>
  </g>
  <g fill="#2e3b4e">
    <path d="M0,1360 Q250,1230 500,1390 T1000,1320 L1000,2000 L0,2000 Z"/>
  </g>
  <g fill="#c9362b">
    <path d="M0,1520 Q200,1410 460,1540 T1000,1470 L1000,2000 L0,2000 Z" opacity="0.88"/>
  </g>
  <g fill="#15171c">
    <path d="M0,1670 Q280,1550 560,1690 T1000,1620 L1000,2000 L0,2000 Z"/>
  </g>
  <g fill="none" stroke="#f2e6cf" stroke-width="10" opacity="0.72">
    <path d="M80,1740 Q260,1660 440,1740 T820,1720"/>
    <path d="M120,1820 Q300,1750 490,1820 T880,1800"/>
    <path d="M60,1900 Q240,1830 430,1900 T850,1880"/>
  </g>
  <rect x="740" y="1380" width="96" height="220" rx="8" fill="#a8261d"/>
  <circle cx="788" cy="1440" r="18" fill="#f2e6cf" opacity="0.85"/>
  <rect x="766" y="1485" width="44" height="84" rx="4" fill="#f2e6cf" opacity="0.85"/>
</svg>`);

const ART_TOPO_SLATE = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="2000" viewBox="0 0 1000 2000">
  <rect width="1000" height="2000" fill="#17191e"/>
  <g fill="none" stroke="#3c424f" stroke-width="4.5">
    ${Array.from({ length: 24 }, (_, i) => {
      const y = 80 + i * 82;
      const amp = 90 + (i % 4) * 38;
      return `<path d="M-40,${y} C220,${y - amp} 420,${y + amp} 680,${y - amp * 0.6} C820,${y - amp * 0.8} 940,${y + 40} 1050,${y - 20}"/>`;
    }).join('')}
  </g>
  <g fill="none" stroke="#2563eb" stroke-width="3.5" opacity="0.72">
    <path d="M-40,980 C220,820 420,1150 680,910 C820,820 940,1040 1050,940"/>
    <path d="M-40,1220 C220,1060 420,1390 680,1150 C820,1060 940,1280 1050,1180"/>
  </g>
</svg>`);

const ART_COBALT_WAVE = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="2000" viewBox="0 0 1000 2000">
  <defs>
    <linearGradient id="cb" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="50%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="2000" fill="url(#cb)"/>
  <circle cx="500" cy="860" r="360" fill="none" stroke="#e0f2fe" stroke-width="3" opacity="0.35"/>
  <circle cx="500" cy="860" r="280" fill="none" stroke="#e0f2fe" stroke-width="2" opacity="0.5"/>
  <path d="M0,1160 Q250,980 500,1160 T1000,1160 L1000,2000 L0,2000 Z" fill="#0b132b" opacity="0.78"/>
  <path d="M0,1380 Q250,1200 500,1380 T1000,1380 L1000,2000 L0,2000 Z" fill="#1e3a8a" opacity="0.72"/>
  <path d="M0,1590 Q250,1450 500,1590 T1000,1590 L1000,2000 L0,2000 Z" fill="#e0f2fe" opacity="0.92"/>
  <path d="M0,1740 Q250,1620 500,1740 T1000,1740 L1000,2000 L0,2000 Z" fill="#0f172a"/>
</svg>`);

const ART_BAUHAUS = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="2000" viewBox="0 0 1000 2000">
  <rect width="1000" height="2000" fill="#f3f1eb"/>
  <rect x="0" y="0" width="500" height="900" fill="#1a1a1d"/>
  <circle cx="500" cy="900" r="290" fill="#2563eb"/>
  <rect x="500" y="900" width="500" height="500" fill="#d97706"/>
  <path d="M0,1400 L500,1400 L500,1900 A500,500 0 0,1 0,1400 Z" fill="#dc2626"/>
  <circle cx="250" cy="1150" r="140" fill="#f3f1eb"/>
  <rect x="610" y="1520" width="280" height="280" fill="#1a1a1d"/>
  <rect x="610" y="240" width="270" height="44" fill="#1a1a1d"/>
  <rect x="610" y="320" width="180" height="44" fill="#dc2626"/>
</svg>`);

const ART_BOTANICAL = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="2000" viewBox="0 0 1000 2000">
  <rect width="1000" height="2000" fill="#eef2ed"/>
  <path d="M220,2000 Q260,1400 440,950 Q560,650 520,280" fill="none" stroke="#2d4a39" stroke-width="18" stroke-linecap="round"/>
  <ellipse cx="320" cy="1580" rx="140" ry="52" transform="rotate(-32 320 1580)" fill="#3e6b50"/>
  <ellipse cx="520" cy="1440" rx="165" ry="58" transform="rotate(24 520 1440)" fill="#2d4a39"/>
  <ellipse cx="290" cy="1260" rx="150" ry="54" transform="rotate(-38 290 1260)" fill="#588568"/>
  <ellipse cx="580" cy="1120" rx="170" ry="60" transform="rotate(28 580 1120)" fill="#3e6b50"/>
  <ellipse cx="380" cy="920" rx="135" ry="48" transform="rotate(-30 380 920)" fill="#2d4a39"/>
  <ellipse cx="640" cy="780" rx="140" ry="50" transform="rotate(26 640 780)" fill="#6f9c7f"/>
  <ellipse cx="440" cy="580" rx="120" ry="42" transform="rotate(-24 440 580)" fill="#3e6b50"/>
  <circle cx="720" cy="1660" r="120" fill="#d97706" opacity="0.28"/>
  <circle cx="240" cy="640" r="95" fill="#2d4a39" opacity="0.16"/>
</svg>`);

const ART_CARBON = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="2000" viewBox="0 0 1000 2000">
  <defs>
    <pattern id="carbon" width="36" height="36" patternUnits="userSpaceOnUse">
      <rect width="36" height="36" fill="#181a1f"/>
      <rect x="0" y="0" width="18" height="18" fill="#23262e"/>
      <rect x="18" y="18" width="18" height="18" fill="#262932"/>
      <line x1="0" y1="18" x2="18" y2="0" stroke="#323642" stroke-width="2"/>
      <line x1="18" y1="36" x2="36" y2="18" stroke="#323642" stroke-width="2"/>
    </pattern>
  </defs>
  <rect width="1000" height="2000" fill="url(#carbon)"/>
  <path d="M0,1240 L1000,820 L1000,900 L0,1320 Z" fill="#2563eb" opacity="0.82"/>
  <path d="M0,1350 L1000,930 L1000,962 L0,1382 Z" fill="#e5e7eb" opacity="0.55"/>
</svg>`);

export const INITIAL_ARTWORKS: ArtworkItem[] = [
  {
    id: 'art-crimson-sun',
    name: 'Crimson Sun Waves',
    filename: 'crimson_sun_waves.svg',
    category: 'Japanese',
    tags: ['sun', 'waves', 'editorial', 'red'],
    width: 1000,
    height: 2000,
    mimeType: 'image/svg+xml',
    sizeBytes: 1840,
    dataUrl: ART_CRIMSON_SUN,
    createdAt: '2026-12-24T08:15:00Z',
    isDemo: true,
  },
  {
    id: 'art-topo-slate',
    name: 'Topographic Matte Slate',
    filename: 'topo_matte_slate.svg',
    category: 'Minimal',
    tags: ['topo', 'matte', 'dark', 'contour'],
    width: 1000,
    height: 2000,
    mimeType: 'image/svg+xml',
    sizeBytes: 2420,
    dataUrl: ART_TOPO_SLATE,
    createdAt: '2026-12-24T08:16:00Z',
    isDemo: true,
  },
  {
    id: 'art-cobalt-wave',
    name: 'Cobalt Horizon',
    filename: 'cobalt_horizon.svg',
    category: 'Abstract',
    tags: ['blue', 'gradient', 'clean'],
    width: 1000,
    height: 2000,
    mimeType: 'image/svg+xml',
    sizeBytes: 1410,
    dataUrl: ART_COBALT_WAVE,
    createdAt: '2026-12-24T08:17:00Z',
    isDemo: true,
  },
  {
    id: 'art-bauhaus',
    name: 'Bauhaus Primary Grid',
    filename: 'bauhaus_primary_grid.svg',
    category: 'Geometric',
    tags: ['bauhaus', 'retro', 'blocks'],
    width: 1000,
    height: 2000,
    mimeType: 'image/svg+xml',
    sizeBytes: 1120,
    dataUrl: ART_BAUHAUS,
    createdAt: '2026-12-24T08:18:00Z',
    isDemo: true,
  },
  {
    id: 'art-botanical',
    name: 'Sage Botanical Leaf',
    filename: 'sage_botanical_leaf.svg',
    category: 'Botanical',
    tags: ['leaf', 'green', 'minimal'],
    width: 1000,
    height: 2000,
    mimeType: 'image/svg+xml',
    sizeBytes: 1580,
    dataUrl: ART_BOTANICAL,
    createdAt: '2026-12-24T08:19:00Z',
    isDemo: true,
  },
  {
    id: 'art-carbon',
    name: 'Forged Carbon Blue Stripe',
    filename: 'forged_carbon_blue.svg',
    category: 'Carbon & Texture',
    tags: ['carbon', 'stripe', 'dark'],
    width: 1000,
    height: 2000,
    mimeType: 'image/svg+xml',
    sizeBytes: 1190,
    dataUrl: ART_CARBON,
    createdAt: '2026-12-24T08:20:00Z',
    isDemo: true,
  },
];

export const INITIAL_REFERENCES: ImageReferenceItem[] = [
  {
    id: 'ref-device-1',
    label: '@Image 1',
    name: 'demo_iphone_triple_ref.svg',
    role: 'device_ref',
    dataUrl: INITIAL_DEVICES[0].referenceImageUrl,
    width: 1000,
    height: 2000,
    mimeType: 'image/svg+xml',
    sizeBytes: 2150,
    validationNote: 'DEMO template · Unvalidated',
    addedAt: '2026-12-24T08:25:00Z',
    linkedDeviceId: INITIAL_DEVICES[0].id,
  },
  {
    id: 'ref-artwork-2',
    label: '@Image 2',
    name: 'crimson_sun_waves.svg',
    role: 'artwork',
    dataUrl: INITIAL_ARTWORKS[0].dataUrl,
    width: 1000,
    height: 2000,
    mimeType: 'image/svg+xml',
    sizeBytes: 1840,
    validationNote: 'Ready · 1000×2000 (1:2)',
    addedAt: '2026-12-24T08:25:10Z',
    linkedArtworkId: INITIAL_ARTWORKS[0].id,
  },
];

export const DEFAULT_PROMPT =
  'Use @Image 1 as the phone body reference. Apply @Image 2 as the Garskin vinyl design covering the entire rear body. Keep all camera lenses, flash, sensors, and cutouts uncovered. Straight rear view, flat 2D catalog style.';

export const DEFAULT_SETTINGS: AppSettings = {
  serverUrl: 'http://localhost:8000',
  workerUrl: 'http://192.168.1.50:8010',
  defaultEngine: 'flat_2d',
  defaultWorkerModel: 'flux1_schnell',
  defaultQuantization: 'gguf_q4',
  defaultBackground: 'white',
  defaultBackgroundColor: '#ffffff',
  defaultFormat: 'png',
  defaultResolution: '2K',
  defaultFitMode: 'fill',
  maxReferenceImages: 24,
  confirmOverwrite: true,
  outputPattern: '{brand}/{model}/{model}_{artwork}',
  promptPresets: [
    {
      id: 'preset-catalog-flat',
      name: 'Catalog Flat 2D (Default)',
      instruction: DEFAULT_PROMPT,
    },
    {
      id: 'preset-bg-ref',
      name: 'With Background Reference',
      instruction:
        'Use @Image 1 as the smartphone body reference, @Image 2 as the Garskin artwork, and @Image 3 as the background reference. Keep straight rear view, flat 2D, and leave every camera and flash cutout uncovered.',
    },
    {
      id: 'preset-id-default',
      name: 'Bahasa Indonesia — Standar',
      instruction:
        'Gunakan @Image 1 sebagai referensi bodi HP. Gunakan @Image 2 sebagai desain Garskin. Terapkan @Image 2 menutupi seluruh bagian belakang bodi HP. Jangan menutupi kamera, flash, sensor, atau lubang lainnya. Pertahankan bentuk bodi dan tata letak kamera sesuai profil terkalibrasi.',
    },
  ],
};
