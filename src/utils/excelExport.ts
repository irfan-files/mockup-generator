import * as XLSX from 'xlsx';
import type { RenderResult } from '../types/studio';
import { sanitizeFilenameSegment } from './geometry';

export interface MappingRow {
  No: number;
  SKU_Code: string;
  Brand: string;
  Series: string;
  Model: string;
  Variant: string;
  Artwork_Name: string;
  Artwork_File: string;
  Category: string;
  Cutout_Style: string;
  Vinyl_Finish: string;
  Output_File: string;
  Resolution: string;
  Format: string;
  Fit_Mode: string;
  Engine: string;
  Profile_Status: string;
  References_Used: string;
  Prompt_Instruction: string;
  Rendered_At: string;
}

export interface DeviceSummaryRow {
  Brand: string;
  Model: string;
  Total_Mockups: number;
  Validated_Count: number;
  Preview_Count: number;
  Sample_Output: string;
}

export interface ArtworkSummaryRow {
  Artwork_Name: string;
  Category: string;
  Total_Devices: number;
  Device_List: string;
}

export function buildSkuCode(brand: string, model: string, artworkName: string, index: number): string {
  const b = sanitizeFilenameSegment(brand).replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase();
  const m = sanitizeFilenameSegment(model)
    .replace(/^demo[_-]?/i, '')
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 6)
    .toUpperCase();
  const a = sanitizeFilenameSegment(artworkName).replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase();
  return `${b}-${m}-${a}-${String(index + 1).padStart(3, '0')}`;
}

export function buildMappingRows(results: RenderResult[]): MappingRow[] {
  return results.map((r, idx) => ({
    No: idx + 1,
    SKU_Code: r.skuCode || buildSkuCode(r.brand, r.model, r.artworkName, idx),
    Brand: r.brand,
    Series: r.series || '-',
    Model: r.model,
    Variant: r.variant || '-',
    Artwork_Name: r.artworkName,
    Artwork_File: r.artworkFilename || '-',
    Category: r.category || '-',
    Cutout_Style: r.cutoutMode === 'full_island' ? 'Full Island Cutout' : 'Per-Lens Wrap',
    Vinyl_Finish: (r.vinylFinish || 'satin').toUpperCase(),
    Output_File: r.outputFilename,
    Resolution: `${r.width}x${r.height}`,
    Format: r.format.toUpperCase(),
    Fit_Mode: r.fitMode,
    Engine: r.engineLabel || 'Flat 2D Local',
    Profile_Status: r.validatedProfile ? 'Validated' : r.isDemoProfile ? 'DEMO Preview' : 'Unvalidated Preview',
    References_Used: r.referenceSummary.join(' | '),
    Prompt_Instruction: r.promptInstruction,
    Rendered_At: r.createdAt,
  }));
}

export function buildDeviceSummaryRows(results: RenderResult[]): DeviceSummaryRow[] {
  const map = new Map<string, DeviceSummaryRow>();
  for (const r of results) {
    const key = `${r.brand}::${r.model}`;
    const existing = map.get(key);
    if (existing) {
      existing.Total_Mockups += 1;
      if (r.validatedProfile) existing.Validated_Count += 1;
      else existing.Preview_Count += 1;
    } else {
      map.set(key, {
        Brand: r.brand,
        Model: r.model,
        Total_Mockups: 1,
        Validated_Count: r.validatedProfile ? 1 : 0,
        Preview_Count: r.validatedProfile ? 0 : 1,
        Sample_Output: r.outputFilename,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.Brand.localeCompare(b.Brand) || a.Model.localeCompare(b.Model));
}

export function buildArtworkSummaryRows(results: RenderResult[]): ArtworkSummaryRow[] {
  const map = new Map<string, { category: string; devices: Set<string> }>();
  for (const r of results) {
    const entry = map.get(r.artworkName) ?? { category: r.category || '-', devices: new Set<string>() };
    entry.devices.add(`${r.brand} ${r.model}`);
    map.set(r.artworkName, entry);
  }
  return Array.from(map.entries()).map(([artworkName, info]) => ({
    Artwork_Name: artworkName,
    Category: info.category,
    Total_Devices: info.devices.size,
    Device_List: Array.from(info.devices).join(', '),
  }));
}

export function buildMappingWorkbook(results: RenderResult[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const mappingRows = buildMappingRows(results);
  const wsMapping = XLSX.utils.json_to_sheet(mappingRows);
  wsMapping['!cols'] = [
    { wch: 5 },
    { wch: 22 },
    { wch: 13 },
    { wch: 16 },
    { wch: 22 },
    { wch: 18 },
    { wch: 24 },
    { wch: 22 },
    { wch: 14 },
    { wch: 18 },
    { wch: 12 },
    { wch: 44 },
    { wch: 12 },
    { wch: 8 },
    { wch: 10 },
    { wch: 18 },
    { wch: 18 },
    { wch: 36 },
    { wch: 44 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMapping, 'Mockup Mapping');

  const deviceSummary = buildDeviceSummaryRows(results);
  const wsDevices = XLSX.utils.json_to_sheet(deviceSummary);
  wsDevices['!cols'] = [
    { wch: 14 },
    { wch: 26 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 46 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDevices, 'Summary by Device');

  const artSummary = buildArtworkSummaryRows(results);
  const wsArts = XLSX.utils.json_to_sheet(artSummary);
  wsArts['!cols'] = [{ wch: 26 }, { wch: 16 }, { wch: 14 }, { wch: 56 }];
  XLSX.utils.book_append_sheet(wb, wsArts, 'Summary by Artwork');

  return wb;
}

export function createMappingExcelBuffer(results: RenderResult[]): Uint8Array {
  const wb = buildMappingWorkbook(results);
  const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}

export function downloadMappingExcel(results: RenderResult[], filename?: string): void {
  const wb = buildMappingWorkbook(results);
  const outName = filename || `garskin_mockup_mapping_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, outName);
}
