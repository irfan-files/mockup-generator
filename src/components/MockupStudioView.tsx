import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  Layers,
  RotateCcw,
  Search,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ArtworkItem,
  BackgroundPreset,
  CutoutMode,
  DeviceProfile,
  ExportFormat,
  FitMode,
  ImageReferenceItem,
  ImageReferenceRole,
  PromptPreset,
  RenderEngineId,
  RenderResult,
  ResolutionPreset,
  VinylFinish,
} from '../types/studio';
import { StudioComposer, type StudioMode } from './StudioComposer';
import { triggerFileDownload } from '../utils/storage';

interface MockupStudioViewProps {
  devices: DeviceProfile[];
  artworks: ArtworkItem[];
  references: ImageReferenceItem[];
  history: RenderResult[];
  selectedDeviceIds: string[];
  onToggleDevice: (id: string) => void;
  onSelectOnlyDevice: (id: string) => void;
  onAddReferences: (files: File[], role?: ImageReferenceRole) => void;
  onAddLibraryReference: (item: {
    name: string;
    role: ImageReferenceRole;
    dataUrl: string;
    width: number;
    height: number;
    linkedDeviceId?: string;
    linkedArtworkId?: string;
  }) => void;
  onUpdateReferenceRole: (id: string, role: ImageReferenceRole) => void;
  onReplaceReference: (id: string, file: File) => void;
  onRemoveReference: (id: string) => void;
  onReorderReference: (id: string, direction: 'left' | 'right') => void;
  prompt: string;
  onPromptChange: (v: string) => void;
  promptPresets: PromptPreset[];
  onSavePreset: (name: string, instruction: string) => void;
  engine: RenderEngineId;
  onEngineChange: (e: RenderEngineId) => void;
  resolution: ResolutionPreset;
  onResolutionChange: (r: ResolutionPreset) => void;
  fitMode: FitMode;
  onFitModeChange: (f: FitMode) => void;
  backgroundPreset: BackgroundPreset;
  onBackgroundPresetChange: (b: BackgroundPreset) => void;
  backgroundColor: string;
  onBackgroundColorChange: (hex: string) => void;
  format: ExportFormat;
  onFormatChange: (fmt: ExportFormat) => void;
  cutoutMode: CutoutMode;
  onCutoutModeChange: (c: CutoutMode) => void;
  vinylFinish: VinylFinish;
  onVinylFinishChange: (v: VinylFinish) => void;
  allowUnvalidatedPreview: boolean;
  onAllowUnvalidatedPreviewChange: (v: boolean) => void;
  showMaskOverlay: boolean;
  onShowMaskOverlayChange: (v: boolean) => void;
  showBodyOutline: boolean;
  onShowBodyOutlineChange: (v: boolean) => void;
  maxRefs: number;
  mode: StudioMode;
  onModeChange: (m: StudioMode) => void;
  isRendering: boolean;
  onGenerate: () => void;
  onDeleteResult: (id: string) => void;
  onOpenCalibration: (deviceId: string) => void;
  onGoToBatch: () => void;
}

export const MockupStudioView: React.FC<MockupStudioViewProps> = ({
  devices,
  artworks,
  references,
  history,
  selectedDeviceIds,
  onToggleDevice,
  onSelectOnlyDevice,
  onAddReferences,
  onAddLibraryReference,
  onUpdateReferenceRole,
  onReplaceReference,
  onRemoveReference,
  onReorderReference,
  prompt,
  onPromptChange,
  promptPresets,
  onSavePreset,
  engine,
  onEngineChange,
  resolution,
  onResolutionChange,
  fitMode,
  onFitModeChange,
  backgroundPreset,
  onBackgroundPresetChange,
  backgroundColor,
  onBackgroundColorChange,
  format,
  onFormatChange,
  cutoutMode,
  onCutoutModeChange,
  vinylFinish,
  onVinylFinishChange,
  allowUnvalidatedPreview,
  onAllowUnvalidatedPreviewChange,
  showMaskOverlay,
  onShowMaskOverlayChange,
  showBodyOutline,
  onShowBodyOutlineChange,
  maxRefs,
  mode,
  onModeChange,
  isRendering,
  onGenerate,
  onDeleteResult,
  onOpenCalibration,
  onGoToBatch,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'validated' | 'preview'>('all');
  const [inspectResult, setInspectResult] = useState<RenderResult | null>(null);
  const [compareSlider, setCompareSlider] = useState(100);
  const [showRefOverlay, setShowRefOverlay] = useState(false);

  const brands = useMemo(() => {
    const set = new Set<string>(history.map((h) => h.brand));
    return ['All', ...Array.from(set)];
  }, [history]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (brandFilter !== 'All' && item.brand !== brandFilter) return false;
      if (statusFilter === 'validated' && !item.validatedProfile) return false;
      if (statusFilter === 'preview' && item.validatedProfile) return false;
      if (!q) return true;
      return (
        item.deviceLabel.toLowerCase().includes(q) ||
        item.artworkName.toLowerCase().includes(q) ||
        item.promptInstruction.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q)
      );
    });
  }, [history, searchQuery, brandFilter, statusFilter]);

  // Group renders by date label (like "Dec 24")
  const grouped = useMemo(() => {
    const map = new Map<string, RenderResult[]>();
    for (const r of filteredHistory) {
      const date = new Date(r.createdAt);
      const label = Number.isNaN(date.getTime())
        ? 'Recent'
        : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const list = map.get(label) ?? [];
      list.push(r);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [filteredHistory]);

  const inspectedDevice = useMemo(() => {
    if (!inspectResult) return null;
    return devices.find((d) => d.id === inspectResult.deviceId) ?? null;
  }, [inspectResult, devices]);

  return (
    <div className="relative flex flex-col h-full bg-white">
      {/* Scrollable Feed Area */}
      <div className="flex-1 overflow-y-auto px-6 lg:px-10 pt-5 pb-[280px]">
        <div className="max-w-[1140px] mx-auto">
          {/* Header & Tabs matching screenshot layout */}
          <div className="mb-4">
            <h1 className="text-[24px] font-semibold tracking-tight text-neutral-900">
              Mockup Studio
            </h1>
            <div className="flex items-center gap-5 border-b border-neutral-200 mt-2">
              <span className="pb-2 text-sm font-medium text-neutral-900 border-b-2 border-neutral-900 whitespace-nowrap">
                Feed &amp; Output
              </span>
              <button
                type="button"
                onClick={onGoToBatch}
                className="pb-2 text-sm font-medium text-neutral-500 hover:text-neutral-900 whitespace-nowrap"
              >
                Batch Queue
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selectedDeviceIds[0] || devices[0]?.id;
                  if (target) onOpenCalibration(target);
                }}
                className="pb-2 text-sm font-medium text-neutral-500 hover:text-neutral-900 whitespace-nowrap"
              >
                Calibrate Template
              </button>
            </div>
          </div>

          {/* Search Bar & Interactive Filters */}
          <div className="flex flex-wrap items-center gap-2.5 mb-5">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search mockups by device, artwork, or instruction..."
                aria-label="Search mockups"
                className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-neutral-200 rounded-xl focus:border-blue-600 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter renders by brand"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-neutral-200 rounded-xl text-neutral-700 hover:bg-neutral-50"
            >
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b === 'All' ? '+ Brand' : `Brand: ${b}`}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter renders by profile validation"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'validated' | 'preview')}
              className="px-3 py-2 text-xs font-medium bg-white border border-neutral-200 rounded-xl text-neutral-700 hover:bg-neutral-50"
            >
              <option value="all">+ Status</option>
              <option value="validated">Validated</option>
              <option value="preview">Preview</option>
            </select>

            <button
              type="button"
              onClick={() => onShowMaskOverlayChange(!showMaskOverlay)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl transition-colors whitespace-nowrap ${
                showMaskOverlay
                  ? 'bg-blue-600 text-white'
                  : 'bg-neutral-900 text-white hover:bg-neutral-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{showMaskOverlay ? 'Mask · On' : 'Source · Flat 2D'}</span>
            </button>

            {(brandFilter !== 'All' || statusFilter !== 'all' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setBrandFilter('All');
                  setStatusFilter('all');
                  setSearchQuery('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs text-neutral-500 hover:text-neutral-900"
              >
                <RotateCcw className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>

          {/* Empty State */}
          {grouped.length === 0 && (
            <div className="border border-dashed border-neutral-200 rounded-2xl py-16 px-6 text-center bg-neutral-50/50">
              <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center mx-auto mb-3">
                <Sliders className="w-5 h-5 text-neutral-500" />
              </div>
              <h2 className="text-base font-semibold text-neutral-900">No mockups yet</h2>
              <p className="text-sm text-neutral-500 mt-1 max-w-md mx-auto">
                Attach a device reference and artwork in the studio composer below, then click the generate arrow to render a Flat 2D catalog mockup.
              </p>
            </div>
          )}

          {/* Render Feed grouped by date */}
          <div className="space-y-8">
            {grouped.map(([dateLabel, items]) => (
              <section key={dateLabel}>
                <h2 className="text-xs font-medium text-neutral-500 mb-3">{dateLabel}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {items.map((item) => (
                    <article
                      key={item.id}
                      className="group bg-white border border-neutral-200/90 rounded-2xl overflow-hidden transition-colors hover:border-neutral-400"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setInspectResult(item);
                          setCompareSlider(100);
                          setShowRefOverlay(false);
                        }}
                        aria-label={`Inspect ${item.artworkName} on ${item.deviceLabel}`}
                        className="relative block w-full h-[270px] bg-white px-3 pt-3 pb-1"
                      >
                        <img
                          src={item.outputUrl}
                          alt={`${item.artworkName} on ${item.deviceLabel}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                        <div className="absolute top-3 right-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <span className="p-1.5 rounded-lg bg-white/95 border border-neutral-200 text-neutral-800 shadow-xs">
                            <Eye className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </button>

                      <div className="px-3.5 py-2.5 bg-white border-t border-neutral-100 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-neutral-900 truncate">
                            {item.artworkName}
                          </div>
                          <div className="text-[11px] text-neutral-500 truncate mt-0.5 tabular-nums">
                            {item.brand} {item.model.replace(/^DEMO\s+/, '')} ·{' '}
                            {item.validatedProfile ? 'Validated' : item.isDemoProfile ? 'DEMO' : 'Preview'}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            aria-label={`Download ${item.artworkName}`}
                            onClick={() =>
                              triggerFileDownload(
                                item.outputUrl,
                                item.outputFilename.replace(/\//g, '_')
                              )
                            }
                            className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete render ${item.artworkName}`}
                            onClick={() => onDeleteResult(item.id)}
                            className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>

      {/* Floating Bottom Composer docked inside Studio view */}
      <div className="absolute inset-x-0 bottom-0 pointer-events-none px-4 sm:px-6 pb-5 pt-8 bg-gradient-to-t from-white via-white/95 to-transparent">
        <div className="pointer-events-auto">
          <StudioComposer
            mode={mode}
            onModeChange={onModeChange}
            devices={devices}
            selectedDeviceIds={selectedDeviceIds}
            onToggleDevice={onToggleDevice}
            onSelectOnlyDevice={onSelectOnlyDevice}
            artworks={artworks}
            references={references}
            onAddReferences={onAddReferences}
            onAddLibraryReference={onAddLibraryReference}
            onUpdateReferenceRole={onUpdateReferenceRole}
            onReplaceReference={onReplaceReference}
            onRemoveReference={onRemoveReference}
            onReorderReference={onReorderReference}
            prompt={prompt}
            onPromptChange={onPromptChange}
            promptPresets={promptPresets}
            onSavePreset={onSavePreset}
            engine={engine}
            onEngineChange={onEngineChange}
            resolution={resolution}
            onResolutionChange={onResolutionChange}
            fitMode={fitMode}
            onFitModeChange={onFitModeChange}
            backgroundPreset={backgroundPreset}
            onBackgroundPresetChange={onBackgroundPresetChange}
            backgroundColor={backgroundColor}
            onBackgroundColorChange={onBackgroundColorChange}
            format={format}
            onFormatChange={onFormatChange}
            cutoutMode={cutoutMode}
            onCutoutModeChange={onCutoutModeChange}
            vinylFinish={vinylFinish}
            onVinylFinishChange={onVinylFinishChange}
            allowUnvalidatedPreview={allowUnvalidatedPreview}
            onAllowUnvalidatedPreviewChange={onAllowUnvalidatedPreviewChange}
            showMaskOverlay={showMaskOverlay}
            onShowMaskOverlayChange={onShowMaskOverlayChange}
            showBodyOutline={showBodyOutline}
            onShowBodyOutlineChange={onShowBodyOutlineChange}
            maxRefs={maxRefs}
            isRendering={isRendering}
            onGenerate={onGenerate}
            onGoToBatch={onGoToBatch}
          />
        </div>
      </div>

      {/* Compare / Inspect Result Modal */}
      {inspectResult && (
        <div
          role="dialog"
          aria-label="Mockup preview and compare"
          className="fixed inset-0 bg-black/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => setInspectResult(null)}
        >
          <div
            className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-200">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-neutral-900 truncate">
                  {inspectResult.artworkName} — {inspectResult.deviceLabel}
                </h3>
                <div className="text-xs text-neutral-500 tabular-nums mt-0.5">
                  {inspectResult.width}×{inspectResult.height}px · {inspectResult.format.toUpperCase()} · {inspectResult.fitMode} fit ·{' '}
                  {inspectResult.cutoutMode === 'full_island' ? 'Full Island' : 'Per-Lens Wrap'} ·{' '}
                  {(inspectResult.vinylFinish ?? 'satin').charAt(0).toUpperCase() + (inspectResult.vinylFinish ?? 'satin').slice(1)} ·{' '}
                  {inspectResult.validatedProfile ? 'Validated Profile' : 'Preview (Unvalidated)'}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close mockup preview"
                onClick={() => setInspectResult(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-[1fr_280px] overflow-hidden">
              <div className="bg-neutral-100 flex flex-col items-center justify-center p-6 overflow-auto">
                <div className="relative h-[56vh] aspect-[1/2] bg-white rounded-xl border border-neutral-200 overflow-hidden shadow-sm">
                  {inspectedDevice?.referenceImageUrl && (
                    <img
                      src={inspectedDevice.referenceImageUrl}
                      alt="Original device reference"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-contain"
                    />
                  )}
                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - compareSlider}% 0 0)` }}
                  >
                    <img
                      src={inspectResult.outputUrl}
                      alt={inspectResult.artworkName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain bg-white"
                    />
                  </div>
                  {showRefOverlay && inspectedDevice && (
                    <svg
                      viewBox="0 0 1 2"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <rect
                        x={inspectedDevice.body.x}
                        y={inspectedDevice.body.y * 2}
                        width={inspectedDevice.body.width}
                        height={inspectedDevice.body.height * 2}
                        rx={inspectedDevice.body.cornerRadius}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth="0.008"
                        strokeDasharray="0.02 0.015"
                      />
                      {inspectedDevice.cutouts.map((c) => {
                        if (c.type === 'circle') {
                          return (
                            <circle
                              key={c.id}
                              cx={c.x}
                              cy={c.y * 2}
                              r={c.radius ?? 0.035}
                              fill="rgba(220,38,38,0.22)"
                              stroke="#dc2626"
                              strokeWidth="0.006"
                            />
                          );
                        }
                        if (c.type === 'rounded_rect') {
                          return (
                            <rect
                              key={c.id}
                              x={c.x}
                              y={c.y * 2}
                              width={c.width ?? 0.25}
                              height={(c.height ?? 0.15) * 2}
                              rx={c.cornerRadius ?? 0.03}
                              fill="rgba(220,38,38,0.12)"
                              stroke="#dc2626"
                              strokeWidth="0.006"
                            />
                          );
                        }
                        return null;
                      })}
                    </svg>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-4 w-full max-w-xs">
                  <span className="text-[11px] text-neutral-500">Ref</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={compareSlider}
                    onChange={(e) => setCompareSlider(Number(e.target.value))}
                    aria-label="Compare original reference and rendered mockup"
                    className="flex-1 accent-neutral-900"
                  />
                  <span className="text-[11px] text-neutral-900 font-medium">Mockup</span>
                </div>
              </div>

              <div className="p-5 border-t md:border-t-0 md:border-l border-neutral-200 flex flex-col gap-4 overflow-y-auto">
                {inspectResult.skuCode && (
                  <div>
                    <div className="text-[11px] font-medium text-neutral-500">SKU Code</div>
                    <div className="text-xs font-mono text-neutral-900 mt-1">
                      {inspectResult.skuCode}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] font-medium text-neutral-500">Cutout Style</div>
                    <div className="text-xs text-neutral-800 mt-0.5">
                      {inspectResult.cutoutMode === 'full_island' ? 'Full Island' : 'Per-Lens Wrap'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-neutral-500">Vinyl Finish</div>
                    <div className="text-xs text-neutral-800 capitalize mt-0.5">
                      {inspectResult.vinylFinish ?? 'satin'}
                    </div>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-neutral-500">Output Path</div>
                  <div className="text-xs font-mono text-neutral-800 break-all mt-1">
                    data/outputs/{inspectResult.outputFilename}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-neutral-500">Instruction</div>
                  <p className="text-xs text-neutral-700 leading-relaxed mt-1">
                    {inspectResult.promptInstruction}
                  </p>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-neutral-500">References Used</div>
                  <ul className="mt-1 space-y-1">
                    {inspectResult.referenceSummary.map((line, i) => (
                      <li key={i} className="text-xs text-neutral-600 truncate">
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>

                <label className="flex items-center justify-between text-xs text-neutral-700 pt-2 border-t border-neutral-100 cursor-pointer">
                  <span>Cutout Mask Overlay</span>
                  <input
                    type="checkbox"
                    checked={showRefOverlay}
                    onChange={(e) => setShowRefOverlay(e.target.checked)}
                    className="accent-blue-600"
                  />
                </label>

                <div className="mt-auto space-y-2 pt-3 border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={() =>
                      triggerFileDownload(
                        inspectResult.outputUrl,
                        inspectResult.outputFilename.replace(/\//g, '_')
                      )
                    }
                    className="w-full py-2.5 px-4 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 flex items-center justify-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {inspectResult.format.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const deviceId = inspectResult.deviceId;
                      setInspectResult(null);
                      onOpenCalibration(deviceId);
                    }}
                    className="w-full py-2 px-4 text-xs font-medium border border-neutral-200 text-neutral-800 rounded-xl hover:bg-neutral-50"
                  >
                    Open in Calibration Editor
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
