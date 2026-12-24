import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { Archive, Download, FileSpreadsheet, Search, Trash2 } from 'lucide-react';
import type { RenderResult } from '../types/studio';
import { createMappingExcelBuffer, downloadMappingExcel } from '../utils/excelExport';
import { triggerFileDownload } from '../utils/storage';

interface HistoryViewProps {
  history: RenderResult[];
  onDeleteResult: (id: string) => void;
  onClearHistory: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onDeleteResult,
  onClearHistory,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('All');
  const [isZipping, setIsZipping] = useState(false);

  const brands = useMemo(() => ['All', ...Array.from(new Set(history.map((h) => h.brand)))], [history]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (brandFilter !== 'All' && item.brand !== brandFilter) return false;
      if (!q) return true;
      return `${item.deviceLabel} ${item.artworkName} ${item.outputFilename}`.toLowerCase().includes(q);
    });
  }, [history, search, brandFilter]);

  const handleExportAllZip = async () => {
    if (filtered.length === 0) return;
    setIsZipping(true);
    try {
      const zip = new JSZip();
      for (const r of filtered) {
        const comma = r.outputUrl.indexOf(',');
        const b64 = comma >= 0 ? r.outputUrl.slice(comma + 1) : r.outputUrl;
        zip.file(r.outputFilename, b64, { base64: true });
      }
      // Include real Excel mapping workbook inside the exported archive
      const xlsxBytes = createMappingExcelBuffer(filtered);
      zip.file('mapping.xlsx', xlsxBytes);

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      triggerFileDownload(url, `garskin_history_export_${Date.now()}.zip`);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      onToast(`Exported ${filtered.length} renders + mapping.xlsx as ZIP.`, 'success');
    } catch {
      onToast('Could not create ZIP export.', 'error');
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-white p-6 lg:p-10">
      <div className="max-w-[1160px] mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight text-neutral-900">Render History</h1>
            <p className="text-sm text-neutral-500 mt-1 tabular-nums">
              {history.length} locally saved catalog renders.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {filtered.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    downloadMappingExcel(filtered);
                    onToast(`Exported ${filtered.length} mapping rows to Excel (.xlsx).`, 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-neutral-200 rounded-xl hover:bg-neutral-50 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  Export Excel (.xlsx)
                </button>
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={handleExportAllZip}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 whitespace-nowrap"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {isZipping ? 'Packing...' : `Export ZIP + Excel (${filtered.length})`}
                </button>
              </>
            )}
            {history.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="px-3.5 py-2 text-xs font-medium text-red-600 border border-red-200 rounded-xl hover:bg-red-50 whitespace-nowrap"
              >
                Clear History
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rendered outputs..."
              aria-label="Search render history"
              className="w-full pl-10 pr-4 py-2 text-sm border border-neutral-200 rounded-xl"
            />
          </div>
          <select
            aria-label="Filter history by brand"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white"
          >
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        <div className="border border-neutral-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500">
              <tr>
                <th className="py-3 px-4 font-medium">Preview</th>
                <th className="py-3 px-4 font-medium">Artwork</th>
                <th className="py-3 px-4 font-medium">Device</th>
                <th className="py-3 px-4 font-medium">Resolution</th>
                <th className="py-3 px-4 font-medium">Profile</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-neutral-50/60">
                  <td className="py-2.5 px-4">
                    <img
                      src={r.outputUrl}
                      alt={r.artworkName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-14 object-contain bg-neutral-100 rounded border border-neutral-200 p-0.5"
                    />
                  </td>
                  <td className="py-2.5 px-4 font-medium text-neutral-900">{r.artworkName}</td>
                  <td className="py-2.5 px-4 text-neutral-600">{r.deviceLabel}</td>
                  <td className="py-2.5 px-4 font-mono text-neutral-600 tabular-nums">
                    {r.width}×{r.height} · {r.format.toUpperCase()}
                  </td>
                  <td className="py-2.5 px-4 text-neutral-600">
                    {r.validatedProfile ? 'Validated' : r.isDemoProfile ? 'DEMO Preview' : 'Preview'}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      aria-label={`Download ${r.artworkName}`}
                      onClick={() => triggerFileDownload(r.outputUrl, r.outputFilename.replace(/\//g, '_'))}
                      className="p-1.5 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg mr-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${r.artworkName}`}
                      onClick={() => onDeleteResult(r.id)}
                      className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="py-12 text-center text-sm text-neutral-500">
              No render history entries found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
