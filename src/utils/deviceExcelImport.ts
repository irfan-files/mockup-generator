import * as XLSX from 'xlsx';
import type { DeviceBrand, DeviceProfile } from '../types/studio';
import { sanitizeFilenameSegment } from './geometry';

export interface ParsedDeviceImportRow {
  rowNumber: number;
  brand: DeviceBrand;
  series: string;
  model: string;
  variant: string;
  imageUrl: string;
  notes: string;
  valid: boolean;
  error?: string;
}

const VALID_BRANDS: DeviceBrand[] = [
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

export function normalizeBrand(raw: string): DeviceBrand | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;
  if (clean.includes('apple') || clean.includes('iphone')) return 'Apple';
  if (clean.includes('samsung') || clean.includes('galaxy')) return 'Samsung';
  if (clean.includes('redmi')) return 'Redmi';
  if (clean.includes('poco')) return 'POCO';
  if (clean.includes('xiaomi') || clean.startsWith('mi ')) return 'Xiaomi';
  if (clean.includes('oppo')) return 'OPPO';
  if (clean.includes('vivo') || clean.includes('iqoo')) return 'Vivo';
  if (clean.includes('realme')) return 'Realme';
  if (clean.includes('google') || clean.includes('pixel')) return 'Google Pixel';
  if (clean.includes('oneplus') || clean.includes('one plus')) return 'OnePlus';
  const exact = VALID_BRANDS.find((b) => b.toLowerCase() === clean);
  return exact ?? 'Other';
}

export function inferBrandFromModel(modelName: string): DeviceBrand {
  return normalizeBrand(modelName) ?? 'Other';
}

export function isSafeHttpUrlString(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeHeader(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function pickCell(record: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(record);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normalizeHeader(k) === cand);
    if (found && found[1] != null) {
      return String(found[1]).trim();
    }
  }
  for (const cand of candidates) {
    const found = entries.find(([k]) => normalizeHeader(k).includes(cand));
    if (found && found[1] != null) {
      return String(found[1]).trim();
    }
  }
  return '';
}

const MODEL_HEADERS = [
  'model',
  'nama tipe hp',
  'tipe hp',
  'nama hp',
  'model hp',
  'device',
  'device name',
  'phone',
  'nama perangkat',
  'tipe',
  'name',
];

const BRAND_HEADERS = ['brand', 'merek', 'merk', 'vendor'];
const SERIES_HEADERS = ['series', 'seri'];
const VARIANT_HEADERS = ['variant', 'varian', 'edition', 'warna'];
const URL_HEADERS = [
  'image url',
  'link gambar',
  'link gambar hp',
  'link gambar belakang',
  'link foto',
  'foto belakang',
  'gambar belakang',
  'rear image',
  'url gambar',
  'url foto',
  'image',
  'url',
  'link',
  'foto',
  'gambar',
];
const NOTES_HEADERS = ['notes', 'note', 'catatan', 'keterangan'];

export function mapRawRecordToImportRow(
  record: Record<string, unknown>,
  rowNumber: number
): ParsedDeviceImportRow | null {
  const model = pickCell(record, MODEL_HEADERS).slice(0, 120);
  const rawBrand = pickCell(record, BRAND_HEADERS).slice(0, 60);
  const series = pickCell(record, SERIES_HEADERS).slice(0, 80);
  const variant = pickCell(record, VARIANT_HEADERS).slice(0, 60) || 'Standard';
  const imageUrl = pickCell(record, URL_HEADERS).slice(0, 2048);
  const notes = pickCell(record, NOTES_HEADERS).slice(0, 240);

  // Skip completely blank lines
  if (!model && !rawBrand && !imageUrl) {
    return null;
  }

  const brand = normalizeBrand(rawBrand) ?? inferBrandFromModel(model);
  const resolvedSeries = series || `${brand} Series`;

  if (!model) {
    return {
      rowNumber,
      brand,
      series: resolvedSeries,
      model: '',
      variant,
      imageUrl,
      notes,
      valid: false,
      error: 'Nama tipe HP / Model wajib diisi.',
    };
  }

  if (!imageUrl) {
    return {
      rowNumber,
      brand,
      series: resolvedSeries,
      model,
      variant,
      imageUrl: '',
      notes,
      valid: false,
      error: 'Link gambar belakang HP wajib diisi.',
    };
  }

  if (!isSafeHttpUrlString(imageUrl)) {
    return {
      rowNumber,
      brand,
      series: resolvedSeries,
      model,
      variant,
      imageUrl,
      notes,
      valid: false,
      error: 'URL harus diawali http:// atau https://.',
    };
  }

  return {
    rowNumber,
    brand,
    series: resolvedSeries,
    model,
    variant,
    imageUrl,
    notes,
    valid: true,
  };
}

export function parseDeviceExcelBuffer(buffer: ArrayBuffer | Uint8Array): ParsedDeviceImportRow[] {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const wb = XLSX.read(data, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const ws = wb.Sheets[firstSheetName];
  if (!ws) return [];

  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: '',
    raw: false,
  });

  const rows: ParsedDeviceImportRow[] = [];
  records.forEach((rec, idx) => {
    const mapped = mapRawRecordToImportRow(rec, idx + 2);
    if (mapped) rows.push(mapped);
  });
  return rows;
}

/**
 * Parses pasted text lines formatted as:
 * "iPhone 16 Pro Max, https://example.com/iphone16.png"
 * or tab/semicolon separated columns copied straight from Excel/Google Sheets.
 */
export function parsePastedDeviceList(text: string): ParsedDeviceImportRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: ParsedDeviceImportRow[] = [];
  lines.forEach((line, idx) => {
    const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const parts = line.split(delimiter).map((p) => p.trim().replace(/^["']|["']$/g, ''));

    // Skip optional header row
    if (
      idx === 0 &&
      parts.some((p) => normalizeHeader(p) === 'model' || normalizeHeader(p) === 'nama tipe hp') &&
      parts.some((p) => normalizeHeader(p).includes('url') || normalizeHeader(p).includes('link'))
    ) {
      return;
    }

    let brandRaw = '';
    let model = '';
    let imageUrl = '';
    let variant = 'Standard';

    if (parts.length >= 3 && !isSafeHttpUrlString(parts[1])) {
      brandRaw = parts[0];
      model = parts[1];
      imageUrl = parts[2];
      if (parts[3]) variant = parts[3];
    } else if (parts.length >= 2) {
      model = parts[0];
      imageUrl = parts[1];
      if (parts[2]) variant = parts[2];
    } else {
      model = parts[0];
    }

    const mapped = mapRawRecordToImportRow(
      {
        Brand: brandRaw,
        Model: model,
        Variant: variant,
        Image_URL: imageUrl,
      },
      idx + 1
    );
    if (mapped) rows.push(mapped);
  });

  return rows;
}

export function createDeviceImportTemplateBuffer(): Uint8Array {
  const wb = XLSX.utils.book_new();
  const sampleRows = [
    {
      Brand: 'Apple',
      Series: 'iPhone 16',
      Model: 'iPhone 16 Pro Max',
      Variant: 'Titanium',
      Image_URL: 'https://example.com/iphone-16-pro-max-rear.png',
      Notes: 'Ganti link contoh dengan URL foto belakang HP asli (PNG/JPG/WebP)',
    },
    {
      Brand: 'Samsung',
      Series: 'Galaxy S',
      Model: 'Galaxy S25 Ultra',
      Variant: 'Global',
      Image_URL: 'https://example.com/galaxy-s25-ultra-rear.png',
      Notes: 'Pastikan foto lurus tampak belakang (straight rear view)',
    },
    {
      Brand: 'Vivo',
      Series: 'X Series',
      Model: 'Vivo X200 Pro',
      Variant: 'Global',
      Image_URL: 'https://example.com/vivo-x200-pro-rear.jpg',
      Notes: 'Kolom Brand & Series boleh dikosongkan (otomatis terdeteksi dari Model)',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 16 },
    { wch: 24 },
    { wch: 14 },
    { wch: 52 },
    { wch: 54 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Daftar HP');

  const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}

export function downloadDeviceImportTemplate(): void {
  const buf = createDeviceImportTemplateBuffer();
  const blob = new Blob([buf as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'template_import_hp_garskin.xlsx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildImportedDeviceProfile(params: {
  row: ParsedDeviceImportRow;
  dataUrl: string;
  imageWidth: number;
  imageHeight: number;
  savedFilename?: string;
}): DeviceProfile {
  const { row, dataUrl, imageWidth, imageHeight, savedFilename } = params;
  const now = new Date().toISOString();
  const safeSlug = sanitizeFilenameSegment(`${row.brand}_${row.model}`);
  const id = `imp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  // Preserve real image aspect ratio with a crisp catalog-ready base width
  const baseW = 1000;
  const ratio = imageWidth > 0 && imageHeight > 0 ? imageHeight / imageWidth : 2;
  const clampedRatio = Math.min(2.6, Math.max(0.5, ratio));
  const canvasW = baseW;
  const canvasH = Math.round(baseW * clampedRatio);

  return {
    id,
    brand: row.brand,
    series: row.series || `${row.brand} Series`,
    model: row.model,
    variant: row.variant || 'Standard',
    canvas: { width: canvasW, height: canvasH },
    body: { x: 0.14, y: 0.08, width: 0.72, height: 0.84, cornerRadius: 0.07 },
    safeArea: { x: 0.18, y: 0.34, width: 0.64, height: 0.54 },
    cutouts: [],
    referenceImageUrl: dataUrl,
    referenceImageName: savedFilename || `${safeSlug}.png`,
    validated: false,
    isDemo: false,
    version: 1,
    bodyColorHex: '#3a3d45',
    notes:
      row.notes ||
      `Diimpor dari Excel/URL (${row.imageUrl}). Buka Calibration Editor untuk menentukan posisi bodi & lensa kamera.`,
    updatedAt: now,
    calibrationHistory: [
      {
        version: 1,
        timestamp: now,
        note: `Imported rear reference via HTTP URL (${row.imageUrl})`,
        validated: false,
      },
    ],
  };
}
