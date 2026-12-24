import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildImportedDeviceProfile,
  createDeviceImportTemplateBuffer,
  inferBrandFromModel,
  isSafeHttpUrlString,
  parseDeviceExcelBuffer,
  parsePastedDeviceList,
} from './deviceExcelImport';

test('inferBrandFromModel detects common smartphone brands automatically', () => {
  assert.equal(inferBrandFromModel('iPhone 16 Pro Max'), 'Apple');
  assert.equal(inferBrandFromModel('Galaxy S25 Ultra'), 'Samsung');
  assert.equal(inferBrandFromModel('Redmi Note 14 Pro'), 'Redmi');
  assert.equal(inferBrandFromModel('POCO F7 Ultra'), 'POCO');
  assert.equal(inferBrandFromModel('Vivo X200 Pro'), 'Vivo');
  assert.equal(inferBrandFromModel('Pixel 9 Pro'), 'Google Pixel');
  assert.equal(inferBrandFromModel('Custom Phone Z'), 'Other');
});

test('isSafeHttpUrlString allows only http and https URLs', () => {
  assert.equal(isSafeHttpUrlString('https://cdn.example.com/phone.png'), true);
  assert.equal(isSafeHttpUrlString('http://cdn.example.com/phone.jpg'), true);
  assert.equal(isSafeHttpUrlString('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrlString('file:///etc/passwd'), false);
  assert.equal(isSafeHttpUrlString('not-a-url'), false);
  assert.equal(isSafeHttpUrlString(''), false);
});

test('parseDeviceExcelBuffer parses Indonesian and English headers accurately', () => {
  const wbId = XLSX.utils.book_new();
  const wsId = XLSX.utils.json_to_sheet([
    {
      'Nama Tipe HP': 'iPhone 16 Pro',
      'Link Gambar': 'https://cdn.example.com/iphone16.png',
      Varian: 'Desert Titanium',
    },
    {
      'Nama Tipe HP': 'Invalid Row',
      'Link Gambar': 'ftp://bad.example.com/pic.png',
    },
  ]);
  XLSX.utils.book_append_sheet(wbId, wsId, 'Daftar HP');
  const rawId = new Uint8Array(XLSX.write(wbId, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer);
  const rowsId = parseDeviceExcelBuffer(rawId);
  assert.equal(rowsId.length, 2);
  assert.equal(rowsId[0].valid, true);
  assert.equal(rowsId[0].brand, 'Apple');
  assert.equal(rowsId[0].model, 'iPhone 16 Pro');
  assert.equal(rowsId[0].variant, 'Desert Titanium');
  assert.equal(rowsId[1].valid, false);

  const wbEn = XLSX.utils.book_new();
  const wsEn = XLSX.utils.json_to_sheet([
    {
      Brand: 'Samsung',
      Model: 'S25 Ultra',
      Image_URL: 'https://cdn.example.com/s25.jpg',
    },
  ]);
  XLSX.utils.book_append_sheet(wbEn, wsEn, 'Devices');
  const rawEn = new Uint8Array(XLSX.write(wbEn, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer);
  const rowsEn = parseDeviceExcelBuffer(rawEn);
  assert.equal(rowsEn.length, 1);
  assert.equal(rowsEn[0].valid, true);
  assert.equal(rowsEn[0].brand, 'Samsung');
});

test('parsePastedDeviceList supports comma and tab separated rows with optional header', () => {
  const input = [
    'Nama Tipe HP,Link Gambar',
    'Vivo X200 Pro, https://cdn.example.com/vivo-x200.png',
    'OPPO\tFind X8\thttps://cdn.example.com/oppo-x8.webp\tGlobal',
  ].join('\n');

  const rows = parsePastedDeviceList(input);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].brand, 'Vivo');
  assert.equal(rows[0].model, 'Vivo X200 Pro');
  assert.equal(rows[1].brand, 'OPPO');
  assert.equal(rows[1].model, 'Find X8');
  assert.equal(rows[1].variant, 'Global');
});

test('createDeviceImportTemplateBuffer returns valid XLSX ZIP archive', () => {
  const buf = createDeviceImportTemplateBuffer();
  assert.ok(buf.byteLength > 1000);
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
});

test('buildImportedDeviceProfile preserves aspect ratio and marks profile unvalidated', () => {
  const profile = buildImportedDeviceProfile({
    row: {
      rowNumber: 2,
      brand: 'Vivo',
      series: 'X Series',
      model: 'X200 Pro',
      variant: 'Global',
      imageUrl: 'https://cdn.example.com/x200.png',
      notes: '',
      valid: true,
    },
    dataUrl: 'data:image/png;base64,AAA=',
    imageWidth: 800,
    imageHeight: 1600,
  });

  assert.equal(profile.brand, 'Vivo');
  assert.equal(profile.canvas.width, 1000);
  assert.equal(profile.canvas.height, 2000);
  assert.equal(profile.validated, false);
  assert.equal(profile.isDemo, false);
  assert.equal(profile.cutouts.length, 0);
});
