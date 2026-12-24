import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCombinationPairs,
  buildOutputFilename,
  canExportFinal,
  clamp01,
  clampCutout,
  computeArtworkRect,
  filterArtworks,
  getResolutionDimensions,
  validateDeviceProfile,
} from './geometry';
import type { ArtworkItem, DeviceProfile } from '../types/studio';

test('clamp01 restricts values into normalized 0..1 range', () => {
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(0.42), 0.42);
  assert.equal(clamp01(1.8), 1);
  assert.equal(clamp01(Number.NaN), 0);
});

test('clampCutout bounds circle and rounded_rect coordinates inside 0..1', () => {
  const circle = clampCutout({
    id: 'c1',
    name: 'cam',
    type: 'circle',
    purpose: 'camera',
    x: 1.5,
    y: -0.2,
    radius: 0.9,
  });
  assert.equal(circle.x, 1);
  assert.equal(circle.y, 0);
  assert.equal(circle.radius, 0.45);

  const rect = clampCutout({
    id: 'r1',
    name: 'module',
    type: 'rounded_rect',
    purpose: 'camera_module',
    x: 0.9,
    y: 0.85,
    width: 0.3,
    height: 0.25,
    cornerRadius: 0.04,
  });
  assert.equal(rect.x, 0.7);
  assert.equal(rect.y, 0.75);
});

test('computeArtworkRect preserves aspect ratio for fill and warns on stretch', () => {
  const fill = computeArtworkRect(1000, 1000, 0, 0, 500, 1000, 'fill');
  assert.equal(fill.height, 1000);
  assert.equal(fill.width, 1000);
  assert.equal(fill.hasDistortionWarning, false);

  const fit = computeArtworkRect(1000, 1000, 0, 0, 500, 1000, 'fit');
  assert.equal(fit.width, 500);
  assert.equal(fit.height, 500);
  assert.equal(fit.y, 250);

  const stretch = computeArtworkRect(1000, 1000, 0, 0, 500, 1000, 'stretch');
  assert.equal(stretch.width, 500);
  assert.equal(stretch.height, 1000);
  assert.equal(stretch.hasDistortionWarning, true);
  assert.ok(stretch.distortionRatio > 1.9);
});

test('buildCombinationPairs handles all 5 batch modes accurately', () => {
  const devices = ['d1', 'd2', 'd3'];
  const artworks = ['a1', 'a2'];

  assert.equal(buildCombinationPairs('single', devices, artworks, []).length, 1);
  assert.equal(buildCombinationPairs('one_to_many', devices, artworks, []).length, 3);
  assert.equal(buildCombinationPairs('many_to_one', devices, artworks, []).length, 2);
  assert.equal(buildCombinationPairs('full_matrix', devices, artworks, []).length, 6);
  assert.equal(
    buildCombinationPairs('custom', devices, artworks, [
      { id: 'm1', deviceId: 'd2', artworkId: 'a1' },
    ]).length,
    1
  );
});

test('buildOutputFilename organizes folders by brand and model', () => {
  const name = buildOutputFilename('Apple', 'iPhone Demo Pro', 'Crimson Wave.png', 'png');
  assert.equal(name, 'apple/iphone_demo_pro/iphone_demo_pro_crimson_wave.png');
});

test('validateDeviceProfile flags invalid bounds and short polygons', () => {
  const issues = validateDeviceProfile({
    brand: 'Apple',
    model: 'Test',
    canvas: { width: 1000, height: 2000 },
    body: { x: 0.6, y: 0.1, width: 0.6, height: 0.8, cornerRadius: 0.06 },
    cutouts: [
      { id: 'p1', name: 'bad_poly', type: 'polygon', purpose: 'other', x: 0, y: 0, points: [{ x: 0.1, y: 0.1 }] },
    ],
  });
  assert.equal(issues.length, 2);
});

test('canExportFinal enforces validation gate unless preview mode is allowed', () => {
  const unvalidated: DeviceProfile = {
    id: '1',
    brand: 'Apple',
    series: 'Demo',
    model: 'Demo Pro',
    variant: 'Standard',
    canvas: { width: 1000, height: 2000 },
    body: { x: 0.1, y: 0.05, width: 0.8, height: 0.9, cornerRadius: 0.06 },
    cutouts: [],
    referenceImageUrl: '',
    validated: false,
    isDemo: true,
    version: 1,
    updatedAt: '',
    calibrationHistory: [],
  };
  assert.equal(canExportFinal(unvalidated, false), false);
  assert.equal(canExportFinal(unvalidated, true), true);
  assert.equal(canExportFinal({ ...unvalidated, validated: true }, false), true);
});

test('getResolutionDimensions respects aspect ratio', () => {
  const dims = getResolutionDimensions(2000, 4000, '2K');
  assert.equal(dims.height, 1600);
  assert.equal(dims.width, 800);
});

test('filterArtworks matches name, category, and tags', () => {
  const list: ArtworkItem[] = [
    {
      id: '1',
      name: 'Crimson Koi',
      filename: 'crimson_koi.png',
      category: 'Japanese',
      tags: ['wave', 'red'],
      width: 1000,
      height: 2000,
      mimeType: 'image/png',
      sizeBytes: 1024,
      dataUrl: '',
      createdAt: '',
    },
    {
      id: '2',
      name: 'Slate Topo',
      filename: 'slate_topo.png',
      category: 'Minimal',
      tags: ['lines', 'matte'],
      width: 1000,
      height: 2000,
      mimeType: 'image/png',
      sizeBytes: 1024,
      dataUrl: '',
      createdAt: '',
    },
  ];
  assert.equal(filterArtworks(list, 'wave', 'All').length, 1);
  assert.equal(filterArtworks(list, '', 'Minimal').length, 1);
  assert.equal(filterArtworks(list, 'missing', 'All').length, 0);
});

test('evaluateWorkerModelFit recommends quantization and offload for Intel Arc A350M 4GB + 32GB RAM', async () => {
  const { evaluateWorkerModelFit, WORKER_MODEL_SPECS } = await import('./geometry');
  assert.equal(WORKER_MODEL_SPECS.length, 3);
  const fluxSchnell = evaluateWorkerModelFit('flux1_schnell', 4, 32);
  assert.equal(fluxSchnell.requiresQuantization, true);
  assert.equal(fluxSchnell.fitsWithOffload, true);
  assert.equal(fluxSchnell.modeLabel, 'GGUF Q4 + 32 GB RAM Offload');

  const sd35 = evaluateWorkerModelFit('sd35_medium', 4, 32);
  assert.equal(sd35.requiresQuantization, true);
  assert.equal(sd35.fitsWithOffload, true);
  assert.equal(sd35.modeLabel, 'OpenVINO INT4 + RAM Offload');

  const highGpu = evaluateWorkerModelFit('flux1_dev', 24, 64);
  assert.equal(highGpu.requiresQuantization, false);
  assert.equal(highGpu.modeLabel, 'Native GPU FP16/BF16');
});
