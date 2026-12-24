import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Copy,
  FileSpreadsheet,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  ArtworkItem,
  BackgroundPreset,
  BatchJob,
  BatchQueueItem,
  CombinationMode,
  CustomMappingPair,
  CutoutMode,
  DeviceProfile,
  ExportFormat,
  FitMode,
  RenderResult,
  ResolutionPreset,
  VinylFinish,
} from '../types/studio';
import {
  buildSkuCode,
  createMappingExcelBuffer,
  downloadMappingExcel,
} from '../utils/excelExport';
import {
  buildCombinationPairs,
  buildOutputFilename,
  canExportFinal,
  getDeviceDisplayName,
} from '../utils/geometry';
import { renderFlat2DMockup } from '../utils/renderer';
import { triggerFileDownload } from '../utils/storage';

interface BatchGeneratorViewProps {
  devices: DeviceProfile[];
  artworks: ArtworkItem[];
  defaultResolution: ResolutionPreset;
  defaultFitMode: FitMode;
  defaultBackground: BackgroundPreset;
  defaultBackgroundColor: string;
  defaultFormat: ExportFormat;
  outputPattern: string;
  onAddRenderResult: (result: RenderResult) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const MODE_LABELS: Record<CombinationMode, string> = {
  single: 'Single',
  one_to_many: '1 Artwork × Many Devices',
  many_to_one: 'Many Artworks × 1 Device',
  full_matrix: 'Full Matrix',
  custom: 'Custom Mapping',
};

export const BatchGeneratorView: React.FC<BatchGeneratorViewProps> = ({
  devices,
  artworks,
  defaultResolution,
  defaultFitMode,
  defaultBackground,
  defaultBackgroundColor,
  defaultFormat,
  outputPattern,
  onAddRenderResult,
  onToast,
}) => {
  const [mode, setMode] = useState<CombinationMode>('full_matrix');
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>(() =>
    devices.slice(0, 2).map((d) => d.id)
  );
  const [selectedArtworkIds, setSelectedArtworkIds] = useState<string[]>(() =>
    artworks.slice(0, 3).map((a) => a.id)
  );
  const [customMappings, setCustomMappings] = useState<CustomMappingPair[]>(() =>
    devices[0] && artworks[0]
      ? [{ id: 'map-1', artworkId: artworks[0].id, deviceId: devices[0].id }]
      : []
  );
  const [fitMode, setFitMode] = useState<FitMode>(defaultFitMode);
  const [cutoutMode, setCutoutMode] = useState<CutoutMode>('per_lens');
  const [vinylFinish, setVinylFinish] = useState<VinylFinish>('satin');
  const [resolution, setResolution] = useState<ResolutionPreset>(defaultResolution);
  const [backgroundPreset, setBackgroundPreset] = useState<BackgroundPreset>(defaultBackground);
  const [format, setFormat] = useState<ExportFormat>(defaultFormat);
  const [allowPreview, setAllowPreview] = useState(true);
  const [job, setJob] = useState<BatchJob | null>(null);
  const [generatedOutputs, setGeneratedOutputs] = useState<Map<string, { filename: string; dataUrl: string; result: RenderResult }>>(new Map());
  const [isZipping, setIsZipping] = useState(false);

  const pausedRef = useRef(false);
  const cancelledRef = useRef(false);
  const runningRef = useRef(false);

  const pairs = useMemo(
    () => buildCombinationPairs(mode, selectedDeviceIds, selectedArtworkIds, customMappings),
    [mode, selectedDeviceIds, selectedArtworkIds, customMappings]
  );

  useEffect(() => {
    setSelectedDeviceIds((prev) => prev.filter((id) => devices.some((d) => d.id === id)));
  }, [devices]);

  useEffect(() => {
    setSelectedArtworkIds((prev) => prev.filter((id) => artworks.some((a) => a.id === id)));
  }, [artworks]);

  const appendLog = (line: string) => {
    const stamp = new Date().toLocaleTimeString('en-US', { hour12: false });
    setJob((curr) => (curr ? { ...curr, logs: [...curr.logs, `[${stamp}] ${line}`] } : curr));
  };

  const runQueue = async (initialItems: BatchQueueItem[], batchId: string, resetOutputs: boolean) => {
    if (runningRef.current) return;
    runningRef.current = true;
    pausedRef.current = false;
    cancelledRef.current = false;

    const localMap = resetOutputs ? new Map<string, { filename: string; dataUrl: string; result: RenderResult }>() : new Map(generatedOutputs);
    if (resetOutputs) setGeneratedOutputs(new Map());

    let doneCount = initialItems.filter((i) => i.status === 'done').length;
    let failCount = 0;

    setJob((curr) =>
      curr
        ? { ...curr, status: 'running', completed: doneCount, failed: failCount }
        : {
            id: batchId,
            name: `Batch ${MODE_LABELS[mode]}`,
            mode,
            status: 'running',
            total: initialItems.length,
            completed: doneCount,
            failed: 0,
            items: initialItems,
            logs: [`Queued ${initialItems.length} mockup renders (${MODE_LABELS[mode]}).`],
            startedAt: new Date().toISOString(),
          }
    );

    for (let idx = 0; idx < initialItems.length; idx += 1) {
      const item = initialItems[idx];
      if (item.status === 'done') continue;

      while (pausedRef.current && !cancelledRef.current) {
        await new Promise((r) => setTimeout(r, 150));
      }
      if (cancelledRef.current) {
        setJob((curr) => (curr ? { ...curr, status: 'cancelled', finishedAt: new Date().toISOString() } : curr));
        appendLog('Batch cancelled by user.');
        break;
      }

      const dev = devices.find((d) => d.id === item.deviceId);
      const art = artworks.find((a) => a.id === item.artworkId);

      setJob((curr) =>
        curr
          ? {
              ...curr,
              items: curr.items.map((x) => (x.id === item.id ? { ...x, status: 'rendering', error: undefined } : x)),
            }
          : curr
      );

      if (!dev || !art) {
        failCount += 1;
        setJob((curr) =>
          curr
            ? {
                ...curr,
                failed: failCount,
                items: curr.items.map((x) =>
                  x.id === item.id ? { ...x, status: 'failed', error: 'Missing device or artwork.' } : x
                ),
              }
            : curr
        );
        appendLog(`FAILED ${item.artworkName} × ${item.deviceLabel}: missing asset.`);
        continue;
      }

      if (!canExportFinal(dev, allowPreview)) {
        failCount += 1;
        setJob((curr) =>
          curr
            ? {
                ...curr,
                failed: failCount,
                items: curr.items.map((x) =>
                  x.id === item.id
                    ? { ...x, status: 'failed', error: 'Unvalidated profile blocked (enable preview to override).' }
                    : x
                ),
              }
            : curr
        );
        appendLog(`SKIPPED ${item.artworkName} × ${item.deviceLabel}: profile not validated.`);
        continue;
      }

      try {
        const rendered = await renderFlat2DMockup(dev, art.dataUrl, {
          fitMode,
          backgroundPreset,
          backgroundColor: defaultBackgroundColor,
          resolution,
          format,
          jpgQuality: 0.92,
          allowUnvalidatedPreview: allowPreview,
          showMaskOverlay: false,
          preserveRefInCutouts: true,
          showBodyOutline: true,
          cutoutMode,
          vinylFinish,
          artworkOpacity: 1,
          artworkScale: 1,
          artworkOffsetX: 0,
          artworkOffsetY: 0,
        });

        const filename = buildOutputFilename(dev.brand, dev.model, art.name, format, outputPattern);
        const resultId = `rnd-${Date.now().toString(36)}-${idx}`;
        const result: RenderResult = {
          id: resultId,
          batchId,
          skuCode: buildSkuCode(dev.brand, dev.model, art.name, idx),
          deviceId: dev.id,
          deviceLabel: getDeviceDisplayName(dev),
          brand: dev.brand,
          series: dev.series,
          model: dev.model,
          variant: dev.variant,
          artworkId: art.id,
          artworkName: art.name,
          artworkFilename: art.filename,
          category: art.category,
          outputUrl: rendered.dataUrl,
          outputFilename: filename,
          format,
          width: rendered.width,
          height: rendered.height,
          fitMode,
          cutoutMode,
          vinylFinish,
          engineLabel: 'Flat 2D Local',
          backgroundPreset,
          promptInstruction: `Batch (${MODE_LABELS[mode]}): apply ${art.name} to ${dev.model} (${cutoutMode === 'per_lens' ? 'Per-Lens Wrap' : 'Full Island Cutout'}).`,
          referenceSummary: [`Device: ${getDeviceDisplayName(dev)}`, `Artwork: ${art.filename}`],
          validatedProfile: dev.validated,
          isDemoProfile: dev.isDemo,
          isPreviewOnly: !dev.validated,
          createdAt: new Date().toISOString(),
        };

        localMap.set(resultId, { filename, dataUrl: rendered.dataUrl, result });
        setGeneratedOutputs(new Map(localMap));
        onAddRenderResult(result);

        // Save asynchronously to local server folder data/outputs/<brand>/<model>/
        fetch('/api/outputs/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ relativePath: filename, dataUrl: rendered.dataUrl }),
        }).catch(() => {});

        doneCount += 1;
        setJob((curr) =>
          curr
            ? {
                ...curr,
                completed: doneCount,
                items: curr.items.map((x) =>
                  x.id === item.id ? { ...x, status: 'done', outputId: resultId, outputFilename: filename } : x
                ),
              }
            : curr
        );
        appendLog(`DONE ${filename} (${rendered.width}×${rendered.height})`);

        // Yield to keep UI responsive and memory low for large 100+ batches
        await new Promise((r) => setTimeout(r, 25));
      } catch (err) {
        failCount += 1;
        const msg = err instanceof Error ? err.message : 'Render error';
        setJob((curr) =>
          curr
            ? {
                ...curr,
                failed: failCount,
                items: curr.items.map((x) => (x.id === item.id ? { ...x, status: 'failed', error: msg } : x)),
              }
            : curr
        );
        appendLog(`FAILED ${item.artworkName} × ${item.deviceLabel}: ${msg}`);
      }
    }

    if (!cancelledRef.current) {
      setJob((curr) =>
        curr ? { ...curr, status: 'completed', finishedAt: new Date().toISOString() } : curr
      );
      appendLog(`Batch finished: ${doneCount} completed, ${failCount} failed.`);
      onToast(`Batch completed: ${doneCount} rendered, ${failCount} failed.`, failCount > 0 ? 'info' : 'success');
    }
    runningRef.current = false;
  };

  const handleStart = () => {
    if (pairs.length === 0) {
      onToast('Select at least 1 device and 1 artwork.', 'error');
      return;
    }
    const batchId = `batch-${Date.now().toString(36)}`;
    const queueItems: BatchQueueItem[] = pairs.map((p, i) => {
      const dev = devices.find((d) => d.id === p.deviceId);
      const art = artworks.find((a) => a.id === p.artworkId);
      return {
        id: `${batchId}-${i}`,
        deviceId: p.deviceId,
        deviceLabel: dev ? getDeviceDisplayName(dev) : p.deviceId,
        artworkId: p.artworkId,
        artworkName: art ? art.name : p.artworkId,
        status: 'queued',
      };
    });
    void runQueue(queueItems, batchId, true);
  };

  const handleRetryFailed = () => {
    if (!job) return;
    const resetItems = job.items.map((i) => (i.status === 'failed' ? { ...i, status: 'queued' as const, error: undefined } : i));
    setJob({ ...job, items: resetItems, failed: 0 });
    void runQueue(resetItems, job.id, false);
  };

  const handleDownloadZip = async () => {
    if (generatedOutputs.size === 0) return;
    setIsZipping(true);
    try {
      const zip = new JSZip();
      const allResults: RenderResult[] = [];
      for (const entry of generatedOutputs.values()) {
        const comma = entry.dataUrl.indexOf(',');
        const b64 = comma >= 0 ? entry.dataUrl.slice(comma + 1) : entry.dataUrl;
        zip.file(entry.filename, b64, { base64: true });
        allResults.push(entry.result);
      }
      // Automatically bundle full Excel mapping workbook inside ZIP
      const xlsxBytes = createMappingExcelBuffer(allResults);
      zip.file('mapping.xlsx', xlsxBytes);

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      triggerFileDownload(url, `garskin_batch_${Date.now()}.zip`);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      onToast(`Exported ${generatedOutputs.size} mockups + mapping.xlsx into ZIP.`, 'success');
    } catch {
      onToast('Failed to build ZIP archive.', 'error');
    } finally {
      setIsZipping(false);
    }
  };

  const progressPct = job && job.total > 0 ? Math.round(((job.completed + job.failed) / job.total) * 100) : 0;

  return (
    <div className="h-full overflow-y-auto bg-white p-6 lg:p-10">
      <div className="max-w-[1160px] mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight text-neutral-900">Batch Generator</h1>
            <p className="text-sm text-neutral-500 mt-1">
              Queue sequential Flat 2D renders across multiple artworks and device profiles without exhausting memory.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {generatedOutputs.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const rows = Array.from(generatedOutputs.values()).map((e) => e.result);
                    downloadMappingExcel(rows, `garskin_batch_mapping_${Date.now()}.xlsx`);
                    onToast(`Exported ${rows.length} rows to Excel (.xlsx).`, 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-neutral-200 rounded-xl hover:bg-neutral-50 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  Export Excel (.xlsx)
                </button>
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={handleDownloadZip}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-neutral-200 rounded-xl hover:bg-neutral-50 whitespace-nowrap"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {isZipping ? 'Packing ZIP...' : `ZIP + Excel (${generatedOutputs.size})`}
                </button>
              </>
            )}
            <button
              type="button"
              disabled={pairs.length === 0 || job?.status === 'running' || job?.status === 'paused'}
              onClick={handleStart}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 disabled:bg-neutral-300 whitespace-nowrap tabular-nums"
            >
              <Play className="w-3.5 h-3.5" />
              Start Batch ({pairs.length})
            </button>
          </div>
        </div>

        {/* Mode Segmented Selector */}
        <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-xl overflow-x-auto w-fit max-w-full">
          {(Object.keys(MODE_LABELS) as CombinationMode[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setMode(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                mode === k ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {MODE_LABELS[k]}
            </button>
          ))}
        </div>

        {/* Selection Columns */}
        {mode !== 'custom' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Devices selector */}
            <div className="border border-neutral-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-neutral-900 tabular-nums">
                  Devices ({selectedDeviceIds.length}/{devices.length})
                </h2>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedDeviceIds(devices.map((d) => d.id))}
                    className="text-blue-600 hover:underline"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDeviceIds([])}
                    className="text-neutral-500 hover:text-neutral-900"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {devices.map((dev) => {
                  const checked = selectedDeviceIds.includes(dev.id);
                  return (
                    <label
                      key={dev.id}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl border cursor-pointer transition-colors ${
                        checked ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-100 hover:bg-neutral-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedDeviceIds((prev) =>
                            prev.includes(dev.id) ? prev.filter((id) => id !== dev.id) : [...prev, dev.id]
                          )
                        }
                        className="accent-neutral-900"
                      />
                      <span className="text-xs font-medium text-neutral-900 flex-1 truncate">
                        {getDeviceDisplayName(dev)}
                      </span>
                      <span className="text-[11px] text-neutral-500 whitespace-nowrap">
                        {dev.validated ? 'Validated' : dev.isDemo ? 'DEMO' : 'Draft'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Artworks selector */}
            <div className="border border-neutral-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-neutral-900 tabular-nums">
                  Artworks ({selectedArtworkIds.length}/{artworks.length})
                </h2>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedArtworkIds(artworks.map((a) => a.id))}
                    className="text-blue-600 hover:underline"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedArtworkIds([])}
                    className="text-neutral-500 hover:text-neutral-900"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {artworks.map((art) => {
                  const checked = selectedArtworkIds.includes(art.id);
                  return (
                    <label
                      key={art.id}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl border cursor-pointer transition-colors ${
                        checked ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-100 hover:bg-neutral-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedArtworkIds((prev) =>
                            prev.includes(art.id) ? prev.filter((id) => id !== art.id) : [...prev, art.id]
                          )
                        }
                        className="accent-neutral-900"
                      />
                      <img
                        src={art.dataUrl}
                        alt={art.name}
                        referrerPolicy="no-referrer"
                        className="w-6 h-10 object-cover rounded border border-neutral-200 shrink-0"
                      />
                      <span className="text-xs font-medium text-neutral-900 flex-1 truncate">{art.name}</span>
                      <span className="text-[11px] text-neutral-500">{art.category}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="border border-neutral-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900">Custom Artwork-to-Device Mapping</h2>
              <button
                type="button"
                onClick={() =>
                  setCustomMappings((prev) => [
                    ...prev,
                    {
                      id: `map-${Date.now().toString(36)}`,
                      artworkId: artworks[0]?.id ?? '',
                      deviceId: devices[0]?.id ?? '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-neutral-100 hover:bg-neutral-200 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Pair
              </button>
            </div>
            <div className="space-y-2">
              {customMappings.map((pair) => (
                <div key={pair.id} className="flex items-center gap-2">
                  <select
                    value={pair.artworkId}
                    onChange={(e) =>
                      setCustomMappings((prev) =>
                        prev.map((p) => (p.id === pair.id ? { ...p, artworkId: e.target.value } : p))
                      )
                    }
                    className="flex-1 px-3 py-2 text-xs border border-neutral-200 rounded-lg bg-white"
                  >
                    {artworks.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-neutral-400">→</span>
                  <select
                    value={pair.deviceId}
                    onChange={(e) =>
                      setCustomMappings((prev) =>
                        prev.map((p) => (p.id === pair.id ? { ...p, deviceId: e.target.value } : p))
                      )
                    }
                    className="flex-1 px-3 py-2 text-xs border border-neutral-200 rounded-lg bg-white"
                  >
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {getDeviceDisplayName(d)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label="Remove mapping pair"
                    onClick={() => setCustomMappings((prev) => prev.filter((p) => p.id !== pair.id))}
                    className="p-2 text-neutral-400 hover:text-red-600 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Batch Render Settings Bar */}
        <div className="border border-neutral-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 bg-neutral-50/70">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2">
              <span className="text-neutral-500">Cutout</span>
              <select
                value={cutoutMode}
                onChange={(e) => setCutoutMode(e.target.value as CutoutMode)}
                className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
              >
                <option value="per_lens">Per-Lens Wrap</option>
                <option value="full_island">Full Island</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-neutral-500">Finish</span>
              <select
                value={vinylFinish}
                onChange={(e) => setVinylFinish(e.target.value as VinylFinish)}
                className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
              >
                <option value="satin">Satin</option>
                <option value="matte">Matte</option>
                <option value="glossy">Glossy</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-neutral-500">Fit</span>
              <select
                value={fitMode}
                onChange={(e) => setFitMode(e.target.value as FitMode)}
                className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
              >
                <option value="fill">Fill</option>
                <option value="fit">Fit</option>
                <option value="crop">Crop</option>
                <option value="stretch">Stretch (!)</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-neutral-500">Resolution</span>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as ResolutionPreset)}
                className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
              >
                <option value="1K">1K</option>
                <option value="2K">2K</option>
                <option value="4K">4K</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-neutral-500">Background</span>
              <select
                value={backgroundPreset}
                onChange={(e) => setBackgroundPreset(e.target.value as BackgroundPreset)}
                className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
              >
                <option value="white">White</option>
                <option value="light_gray">Light Gray</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-neutral-500">Format</span>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as ExportFormat)}
                className="px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg"
              >
                <option value="png">PNG</option>
                <option value="jpg">JPG</option>
              </select>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowPreview}
                onChange={(e) => setAllowPreview(e.target.checked)}
                className="accent-blue-600"
              />
              <span className="text-neutral-700">Include unvalidated preview profiles</span>
            </label>
          </div>
          <div className="text-xs font-medium text-neutral-900 tabular-nums whitespace-nowrap">
            Estimate: {pairs.length} {pairs.length === 1 ? 'mockup' : 'mockups'}
          </div>
        </div>

        {/* Active Job Progress & Queue Controls */}
        {job && (
          <div className="border border-neutral-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">
                  {job.name} · {job.status.toUpperCase()}
                </h2>
                <div className="text-xs text-neutral-500 tabular-nums mt-0.5">
                  Queued {job.total} · Completed {job.completed} · Failed {job.failed}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {job.status === 'running' && (
                  <button
                    type="button"
                    onClick={() => {
                      pausedRef.current = true;
                      setJob((c) => (c ? { ...c, status: 'paused' } : c));
                      appendLog('Paused queue.');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                )}
                {job.status === 'paused' && (
                  <button
                    type="button"
                    onClick={() => {
                      pausedRef.current = false;
                      setJob((c) => (c ? { ...c, status: 'running' } : c));
                      appendLog('Resumed queue.');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </button>
                )}
                {(job.status === 'running' || job.status === 'paused') && (
                  <button
                    type="button"
                    onClick={() => {
                      cancelledRef.current = true;
                      pausedRef.current = false;
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
                  >
                    <Square className="w-3 h-3" />
                    Cancel
                  </button>
                )}
                {job.failed > 0 && job.status !== 'running' && (
                  <button
                    type="button"
                    onClick={handleRetryFailed}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Failed
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(job.logs.join('\n')).catch(() => {});
                    onToast('Batch log copied to clipboard.', 'success');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Log
                </button>
              </div>
            </div>

            <div className="h-2 bg-neutral-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <pre className="bg-neutral-950 text-neutral-200 text-[11px] font-mono rounded-xl p-4 max-h-48 overflow-y-auto whitespace-pre-wrap">
              {job.logs.join('\n')}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
