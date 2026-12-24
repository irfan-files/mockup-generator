import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookmarkPlus,
  Check,
  ImagePlus,
  Layers,
  Maximize2,
  SlidersHorizontal,
  Smartphone,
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
  ResolutionPreset,
  VinylFinish,
} from '../types/studio';
import { formatBytes, getDeviceDisplayName } from '../utils/geometry';

export type StudioMode = 'single' | 'multi_device' | 'batch_quick';

interface StudioComposerProps {
  mode: StudioMode;
  onModeChange: (mode: StudioMode) => void;
  devices: DeviceProfile[];
  selectedDeviceIds: string[];
  onToggleDevice: (id: string) => void;
  onSelectOnlyDevice: (id: string) => void;
  artworks: ArtworkItem[];
  references: ImageReferenceItem[];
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
  onPromptChange: (val: string) => void;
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
  isRendering: boolean;
  onGenerate: () => void;
  onGoToBatch: () => void;
}

const ROLE_LABELS: Record<ImageReferenceRole, string> = {
  device_ref: 'Device',
  artwork: 'Artwork',
  style_ref: 'Style',
  background_ref: 'Background',
  additional_ref: 'Additional',
};

export const StudioComposer: React.FC<StudioComposerProps> = ({
  mode,
  onModeChange,
  devices,
  selectedDeviceIds,
  onToggleDevice,
  onSelectOnlyDevice,
  artworks,
  references,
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
  isRendering,
  onGenerate,
  onGoToBatch,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [showDeviceKit, setShowDeviceKit] = useState(false);
  const [showSettingsPopover, setShowSettingsPopover] = useState(false);
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);
  const [showPresetsMenu, setShowPresetsMenu] = useState(false);
  const [inspectRef, setInspectRef] = useState<ImageReferenceItem | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [deviceQuery, setDeviceQuery] = useState('');
  const [newPresetName, setNewPresetName] = useState('');

  const artworkRefsCount = references.filter((r) => r.role === 'artwork').length;
  const activeDevicesCount = mode === 'single' ? Math.min(1, selectedDeviceIds.length) : selectedDeviceIds.length;
  const plannedCount =
    mode === 'batch_quick'
      ? Math.max(1, artworkRefsCount) * Math.max(1, activeDevicesCount)
      : Math.max(1, activeDevicesCount);

  const selectedDevices = devices.filter((d) => selectedDeviceIds.includes(d.id));
  const hasUnvalidatedSelected = selectedDevices.some((d) => !d.validated);

  const filteredDevices = devices.filter((d) => {
    const q = deviceQuery.trim().toLowerCase();
    if (!q) return true;
    return `${d.brand} ${d.series} ${d.model} ${d.variant}`.toLowerCase().includes(q);
  });

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      onAddReferences(files);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items);
    const files: File[] = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      onAddReferences(files);
    }
  };

  const activeDeviceLabel =
    selectedDevices.length === 0
      ? 'Select Device'
      : selectedDevices.length === 1
        ? `${selectedDevices[0].brand} ${selectedDevices[0].model}`
        : `${selectedDevices.length} Devices`;

  return (
    <div
      className="relative w-full max-w-[780px] mx-auto"
      onPaste={handlePaste}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) onAddReferences(files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && replacingId) onReplaceReference(replacingId, file);
          setReplacingId(null);
          e.target.value = '';
        }}
      />

      {/* Device Kit Popover */}
      {showDeviceKit && (
        <div
          role="dialog"
          aria-label="Device profile selector"
          className="absolute bottom-full right-0 mb-3 w-[360px] max-w-[92vw] bg-white border border-neutral-200 rounded-2xl shadow-xl p-4 z-40"
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-neutral-900">Device Kit</h3>
            <button
              type="button"
              aria-label="Close device kit"
              onClick={() => setShowDeviceKit(false)}
              className="p-1 text-neutral-400 hover:text-neutral-900 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            value={deviceQuery}
            onChange={(e) => setDeviceQuery(e.target.value)}
            placeholder="Search brand, series, or model..."
            aria-label="Search device profiles"
            className="w-full px-3 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-lg mb-3 focus:border-blue-600 focus:outline-none"
          />
          <div className="max-h-56 overflow-y-auto space-y-1">
            {filteredDevices.map((dev) => {
              const checked = selectedDeviceIds.includes(dev.id);
              return (
                <button
                  key={dev.id}
                  type="button"
                  onClick={() => {
                    if (mode === 'single') {
                      onSelectOnlyDevice(dev.id);
                      setShowDeviceKit(false);
                    } else {
                      onToggleDevice(dev.id);
                    }
                  }}
                  className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors ${
                    checked ? 'bg-neutral-900 text-white' : 'hover:bg-neutral-100 text-neutral-900'
                  }`}
                >
                  <img
                    src={dev.referenceImageUrl}
                    alt={dev.model}
                    referrerPolicy="no-referrer"
                    className="w-7 h-11 rounded object-cover bg-white shrink-0 border border-neutral-200"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{getDeviceDisplayName(dev)}</div>
                    <div className={`text-[11px] truncate ${checked ? 'text-neutral-300' : 'text-neutral-500'}`}>
                      {dev.series} · {dev.cutouts.length} cutouts ·{' '}
                      {dev.validated ? 'Validated' : dev.isDemo ? 'DEMO Unvalidated' : 'Unvalidated'}
                    </div>
                  </div>
                  {checked && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
            {filteredDevices.length === 0 && (
              <div className="text-xs text-neutral-500 py-4 text-center">No matching device profiles.</div>
            )}
          </div>
          <p className="mt-3 text-[11px] text-neutral-500">
            {mode === 'single'
              ? 'Single mode picks 1 model. Switch to Multi-Device for multiple targets.'
              : 'Toggle multiple models to render one artwork across devices.'}
          </p>
        </div>
      )}

      {/* Render Tuning Popover */}
      {showSettingsPopover && (
        <div
          role="dialog"
          aria-label="Render tuning settings"
          className="absolute bottom-full right-0 mb-3 w-[310px] bg-white border border-neutral-200 rounded-2xl shadow-xl p-4 z-40 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-neutral-900">Render Settings</h3>
            <button
              type="button"
              aria-label="Close render settings"
              onClick={() => setShowSettingsPopover(false)}
              className="p-1 text-neutral-400 hover:text-neutral-900 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Background</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-neutral-100 rounded-lg">
              {(['white', 'light_gray', 'custom'] as BackgroundPreset[]).map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => onBackgroundPresetChange(bg)}
                  className={`py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    backgroundPreset === bg ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600'
                  }`}
                >
                  {bg === 'white' ? 'White' : bg === 'light_gray' ? 'Light Gray' : 'Custom'}
                </button>
              ))}
            </div>
            {backgroundPreset === 'custom' && (
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="color"
                  value={backgroundColor}
                  onChange={(e) => onBackgroundColorChange(e.target.value)}
                  aria-label="Custom background color"
                  className="w-8 h-7 rounded border border-neutral-200"
                />
                <input
                  type="text"
                  value={backgroundColor}
                  onChange={(e) => onBackgroundColorChange(e.target.value)}
                  className="flex-1 px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                />
              </div>
            )}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Cutout Style</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 rounded-lg">
              {([
                ['per_lens', 'Per-Lens Wrap'],
                ['full_island', 'Full Island'],
              ] as Array<[CutoutMode, string]>).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onCutoutModeChange(key)}
                  className={`py-1.5 text-[11px] font-medium rounded-md ${
                    cutoutMode === key ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-neutral-400 mt-1">
              Per-Lens Wrap covers the camera glass like a full skin, leaving only lenses &amp; flash open.
            </p>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Vinyl Finish</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-neutral-100 rounded-lg">
              {(['matte', 'satin', 'glossy'] as VinylFinish[]).map((fin) => (
                <button
                  key={fin}
                  type="button"
                  onClick={() => onVinylFinishChange(fin)}
                  className={`py-1.5 text-[11px] font-medium capitalize rounded-md ${
                    vinylFinish === fin ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600'
                  }`}
                >
                  {fin}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Export Format</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 rounded-lg">
              {(['png', 'jpg'] as ExportFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onFormatChange(fmt)}
                  className={`py-1.5 text-[11px] font-medium uppercase rounded-md ${
                    format === fmt ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2 pt-1 border-t border-neutral-100">
            <label className="flex items-center justify-between text-xs text-neutral-700 cursor-pointer">
              <span>Allow unvalidated preview</span>
              <input
                type="checkbox"
                checked={allowUnvalidatedPreview}
                onChange={(e) => onAllowUnvalidatedPreviewChange(e.target.checked)}
                className="accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-neutral-700 cursor-pointer">
              <span>Show calibration mask overlay</span>
              <input
                type="checkbox"
                checked={showMaskOverlay}
                onChange={(e) => onShowMaskOverlayChange(e.target.checked)}
                className="accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-neutral-700 cursor-pointer">
              <span>Subtle body rim outline</span>
              <input
                type="checkbox"
                checked={showBodyOutline}
                onChange={(e) => onShowBodyOutlineChange(e.target.checked)}
                className="accent-blue-600"
              />
            </label>
          </div>
        </div>
      )}

      {/* Library Picker Popover */}
      {showLibraryPicker && (
        <div
          role="dialog"
          aria-label="Add image reference from library"
          className="absolute bottom-full left-0 mb-3 w-[440px] max-w-[92vw] bg-white border border-neutral-200 rounded-2xl shadow-xl p-4 z-40"
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-neutral-900">Add from Local Library</h3>
            <button
              type="button"
              aria-label="Close library picker"
              onClick={() => setShowLibraryPicker(false)}
              className="p-1 text-neutral-400 hover:text-neutral-900 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-3 max-h-72 overflow-y-auto">
            <div>
              <div className="text-[11px] font-medium text-neutral-500 mb-1.5">Artwork Library</div>
              <div className="grid grid-cols-4 gap-2">
                {artworks.map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => {
                      onAddLibraryReference({
                        name: art.filename,
                        role: 'artwork',
                        dataUrl: art.dataUrl,
                        width: art.width,
                        height: art.height,
                        linkedArtworkId: art.id,
                      });
                      setShowLibraryPicker(false);
                    }}
                    className="group relative aspect-[3/4] rounded-lg overflow-hidden border border-neutral-200 hover:border-blue-600"
                  >
                    <img src={art.dataUrl} alt={art.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 py-1 text-[10px] text-white truncate">
                      {art.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-neutral-500 mb-1.5">Device References</div>
              <div className="grid grid-cols-4 gap-2">
                {devices.map((dev) => (
                  <button
                    key={dev.id}
                    type="button"
                    onClick={() => {
                      onAddLibraryReference({
                        name: dev.referenceImageName || `${dev.model}.svg`,
                        role: 'device_ref',
                        dataUrl: dev.referenceImageUrl,
                        width: dev.canvas.width,
                        height: dev.canvas.height,
                        linkedDeviceId: dev.id,
                      });
                      setShowLibraryPicker(false);
                    }}
                    className="group relative aspect-[3/4] rounded-lg overflow-hidden border border-neutral-200 bg-neutral-50 hover:border-blue-600"
                  >
                    <img src={dev.referenceImageUrl} alt={dev.model} referrerPolicy="no-referrer" className="w-full h-full object-contain p-1" />
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 py-1 text-[10px] text-white truncate">
                      {dev.model}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-neutral-100 flex items-center justify-between">
            <span className="text-[11px] text-neutral-500">{references.length} / {maxRefs} references attached</span>
            <button
              type="button"
              onClick={() => {
                fileInputRef.current?.click();
                setShowLibraryPicker(false);
              }}
              className="px-3 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 whitespace-nowrap"
            >
              Upload from Computer
            </button>
          </div>
        </div>
      )}

      {/* Prompt Presets Popover */}
      {showPresetsMenu && (
        <div
          role="dialog"
          aria-label="Prompt instruction presets"
          className="absolute bottom-full left-12 mb-3 w-[360px] max-w-[90vw] bg-white border border-neutral-200 rounded-2xl shadow-xl p-4 z-40"
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-neutral-900">Instruction Presets</h3>
            <button
              type="button"
              aria-label="Close presets"
              onClick={() => setShowPresetsMenu(false)}
              className="p-1 text-neutral-400 hover:text-neutral-900 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto mb-3">
            {promptPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onPromptChange(p.instruction);
                  setShowPresetsMenu(false);
                }}
                className="w-full text-left p-2.5 rounded-xl hover:bg-neutral-100 border border-neutral-100"
              >
                <div className="text-xs font-medium text-neutral-900">{p.name}</div>
                <div className="text-[11px] text-neutral-500 line-clamp-2 mt-0.5">{p.instruction}</div>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-neutral-100">
            <input
              type="text"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder="Save current as preset..."
              className="flex-1 px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg"
            />
            <button
              type="button"
              disabled={!newPresetName.trim()}
              onClick={() => {
                if (!newPresetName.trim()) return;
                onSavePreset(newPresetName.trim(), prompt);
                setNewPresetName('');
              }}
              className="px-2.5 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg disabled:opacity-40 whitespace-nowrap"
            >
              Save
            </button>
          </div>
        </div>
      )}

      {/* Inspect Reference Modal */}
      {inspectRef && (
        <div
          role="dialog"
          aria-label="Inspect image reference"
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
          onClick={() => setInspectRef(null)}
        >
          <div
            className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-100">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-neutral-900 truncate">
                  {inspectRef.label} · {inspectRef.name}
                </div>
                <div className="text-xs text-neutral-500 tabular-nums">
                  {inspectRef.width}×{inspectRef.height}px · {formatBytes(inspectRef.sizeBytes)} · {inspectRef.validationNote}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close reference preview"
                onClick={() => setInspectRef(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-neutral-50 flex items-center justify-center p-6 max-h-[60vh]">
              <img
                src={inspectRef.dataUrl}
                alt={inspectRef.name}
                referrerPolicy="no-referrer"
                className="max-h-[52vh] w-auto object-contain rounded-lg border border-neutral-200 bg-white"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-neutral-100">
              <div className="flex items-center gap-2">
                <label className="text-xs text-neutral-500">Role</label>
                <select
                  value={inspectRef.role}
                  onChange={(e) => {
                    const role = e.target.value as ImageReferenceRole;
                    onUpdateReferenceRole(inspectRef.id, role);
                    setInspectRef({ ...inspectRef, role });
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg bg-white"
                >
                  {(Object.keys(ROLE_LABELS) as ImageReferenceRole[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReplacingId(inspectRef.id);
                    replaceInputRef.current?.click();
                    setInspectRef(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRemoveReference(inspectRef.id);
                    setInspectRef(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
                >
                  Remove
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main floating composer shell matching attached screenshot aesthetic */}
      <div
        className={`bg-white border rounded-[24px] p-3.5 studio-composer-shadow transition-colors ${
          isDragOver ? 'border-blue-500 ring-2 ring-blue-100' : 'border-neutral-200/90'
        }`}
      >
        {/* Top Row: Mode segmented toggle + Device Kit & Tune button */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="inline-flex items-center gap-0.5 p-1 bg-neutral-100 rounded-xl" role="tablist" aria-label="Generation mode">
            {(
              [
                ['single', 'Single'],
                ['multi_device', 'Multi-Device'],
                ['batch_quick', 'Matrix'],
              ] as Array<[StudioMode, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={mode === key}
                onClick={() => onModeChange(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  mode === key
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowDeviceKit((v) => !v);
                setShowSettingsPopover(false);
                setShowLibraryPicker(false);
                setShowPresetsMenu(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-800 bg-white border border-neutral-200 rounded-xl hover:bg-neutral-50 whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-3.5 h-3.5 text-neutral-600" />
              <span className="max-w-[140px] truncate">{activeDeviceLabel}</span>
            </button>
            <button
              type="button"
              aria-label="Render tuning settings"
              onClick={() => {
                setShowSettingsPopover((v) => !v);
                setShowDeviceKit(false);
                setShowLibraryPicker(false);
                setShowPresetsMenu(false);
              }}
              className={`p-2 border rounded-xl transition-colors shrink-0 ${
                showSettingsPopover || showMaskOverlay
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-neutral-200 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Image References Strip (@Image 1, @Image 2, ... + Image refs) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-2">
          {references.map((ref, idx) => (
            <div
              key={ref.id}
              className="group relative w-[86px] h-[78px] rounded-xl overflow-hidden border border-neutral-200 bg-neutral-50 shrink-0"
            >
              <img
                src={ref.dataUrl}
                alt={`${ref.label} ${ref.name}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              {/* Top hover controls */}
              <div className="absolute inset-x-0 top-0 flex items-center justify-between p-1 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={`Inspect ${ref.label}`}
                    onClick={() => setInspectRef(ref)}
                    className="p-0.5 text-white hover:text-blue-300"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                  {idx > 0 && (
                    <button
                      type="button"
                      aria-label={`Move ${ref.label} left`}
                      onClick={() => onReorderReference(ref.id, 'left')}
                      className="p-0.5 text-white hover:text-blue-300"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                  )}
                  {idx < references.length - 1 && (
                    <button
                      type="button"
                      aria-label={`Move ${ref.label} right`}
                      onClick={() => onReorderReference(ref.id, 'right')}
                      className="p-0.5 text-white hover:text-blue-300"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${ref.label}`}
                  onClick={() => onRemoveReference(ref.id)}
                  className="p-0.5 text-white hover:text-red-300"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              {/* Bottom label & clickable role switcher */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-1.5 pt-2.5 pb-1">
                <div className="text-[10px] font-semibold text-white leading-tight truncate">{ref.label}</div>
                <select
                  aria-label={`Role for ${ref.label}`}
                  value={ref.role}
                  onChange={(e) => onUpdateReferenceRole(ref.id, e.target.value as ImageReferenceRole)}
                  className="w-full text-[9px] text-white/90 bg-transparent border-0 p-0 focus:outline-none cursor-pointer truncate"
                >
                  {(Object.keys(ROLE_LABELS) as ImageReferenceRole[]).map((roleKey) => (
                    <option key={roleKey} value={roleKey} className="text-neutral-900 bg-white">
                      {ROLE_LABELS[roleKey]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}

          {/* Add Image refs button tile */}
          <button
            type="button"
            onClick={() => {
              setShowLibraryPicker((v) => !v);
              setShowDeviceKit(false);
              setShowSettingsPopover(false);
              setShowPresetsMenu(false);
            }}
            className="h-[76px] min-w-[116px] px-3 rounded-xl bg-neutral-100 hover:bg-neutral-200/80 border border-dashed border-neutral-300 flex items-center justify-center gap-1.5 text-xs font-medium text-neutral-700 shrink-0 transition-colors"
          >
            <ImagePlus className="w-4 h-4 text-neutral-500" />
            <span className="whitespace-nowrap">Image refs</span>
          </button>

          {references.length > 0 && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-[76px] px-2.5 rounded-xl bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-[11px] font-medium text-neutral-600 shrink-0 whitespace-nowrap"
            >
              + Upload
            </button>
          )}
        </div>

        {/* Prompt Instruction Editor */}
        <div className="relative mb-2.5">
          <textarea
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            rows={2}
            aria-label="Image reference instruction prompt"
            placeholder="Use @Image 1 as phone body reference, @Image 2 as Garskin design. Keep camera and flash uncovered..."
            className="w-full resize-none rounded-xl bg-blue-50/45 focus:bg-neutral-50 border border-transparent focus:border-blue-300 px-3 py-2 text-[13px] leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:outline-none transition-colors"
          />
          <button
            type="button"
            title="Instruction presets"
            aria-label="Open instruction presets"
            onClick={() => {
              setShowPresetsMenu((v) => !v);
              setShowDeviceKit(false);
              setShowSettingsPopover(false);
              setShowLibraryPicker(false);
            }}
            className="absolute right-2 bottom-2 p-1.5 text-neutral-500 hover:text-neutral-900 rounded-lg hover:bg-white/80"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Warning strip if unvalidated device and preview gate disabled */}
        {hasUnvalidatedSelected && !allowUnvalidatedPreview && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 mb-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Selected profile is unvalidated. Calibrate it or allow preview mode to render.
            </span>
            <button
              type="button"
              onClick={() => onAllowUnvalidatedPreviewChange(true)}
              className="font-semibold underline whitespace-nowrap"
            >
              Allow Preview
            </button>
          </div>
        )}

        {/* Bottom Composer Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-3 text-xs text-neutral-600 flex-wrap">
            <label className="inline-flex items-center gap-1.5 font-medium text-neutral-800 whitespace-nowrap">
              <Layers className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <select
                aria-label="Render engine"
                value={engine}
                onChange={(e) => onEngineChange(e.target.value as RenderEngineId)}
                className="bg-transparent text-xs font-medium text-neutral-800 hover:text-neutral-950 focus:outline-none cursor-pointer"
              >
                <option value="flat_2d">Flat 2D Local</option>
                <option value="flux1_schnell">FLUX.1 schnell</option>
                <option value="sd35_medium">SD 3.5 Medium</option>
                <option value="flux1_dev">FLUX.1 dev</option>
              </select>
            </label>

            <select
              aria-label="Output resolution"
              value={resolution}
              onChange={(e) => onResolutionChange(e.target.value as ResolutionPreset)}
              className="bg-transparent text-xs font-medium text-neutral-700 hover:text-neutral-900 focus:outline-none tabular-nums"
            >
              <option value="1K">1K</option>
              <option value="2K">2K</option>
              <option value="4K">4K</option>
            </select>

            <select
              aria-label="Artwork fit mode"
              value={fitMode}
              onChange={(e) => onFitModeChange(e.target.value as FitMode)}
              className="bg-transparent text-xs font-medium text-neutral-700 hover:text-neutral-900 focus:outline-none w-[74px]"
            >
              <option value="fill">Fill</option>
              <option value="fit">Fit</option>
              <option value="crop">Crop</option>
              <option value="stretch">Stretch</option>
            </select>

            <span className="text-neutral-400 tabular-nums whitespace-nowrap">
              {references.length} refs
            </span>
            <span className="text-neutral-400 tabular-nums whitespace-nowrap">
              {plannedCount} {plannedCount === 1 ? 'output' : 'outputs'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {mode === 'batch_quick' && (
              <button
                type="button"
                onClick={onGoToBatch}
                className="px-3 py-1.5 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-full whitespace-nowrap"
              >
                Full Batch
              </button>
            )}
            <button
              type="button"
              disabled={isRendering || selectedDeviceIds.length === 0}
              onClick={onGenerate}
              aria-label="Generate mockup"
              title="Render mockup locally"
              className="w-9 h-9 rounded-full bg-neutral-900 hover:bg-neutral-800 disabled:bg-neutral-300 text-white flex items-center justify-center transition-colors shrink-0"
            >
              {isRendering ? (
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <ArrowUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
