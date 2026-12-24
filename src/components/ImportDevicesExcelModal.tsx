import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Globe,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { ALL_BRANDS } from '../data/demoAssets';
import type { DeviceBrand, DeviceProfile } from '../types/studio';
import {
  buildImportedDeviceProfile,
  downloadDeviceImportTemplate,
  parseDeviceExcelBuffer,
  parsePastedDeviceList,
  type ParsedDeviceImportRow,
} from '../utils/deviceExcelImport';
import { fetchRemoteDeviceImage } from '../utils/storage';

type RowFetchStatus = 'ready' | 'invalid' | 'fetching' | 'success' | 'error';

interface ImportRowState extends ParsedDeviceImportRow {
  uid: string;
  selected: boolean;
  status: RowFetchStatus;
  fetchError?: string;
  previewDataUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  savedPath?: string;
}

interface ImportDevicesExcelModalProps {
  onClose: () => void;
  onImportDevices: (profiles: DeviceProfile[], openFirstInCalibration: boolean) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

function measureImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1000, height: img.naturalHeight || 2000 });
    img.onerror = () => resolve({ width: 1000, height: 2000 });
    img.src = dataUrl;
  });
}

function toRowStates(rows: ParsedDeviceImportRow[]): ImportRowState[] {
  return rows.map((r, idx) => ({
    ...r,
    uid: `row-${Date.now().toString(36)}-${idx}`,
    selected: r.valid,
    status: r.valid ? 'ready' : 'invalid',
    fetchError: r.error,
  }));
}

export const ImportDevicesExcelModal: React.FC<ImportDevicesExcelModalProps> = ({
  onClose,
  onImportDevices,
  onToast,
}) => {
  const [tab, setTab] = useState<'excel' | 'paste'>('excel');
  const [fileName, setFileName] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [rows, setRows] = useState<ImportRowState[]>([]);
  const [isFetching, setIsFetching] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [parseError, setParseError] = useState('');
  const [openFirstAfter, setOpenFirstAfter] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedReadyCount = useMemo(
    () => rows.filter((r) => r.selected && (r.status === 'ready' || r.status === 'error' || r.status === 'success')).length,
    [rows]
  );

  const successRows = useMemo(() => rows.filter((r) => r.status === 'success' && r.previewDataUrl), [rows]);

  const handleExcelFile = async (file: File) => {
    setParseError('');
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseDeviceExcelBuffer(buf);
      if (parsed.length === 0) {
        setParseError('Tidak ada baris data ditemukan. Pastikan sheet pertama memiliki kolom Model / Nama Tipe HP dan Image_URL / Link Gambar.');
        setRows([]);
        return;
      }
      setFileName(file.name);
      setRows(toRowStates(parsed));
    } catch {
      setParseError('Gagal membaca file Excel/CSV. Gunakan format .xlsx, .xls, atau .csv yang valid.');
      setRows([]);
    }
  };

  const handleParsePaste = () => {
    setParseError('');
    const parsed = parsePastedDeviceList(pasteText);
    if (parsed.length === 0) {
      setParseError('Masukkan minimal 1 baris dengan format: Nama Tipe HP, https://link-gambar.png');
      return;
    }
    setFileName('Pasted list');
    setRows(toRowStates(parsed));
  };

  const updateRowField = (uid: string, patch: Partial<ImportRowState>) => {
    setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));
  };

  const toggleAll = (checked: boolean) => {
    setRows((prev) =>
      prev.map((r) => (r.status === 'invalid' ? r : { ...r, selected: checked }))
    );
  };

  const handleFetchAndImport = async () => {
    const targets = rows.filter(
      (r) => r.selected && r.valid && (r.status === 'ready' || r.status === 'error' || r.status === 'success')
    );
    if (targets.length === 0) {
      onToast('Pilih minimal 1 baris valid untuk diimpor.', 'error');
      return;
    }

    setIsFetching(true);
    const createdProfiles: DeviceProfile[] = [];
    let failedCount = 0;

    // Fetch in small batches of 3 to avoid overwhelming remote servers
    const concurrency = 3;
    for (let i = 0; i < targets.length; i += concurrency) {
      const chunk = targets.slice(i, i + concurrency);
      await Promise.all(
        chunk.map(async (row) => {
          // Reuse already-fetched preview if user re-clicks after fixing another row
          if (row.status === 'success' && row.previewDataUrl) {
            createdProfiles.push(
              buildImportedDeviceProfile({
                row,
                dataUrl: row.previewDataUrl,
                imageWidth: row.imageWidth || 1000,
                imageHeight: row.imageHeight || 2000,
                savedFilename: row.savedPath?.split('/').pop(),
              })
            );
            return;
          }

          updateRowField(row.uid, { status: 'fetching', fetchError: undefined });
          const res = await fetchRemoteDeviceImage(row.imageUrl, `${row.brand}_${row.model}`);
          if (!res.ok || !res.dataUrl) {
            failedCount += 1;
            updateRowField(row.uid, {
              status: 'error',
              fetchError: res.error || 'Gagal mengunduh gambar dari URL.',
            });
            return;
          }

          const dims = await measureImageDimensions(res.dataUrl);
          updateRowField(row.uid, {
            status: 'success',
            previewDataUrl: res.dataUrl,
            imageWidth: dims.width,
            imageHeight: dims.height,
            savedPath: res.savedPath,
            fetchError: undefined,
          });

          createdProfiles.push(
            buildImportedDeviceProfile({
              row,
              dataUrl: res.dataUrl,
              imageWidth: dims.width,
              imageHeight: dims.height,
              savedFilename: res.savedPath?.split('/').pop(),
            })
          );
        })
      );
    }

    setIsFetching(false);

    if (createdProfiles.length > 0 && failedCount === 0) {
      onImportDevices(createdProfiles, openFirstAfter);
      onClose();
      return;
    }

    if (createdProfiles.length > 0 && failedCount > 0) {
      onToast(
        `${createdProfiles.length} gambar berhasil diambil, ${failedCount} gagal. Perbaiki URL yang gagal atau klik "Simpan yang Berhasil (${createdProfiles.length})".`,
        'info'
      );
      return;
    }

    onToast('Semua URL gambar gagal diambil. Periksa link atau pastikan file berupa PNG/JPG/WebP publik.', 'error');
  };

  const handleSaveSuccessfulOnly = () => {
    if (successRows.length === 0) return;
    const profiles = successRows.map((row) =>
      buildImportedDeviceProfile({
        row,
        dataUrl: row.previewDataUrl!,
        imageWidth: row.imageWidth || 1000,
        imageHeight: row.imageHeight || 2000,
        savedFilename: row.savedPath?.split('/').pop(),
      })
    );
    onImportDevices(profiles, openFirstAfter);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="Import device rear images from Excel"
      className="fixed inset-0 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
      onClick={isFetching ? undefined : onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-neutral-200">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <h2 className="text-base font-semibold text-neutral-900">
                Import Daftar HP &amp; Link Gambar (Excel / HTTP)
              </h2>
            </div>
            <p className="text-xs text-neutral-500 mt-1">
              Upload file <span className="font-mono">.xlsx / .xls / .csv</span> atau tempel daftar berisi nama tipe HP dan link gambar belakang (<span className="font-mono">http://</span> atau <span className="font-mono">https://</span>). Server lokal akan mengunduh gambar otomatis dan menyimpannya ke profil perangkat.
            </p>
          </div>
          <button
            type="button"
            disabled={isFetching}
            aria-label="Close Excel import modal"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-neutral-900 rounded-lg disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Source Mode Switch & Template Button */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-xl">
              <button
                type="button"
                onClick={() => setTab('excel')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  tab === 'excel' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Upload Excel / CSV
              </button>
              <button
                type="button"
                onClick={() => setTab('paste')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  tab === 'paste' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Paste List / URL
              </button>
            </div>

            <button
              type="button"
              onClick={downloadDeviceImportTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-xl text-neutral-800 hover:bg-neutral-50"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              Download Template .xlsx
            </button>
          </div>

          {/* Input Zone */}
          {tab === 'excel' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleExcelFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-neutral-900 bg-neutral-50'
                  : 'border-neutral-200 hover:border-neutral-400 bg-neutral-50/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleExcelFile(f);
                  e.target.value = '';
                }}
              />
              <Upload className="w-6 h-6 text-neutral-500 mx-auto mb-2" />
              <div className="text-sm font-medium text-neutral-900">
                {fileName ? `File dimuat: ${fileName}` : 'Pilih atau tarik file Excel (.xlsx / .xls / .csv) ke sini'}
              </div>
              <div className="text-xs text-neutral-500 mt-1">
                Kolom didukung: <span className="font-mono">Model</span> / <span className="font-mono">Nama Tipe HP</span>,{' '}
                <span className="font-mono">Image_URL</span> / <span className="font-mono">Link Gambar</span> (opsional: Brand, Series, Variant, Notes)
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={4}
                aria-label="Paste phone names and image URLs"
                placeholder={`Contoh (copy-paste dari Excel / Sheets atau pisahkan koma):\niPhone 16 Pro Max, https://contoh.com/iphone-16-pro-max.png\nSamsung\tGalaxy S25 Ultra\thttps://contoh.com/s25-ultra.jpg\nVivo X200 Pro, https://contoh.com/vivo-x200-pro.webp`}
                className="w-full p-3 text-xs font-mono border border-neutral-200 rounded-xl focus:border-blue-600 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleParsePaste}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800"
                >
                  <Globe className="w-3.5 h-3.5" />
                  Muat ke Tabel Preview
                </button>
              </div>
            </div>
          )}

          {parseError && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Preview Table */}
          {rows.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-medium text-neutral-800 tabular-nums">
                  {rows.length} baris ditemukan · {selectedReadyCount} dipilih
                  {successRows.length > 0 && (
                    <span className="text-emerald-700 ml-2">· {successRows.length} terunduh</span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-neutral-500">
                  <button type="button" onClick={() => toggleAll(true)} className="hover:text-neutral-900">
                    Pilih semua valid
                  </button>
                  <button type="button" onClick={() => toggleAll(false)} className="hover:text-neutral-900">
                    Hapus centang
                  </button>
                </div>
              </div>

              <div className="border border-neutral-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-[300px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-neutral-50 border-b border-neutral-200 sticky top-0 z-10 text-neutral-500">
                      <tr>
                        <th className="py-2 px-3 w-8">#</th>
                        <th className="py-2 px-2 w-12">Foto</th>
                        <th className="py-2 px-2 w-28">Brand</th>
                        <th className="py-2 px-2 min-w-[160px]">Nama Tipe HP</th>
                        <th className="py-2 px-2 min-w-[220px]">Link Gambar (HTTP/HTTPS)</th>
                        <th className="py-2 px-3 w-44">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {rows.map((row) => (
                        <tr key={row.uid} className={row.status === 'invalid' ? 'bg-red-50/40' : 'bg-white'}>
                          <td className="py-2 px-3 align-middle">
                            <input
                              type="checkbox"
                              disabled={row.status === 'invalid' || isFetching}
                              checked={row.selected}
                              onChange={(e) => updateRowField(row.uid, { selected: e.target.checked })}
                              className="accent-neutral-900"
                              aria-label={`Select row ${row.rowNumber}`}
                            />
                          </td>
                          <td className="py-2 px-2 align-middle">
                            <div className="w-8 h-12 rounded-md border border-neutral-200 bg-neutral-50 flex items-center justify-center overflow-hidden">
                              {row.previewDataUrl ? (
                                <img
                                  src={row.previewDataUrl}
                                  alt={row.model}
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <Globe className="w-3.5 h-3.5 text-neutral-300" />
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2 align-middle">
                            <select
                              disabled={isFetching}
                              value={row.brand}
                              onChange={(e) => updateRowField(row.uid, { brand: e.target.value as DeviceBrand })}
                              className="w-full px-1.5 py-1 text-xs border border-neutral-200 rounded-md bg-white"
                            >
                              {ALL_BRANDS.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2 align-middle">
                            <input
                              type="text"
                              disabled={isFetching}
                              value={row.model}
                              onChange={(e) => {
                                const nextModel = e.target.value;
                                const validNow =
                                  nextModel.trim().length > 0 &&
                                  /^https?:\/\//i.test(row.imageUrl.trim());
                                updateRowField(row.uid, {
                                  model: nextModel,
                                  valid: validNow,
                                  status: validNow ? 'ready' : 'invalid',
                                  selected: validNow ? true : false,
                                  fetchError: validNow ? undefined : 'Periksa model dan URL.',
                                });
                              }}
                              className="w-full px-2 py-1 text-xs border border-neutral-200 rounded-md"
                            />
                          </td>
                          <td className="py-2 px-2 align-middle">
                            <input
                              type="url"
                              disabled={isFetching}
                              value={row.imageUrl}
                              onChange={(e) => {
                                const nextUrl = e.target.value;
                                const validNow =
                                  row.model.trim().length > 0 &&
                                  /^https?:\/\//i.test(nextUrl.trim());
                                updateRowField(row.uid, {
                                  imageUrl: nextUrl,
                                  valid: validNow,
                                  status: validNow ? 'ready' : 'invalid',
                                  selected: validNow ? true : false,
                                  previewDataUrl: undefined,
                                  fetchError: validNow ? undefined : 'URL harus diawali http:// atau https://',
                                });
                              }}
                              className="w-full px-2 py-1 text-[11px] font-mono border border-neutral-200 rounded-md"
                            />
                          </td>
                          <td className="py-2 px-3 align-middle">
                            {row.status === 'ready' && (
                              <span className="text-neutral-600">Siap diunduh</span>
                            )}
                            {row.status === 'fetching' && (
                              <span className="inline-flex items-center gap-1 text-blue-700">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                Fetching...
                              </span>
                            )}
                            {row.status === 'success' && (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Terunduh
                              </span>
                            )}
                            {(row.status === 'error' || row.status === 'invalid') && (
                              <span
                                className="inline-flex items-start gap-1 text-red-600 leading-tight"
                                title={row.fetchError}
                              >
                                <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                                <span className="line-clamp-2">{row.fetchError || 'Invalid'}</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-neutral-200 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              checked={openFirstAfter}
              onChange={(e) => setOpenFirstAfter(e.target.checked)}
              className="accent-neutral-900"
            />
            <span>Buka perangkat pertama di Calibration Editor setelah impor</span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isFetching}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-neutral-200 bg-white rounded-xl hover:bg-neutral-50 disabled:opacity-40"
            >
              Batal
            </button>
            {successRows.length > 0 && !isFetching && (
              <button
                type="button"
                onClick={handleSaveSuccessfulOnly}
                className="px-4 py-2 text-xs font-medium bg-emerald-700 text-white rounded-xl hover:bg-emerald-800"
              >
                Simpan yang Berhasil ({successRows.length})
              </button>
            )}
            <button
              type="button"
              disabled={isFetching || selectedReadyCount === 0}
              onClick={() => void handleFetchAndImport()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 disabled:opacity-40"
            >
              {isFetching ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Mengunduh Gambar...
                </>
              ) : (
                <>
                  <Globe className="w-3.5 h-3.5" />
                  Fetch &amp; Import ({selectedReadyCount})
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
