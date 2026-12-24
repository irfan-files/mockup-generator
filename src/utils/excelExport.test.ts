import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArtworkSummaryRows,
  buildDeviceSummaryRows,
  buildMappingRows,
  createMappingExcelBuffer,
} from './excelExport';
import type { RenderResult } from '../types/studio';

const SAMPLE_RESULTS: RenderResult[] = [
  {
    id: 'r1',
    deviceId: 'd1',
    deviceLabel: 'Vivo DEMO Cinema Ring',
    brand: 'Vivo',
    series: 'X Series',
    model: 'X200 Pro',
    variant: 'Global',
    artworkId: 'a1',
    artworkName: 'Crimson Sun Waves',
    artworkFilename: 'crimson_sun.png',
    category: 'Japanese',
    outputUrl: '',
    outputFilename: 'vivo/x200_pro/x200_pro_crimson_sun.png',
    format: 'png',
    width: 1000,
    height: 2000,
    fitMode: 'fill',
    cutoutMode: 'per_lens',
    vinylFinish: 'satin',
    engineLabel: 'Flat 2D Local',
    backgroundPreset: 'white',
    promptInstruction: 'Cover whole back body except lenses and flash.',
    referenceSummary: ['@Image 1 · Device', '@Image 2 · Artwork'],
    validatedProfile: true,
    isDemoProfile: false,
    isPreviewOnly: false,
    createdAt: '2026-12-24T10:00:00Z',
  },
  {
    id: 'r2',
    deviceId: 'd2',
    deviceLabel: 'Apple DEMO Triple-Lens Pro',
    brand: 'Apple',
    series: 'iPhone',
    model: '16 Pro Max',
    variant: 'Titanium',
    artworkId: 'a1',
    artworkName: 'Crimson Sun Waves',
    artworkFilename: 'crimson_sun.png',
    category: 'Japanese',
    outputUrl: '',
    outputFilename: 'apple/16_pro_max/16_pro_max_crimson_sun.png',
    format: 'png',
    width: 1000,
    height: 2000,
    fitMode: 'fill',
    cutoutMode: 'full_island',
    vinylFinish: 'matte',
    engineLabel: 'FLUX.1 schnell',
    backgroundPreset: 'white',
    promptInstruction: 'Cover whole back body.',
    referenceSummary: ['@Image 1 · Device', '@Image 2 · Artwork'],
    validatedProfile: false,
    isDemoProfile: true,
    isPreviewOnly: true,
    createdAt: '2026-12-24T10:02:00Z',
  },
];

test('buildMappingRows creates SKU codes and accurate mapping columns', () => {
  const rows = buildMappingRows(SAMPLE_RESULTS);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].Brand, 'Vivo');
  assert.equal(rows[0].Cutout_Style, 'Per-Lens Wrap');
  assert.equal(rows[0].Vinyl_Finish, 'SATIN');
  assert.equal(rows[0].Profile_Status, 'Validated');
  assert.equal(rows[1].Cutout_Style, 'Full Island Cutout');
  assert.equal(rows[1].Profile_Status, 'DEMO Preview');
  assert.ok(rows[0].SKU_Code.startsWith('VIV-'));
  assert.ok(!rows[0].SKU_Code.includes('DEMO'));
});

test('buildDeviceSummaryRows and buildArtworkSummaryRows aggregate counts correctly', () => {
  const devRows = buildDeviceSummaryRows(SAMPLE_RESULTS);
  assert.equal(devRows.length, 2);
  assert.equal(devRows[0].Brand, 'Apple');
  assert.equal(devRows[0].Preview_Count, 1);

  const artRows = buildArtworkSummaryRows(SAMPLE_RESULTS);
  assert.equal(artRows.length, 1);
  assert.equal(artRows[0].Total_Devices, 2);
  assert.ok(artRows[0].Device_List.includes('Vivo X200 Pro'));
});

test('createMappingExcelBuffer outputs a valid non-empty XLSX ZIP archive', () => {
  const buf = createMappingExcelBuffer(SAMPLE_RESULTS);
  assert.ok(buf.byteLength > 1000);
  // XLSX files are ZIP archives starting with PK magic bytes (0x50 0x4B)
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
});
