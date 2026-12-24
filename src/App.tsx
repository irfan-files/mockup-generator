/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Cpu,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Menu,
  PlayCircle,
  Settings,
  Sliders,
  Smartphone,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROMPT,
  DEFAULT_SETTINGS,
  INITIAL_ARTWORKS,
  INITIAL_DEVICES,
  INITIAL_REFERENCES,
} from './data/demoAssets';
import type {
  AppSettings,
  ArtworkItem,
  BackgroundPreset,
  CutoutMode,
  DeviceProfile,
  ExportFormat,
  FitMode,
  ImageReferenceItem,
  ImageReferenceRole,
  NavSection,
  RenderEngineId,
  RenderResult,
  ResolutionPreset,
  VinylFinish,
  WorkerStatus,
} from './types/studio';
import { buildSkuCode } from './utils/excelExport';
import {
  buildOutputFilename,
  canExportFinal,
  getDeviceDisplayName,
  WORKER_MODEL_SPECS,
} from './utils/geometry';
import { renderFlat2DMockup } from './utils/renderer';
import {
  loadStudioState,
  requestWorkerGenerateImage,
  saveStudioSlice,
} from './utils/storage';
import { AIWorkerView } from './components/AIWorkerView';
import { ArtworkManagerView } from './components/ArtworkManagerView';
import { BatchGeneratorView } from './components/BatchGeneratorView';
import { CalibrationEditorView } from './components/CalibrationEditorView';
import { DashboardView } from './components/DashboardView';
import { DeviceProfilesView } from './components/DeviceProfilesView';
import { HistoryView } from './components/HistoryView';
import { MockupStudioView } from './components/MockupStudioView';
import { SettingsView } from './components/SettingsView';
import type { StudioMode } from './components/StudioComposer';

interface ToastMessage {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'devices', label: 'Device Profiles', icon: Smartphone },
  { id: 'calibration', label: 'Calibration Editor', icon: Sliders },
  { id: 'artworks', label: 'Artwork Manager', icon: ImageIcon },
  { id: 'studio', label: 'Mockup Generator', icon: Layers },
  { id: 'batch', label: 'Batch Generator', icon: PlayCircle },
  { id: 'worker', label: 'AI Worker', icon: Cpu },
  { id: 'history', label: 'Render History', icon: Clock },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function relabelReferences(list: ImageReferenceItem[]): ImageReferenceItem[] {
  return list.map((item, idx) => ({ ...item, label: `@Image ${idx + 1}` }));
}

async function readImageFile(file: File): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1000, height: img.naturalHeight || 2000 });
    img.onerror = () => resolve({ width: 1000, height: 2000 });
    img.src = dataUrl;
  });

  return { dataUrl, ...dims };
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const [devices, setDevices] = useState<DeviceProfile[]>(INITIAL_DEVICES);
  const [artworks, setArtworks] = useState<ArtworkItem[]>(INITIAL_ARTWORKS);
  const [references, setReferences] = useState<ImageReferenceItem[]>(INITIAL_REFERENCES);
  const [history, setHistory] = useState<RenderResult[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [workerStatus, setWorkerStatus] = useState<WorkerStatus | null>(null);

  const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>([INITIAL_DEVICES[0].id]);
  const [calibrationDeviceId, setCalibrationDeviceId] = useState<string>(INITIAL_DEVICES[0].id);

  // Studio composer state
  const [studioMode, setStudioMode] = useState<StudioMode>('single');
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [engine, setEngine] = useState<RenderEngineId>(DEFAULT_SETTINGS.defaultEngine);
  const [resolution, setResolution] = useState<ResolutionPreset>(DEFAULT_SETTINGS.defaultResolution);
  const [fitMode, setFitMode] = useState<FitMode>(DEFAULT_SETTINGS.defaultFitMode);
  const [backgroundPreset, setBackgroundPreset] = useState<BackgroundPreset>(DEFAULT_SETTINGS.defaultBackground);
  const [backgroundColor, setBackgroundColor] = useState(DEFAULT_SETTINGS.defaultBackgroundColor);
  const [format, setFormat] = useState<ExportFormat>(DEFAULT_SETTINGS.defaultFormat);
  const [cutoutMode, setCutoutMode] = useState<CutoutMode>('per_lens');
  const [vinylFinish, setVinylFinish] = useState<VinylFinish>('satin');
  const [allowUnvalidatedPreview, setAllowUnvalidatedPreview] = useState(true);
  const [showMaskOverlay, setShowMaskOverlay] = useState(false);
  const [showBodyOutline, setShowBodyOutline] = useState(true);
  const [isRendering, setIsRendering] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const seededPreviewRef = useRef(false);

  const pushToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // Load persisted local state once on mount
  useEffect(() => {
    let active = true;
    loadStudioState()
      .then((saved) => {
        if (!active) return;
        if (saved) {
          if (saved.devices?.length) {
            setDevices(saved.devices);
            setSelectedDeviceIds([saved.devices[0].id]);
            setCalibrationDeviceId(saved.devices[0].id);
          }
          if (saved.artworks?.length) setArtworks(saved.artworks);
          if (saved.references?.length) setReferences(relabelReferences(saved.references));
          if (saved.history?.length) {
            setHistory(saved.history);
            seededPreviewRef.current = true;
          }
          if (saved.settings) {
            setSettings({ ...DEFAULT_SETTINGS, ...saved.settings });
            setResolution(saved.settings.defaultResolution ?? DEFAULT_SETTINGS.defaultResolution);
            setFitMode(saved.settings.defaultFitMode ?? DEFAULT_SETTINGS.defaultFitMode);
            setBackgroundPreset(saved.settings.defaultBackground ?? DEFAULT_SETTINGS.defaultBackground);
            setBackgroundColor(saved.settings.defaultBackgroundColor ?? DEFAULT_SETTINGS.defaultBackgroundColor);
            setFormat(saved.settings.defaultFormat ?? DEFAULT_SETTINGS.defaultFormat);
          }
        }
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Render crisp initial DEMO Flat 2D samples once on clean first load so gallery shows real renders immediately
  useEffect(() => {
    if (!hydrated || seededPreviewRef.current || history.length > 0) return;
    seededPreviewRef.current = true;

    const pairs = [
      { device: INITIAL_DEVICES[2], artwork: INITIAL_ARTWORKS[0] }, // Circular ring + Crimson Sun Waves
      { device: INITIAL_DEVICES[0], artwork: INITIAL_ARTWORKS[1] }, // Triple lens + Topographic Matte Slate
      { device: INITIAL_DEVICES[1], artwork: INITIAL_ARTWORKS[2] }, // Vertical rings + Cobalt Horizon
      { device: INITIAL_DEVICES[3], artwork: INITIAL_ARTWORKS[3] }, // Bar visor + Bauhaus Primary Grid
    ];

    Promise.all(
      pairs.map(async ({ device, artwork }, i) => {
        const out = await renderFlat2DMockup(device, artwork.dataUrl, {
          fitMode: 'fill',
          backgroundPreset: 'white',
          backgroundColor: '#ffffff',
          resolution: '1K',
          format: 'png',
          jpgQuality: 0.92,
          allowUnvalidatedPreview: true,
          showMaskOverlay: false,
          preserveRefInCutouts: true,
          showBodyOutline: true,
          cutoutMode: 'per_lens',
          vinylFinish: 'satin',
          artworkOpacity: 1,
          artworkScale: 1,
          artworkOffsetX: 0,
          artworkOffsetY: 0,
        });
        const result: RenderResult = {
          id: `seed-${i + 1}`,
          skuCode: buildSkuCode(device.brand, device.model, artwork.name, i),
          deviceId: device.id,
          deviceLabel: getDeviceDisplayName(device),
          brand: device.brand,
          series: device.series,
          model: device.model,
          variant: device.variant,
          artworkId: artwork.id,
          artworkName: artwork.name,
          artworkFilename: artwork.filename,
          category: artwork.category,
          outputUrl: out.dataUrl,
          outputFilename: buildOutputFilename(device.brand, device.model, artwork.name, 'png'),
          format: 'png',
          width: out.width,
          height: out.height,
          fitMode: 'fill',
          cutoutMode: 'per_lens',
          vinylFinish: 'satin',
          engineLabel: 'Flat 2D Local',
          backgroundPreset: 'white',
          promptInstruction: DEFAULT_PROMPT,
          referenceSummary: [
            `@Image 1 · Device Ref (${device.model})`,
            `@Image 2 · Artwork (${artwork.filename})`,
          ],
          validatedProfile: false,
          isDemoProfile: true,
          isPreviewOnly: true,
          createdAt: new Date(Date.now() - i * 120000).toISOString(),
        };
        return result;
      })
    )
      .then((results) => {
        setHistory(results);
      })
      .catch(() => {
        // Ignore silent seed errors
      });
  }, [hydrated, history.length]);

  // Persist updates locally
  useEffect(() => {
    if (!hydrated) return;
    void saveStudioSlice('devices', devices);
  }, [devices, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveStudioSlice('artworks', artworks);
  }, [artworks, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveStudioSlice('references', references);
  }, [references, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveStudioSlice('history', history.slice(0, 80));
  }, [history, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void saveStudioSlice('settings', settings);
  }, [settings, hydrated]);

  // Multi-reference handlers
  const handleAddReferences = async (files: File[], roleOverride?: ImageReferenceRole) => {
    const remaining = Math.max(0, settings.maxReferenceImages - references.length);
    if (remaining === 0) {
      pushToast(`Maximum of ${settings.maxReferenceImages} reference images reached.`, 'error');
      return;
    }
    const batch = files.slice(0, remaining);
    const added: ImageReferenceItem[] = [];
    for (const file of batch) {
      try {
        const info = await readImageFile(file);
        const role: ImageReferenceRole = roleOverride ?? 'artwork';
        added.push({
          id: `ref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          label: '@Image ?',
          name: file.name,
          role,
          dataUrl: info.dataUrl,
          width: info.width,
          height: info.height,
          mimeType: file.type || 'image/png',
          sizeBytes: file.size,
          validationNote: `Ready · ${info.width}×${info.height}`,
          addedAt: new Date().toISOString(),
        });
      } catch {
        pushToast(`Could not load "${file.name}".`, 'error');
      }
    }
    if (added.length > 0) {
      setReferences((prev) => relabelReferences([...prev, ...added]));
      pushToast(`Added ${added.length} image reference${added.length > 1 ? 's' : ''}.`, 'success');
    }
  };

  const handleAddLibraryReference = (item: {
    name: string;
    role: ImageReferenceRole;
    dataUrl: string;
    width: number;
    height: number;
    linkedDeviceId?: string;
    linkedArtworkId?: string;
  }) => {
    if (references.length >= settings.maxReferenceImages) {
      pushToast(`Maximum of ${settings.maxReferenceImages} reference images reached.`, 'error');
      return;
    }
    const next: ImageReferenceItem = {
      id: `ref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: '@Image ?',
      name: item.name,
      role: item.role,
      dataUrl: item.dataUrl,
      width: item.width,
      height: item.height,
      mimeType: 'image/png',
      sizeBytes: Math.round(item.dataUrl.length * 0.75),
      validationNote: `Library · ${item.width}×${item.height}`,
      addedAt: new Date().toISOString(),
      linkedDeviceId: item.linkedDeviceId,
      linkedArtworkId: item.linkedArtworkId,
    };
    setReferences((prev) => relabelReferences([...prev, next]));
    if (item.linkedDeviceId && studioMode === 'single') {
      setSelectedDeviceIds([item.linkedDeviceId]);
    }
  };

  const handleReplaceReference = async (id: string, file: File) => {
    try {
      const info = await readImageFile(file);
      setReferences((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                name: file.name,
                dataUrl: info.dataUrl,
                width: info.width,
                height: info.height,
                sizeBytes: file.size,
                validationNote: `Replaced · ${info.width}×${info.height}`,
              }
            : r
        )
      );
      pushToast(`Replaced reference with "${file.name}".`, 'success');
    } catch {
      pushToast(`Failed to replace with "${file.name}".`, 'error');
    }
  };

  const handleReorderReference = (id: string, direction: 'left' | 'right') => {
    setReferences((prev) => {
      const idx = prev.findIndex((r) => r.id === id);
      if (idx === -1) return prev;
      const target = direction === 'left' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return relabelReferences(copy);
    });
  };

  // Studio render trigger
  const handleStudioGenerate = async () => {
    const artworkRefs = references.filter((r) => r.role === 'artwork');
    const bgRef = references.find((r) => r.role === 'background_ref');
    const activeDevices =
      studioMode === 'single'
        ? devices.filter((d) => d.id === selectedDeviceIds[0])
        : devices.filter((d) => selectedDeviceIds.includes(d.id));

    if (activeDevices.length === 0) {
      pushToast('Select at least one smartphone profile first.', 'error');
      return;
    }

    const activeArtworks =
      artworkRefs.length > 0
        ? studioMode === 'batch_quick'
          ? artworkRefs.map((r) => ({ id: r.id, name: r.name.replace(/\.[^.]+$/, ''), dataUrl: r.dataUrl }))
          : [{ id: artworkRefs[0].id, name: artworkRefs[0].name.replace(/\.[^.]+$/, ''), dataUrl: artworkRefs[0].dataUrl }]
        : artworks.length > 0
          ? [{ id: artworks[0].id, name: artworks[0].name, dataUrl: artworks[0].dataUrl }]
          : [];

    if (activeArtworks.length === 0) {
      pushToast('Attach at least one Artwork image reference.', 'error');
      return;
    }

    const blocked = activeDevices.filter((d) => !canExportFinal(d, allowUnvalidatedPreview));
    if (blocked.length > 0) {
      pushToast(
        `Profile "${blocked[0].model}" is unvalidated. Calibrate it or enable preview mode.`,
        'error'
      );
      return;
    }

    setIsRendering(true);
    const created: RenderResult[] = [];
    const customDeviceRef =
      studioMode === 'single' ? references.find((r) => r.role === 'device_ref') : undefined;

    try {
      // Optional hybrid pipeline: generate artwork on Windows AI Worker (SD 3.5 Medium / FLUX.1)
      // then lock camera, flash, and sensor cutouts deterministically with Device Profile.
      let workerArtworkOverride: { id: string; name: string; dataUrl: string } | null = null;
      if (engine !== 'flat_2d') {
        const spec = WORKER_MODEL_SPECS.find((m) => m.id === engine);
        const genResp = await requestWorkerGenerateImage({
          workerUrl: settings.workerUrl,
          modelId: engine,
          prompt,
          width: 768,
          height: 1344,
          steps: spec?.defaultSteps ?? 4,
          guidanceScale: spec?.defaultGuidance ?? 0,
          quantization: spec?.recommendedStrategy ?? settings.defaultQuantization,
          imageDataUrl: activeArtworks[0]?.dataUrl,
        });
        if (!genResp.ok || !genResp.image_data_url) {
          pushToast(
            genResp.error ||
              `${spec?.label ?? engine} is unavailable on Windows Worker. Switch engine to Flat 2D Local or start worker/main.py.`,
            'error'
          );
          return;
        }
        workerArtworkOverride = {
          id: `gen-${Date.now().toString(36)}`,
          name: `${spec?.label ?? engine} Artwork`,
          dataUrl: genResp.image_data_url,
        };
        pushToast(
          `Generated via ${spec?.label ?? engine} (${genResp.device_used ?? 'Worker'}). Applying locked cutout mask...`,
          'info'
        );
      }

      const renderArtworks = workerArtworkOverride ? [workerArtworkOverride] : activeArtworks;

      for (const dev of activeDevices) {
        // Use linked custom device reference only when it matches this device (prevents wrong camera mask mismatch)
        const deviceRefOverride =
          customDeviceRef && (!customDeviceRef.linkedDeviceId || customDeviceRef.linkedDeviceId === dev.id)
            ? customDeviceRef.dataUrl
            : undefined;

        for (const art of renderArtworks) {
          const out = await renderFlat2DMockup(
            dev,
            art.dataUrl,
            {
              fitMode,
              backgroundPreset: bgRef ? 'image' : backgroundPreset,
              backgroundColor,
              backgroundImageUrl: bgRef?.dataUrl,
              resolution,
              format,
              jpgQuality: 0.92,
              allowUnvalidatedPreview,
              showMaskOverlay,
              preserveRefInCutouts: true,
              showBodyOutline,
              cutoutMode,
              vinylFinish,
              artworkOpacity: 1,
              artworkScale: 1,
              artworkOffsetX: 0,
              artworkOffsetY: 0,
            },
            deviceRefOverride
          );

          const filename = buildOutputFilename(dev.brand, dev.model, art.name, format, settings.outputPattern);
          const item: RenderResult = {
            id: `rnd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            skuCode: buildSkuCode(dev.brand, dev.model, art.name, created.length),
            deviceId: dev.id,
            deviceLabel: getDeviceDisplayName(dev),
            brand: dev.brand,
            series: dev.series,
            model: dev.model,
            variant: dev.variant,
            artworkId: art.id,
            artworkName: art.name,
            artworkFilename: art.name,
            category: 'Studio',
            outputUrl: out.dataUrl,
            outputFilename: filename,
            format,
            width: out.width,
            height: out.height,
            fitMode,
            cutoutMode,
            vinylFinish,
            engineLabel:
              engine === 'flat_2d'
                ? 'Flat 2D Local'
                : WORKER_MODEL_SPECS.find((m) => m.id === engine)?.label || engine,
            backgroundPreset: bgRef ? 'image' : backgroundPreset,
            promptInstruction: prompt,
            referenceSummary: references.map((r) => `${r.label} · ${r.role.replace('_', ' ')} (${r.name})`),
            validatedProfile: dev.validated,
            isDemoProfile: dev.isDemo,
            isPreviewOnly: !dev.validated,
            createdAt: new Date().toISOString(),
          };
          created.push(item);

          fetch('/api/outputs/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ relativePath: filename, dataUrl: out.dataUrl }),
          }).catch(() => {});

          if (out.hasDistortionWarning) {
            pushToast(
              `Aspect distortion warning (${out.distortionRatio}×) on "${art.name}" using Stretch mode.`,
              'info'
            );
          }
        }
      }

      setHistory((prev) => [...created.reverse(), ...prev]);
      pushToast(`Rendered ${created.length} Flat 2D mockup${created.length > 1 ? 's' : ''} locally.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Rendering failed.', 'error');
    } finally {
      setIsRendering(false);
    }
  };

  // Batch artwork upload handler (supports 100+ files cleanly)
  const handleUploadArtworks = async (files: File[], category: string) => {
    const newItems: ArtworkItem[] = [];
    for (const file of files) {
      try {
        const info = await readImageFile(file);
        newItems.push({
          id: `art-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name.replace(/\.[^.]+$/, ''),
          filename: file.name,
          category,
          tags: [category.toLowerCase()],
          width: info.width,
          height: info.height,
          mimeType: file.type || 'image/png',
          sizeBytes: file.size,
          dataUrl: info.dataUrl,
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Skip unreadable item
      }
    }
    if (newItems.length > 0) {
      setArtworks((prev) => [...newItems, ...prev]);
      pushToast(`Uploaded ${newItems.length} artwork file${newItems.length > 1 ? 's' : ''}.`, 'success');
    }
  };

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeNav)?.label ?? 'Studio';

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-white text-neutral-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar (9 requested sections) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-[236px] shrink-0 bg-[#fbfbfc] border-r border-neutral-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-neutral-200/80 shrink-0">
          <button
            type="button"
            onClick={() => setActiveNav('studio')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <span className="w-6 h-6 rounded-md bg-neutral-900 flex items-center justify-center">
              <span className="w-2.5 h-3.5 rounded-[2px] border border-white/90" />
            </span>
            <span className="font-display text-[15px] font-bold tracking-tight text-neutral-900">
              Garskin Studio
            </span>
          </button>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-neutral-500 hover:text-neutral-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-xl transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3.5 border-t border-neutral-200/80 text-[11px] text-neutral-500 space-y-1 shrink-0">
          <div className="font-medium text-neutral-700">Local Mode · Offline Ready</div>
          <div className="tabular-nums">
            {devices.length} devices · {artworks.length} artworks
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Clean Single-Row Top Header */}
        <header className="h-14 px-4 lg:px-8 border-b border-neutral-200/80 bg-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-neutral-600 hover:bg-neutral-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="text-neutral-400">Studio</span>
              <span className="text-neutral-300">/</span>
              <span className="font-medium text-neutral-900 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCalibrationDeviceId(selectedDeviceIds[0] || devices[0]?.id || calibrationDeviceId);
                setActiveNav('calibration');
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              Calibrate Device
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 min-h-0 overflow-hidden">
          {activeNav === 'dashboard' && (
            <DashboardView
              devices={devices}
              artworks={artworks}
              history={history}
              workerStatus={workerStatus}
              onNavigate={setActiveNav}
              onOpenCalibration={(id) => {
                setCalibrationDeviceId(id);
                setActiveNav('calibration');
              }}
            />
          )}

          {activeNav === 'devices' && (
            <DeviceProfilesView
              devices={devices}
              onCreateDevice={(dev) => setDevices((prev) => [dev, ...prev])}
              onCreateDevices={(imported, openFirst) => {
                if (imported.length === 0) return;
                setDevices((prev) => [...imported, ...prev]);
                pushToast(
                  `Berhasil mengimpor ${imported.length} profil HP dari Excel/URL. Kalibrasi posisi lensa kamera di Calibration Editor.`,
                  'success'
                );
                if (openFirst) {
                  setCalibrationDeviceId(imported[0].id);
                  setActiveNav('calibration');
                }
              }}
              onDeleteDevice={(id) => {
                setDevices((prev) => prev.filter((d) => d.id !== id));
                setSelectedDeviceIds((prev) => prev.filter((x) => x !== id));
                pushToast('Device profile deleted.', 'info');
              }}
              onOpenCalibration={(id) => {
                setCalibrationDeviceId(id);
                setActiveNav('calibration');
              }}
              onUseInStudio={(id) => {
                setSelectedDeviceIds([id]);
                const dev = devices.find((d) => d.id === id);
                if (dev) {
                  setReferences((prev) => {
                    const rest = prev.filter((r) => r.role !== 'device_ref');
                    return relabelReferences([
                      {
                        id: `ref-dev-${Date.now().toString(36)}`,
                        label: '@Image 1',
                        name: dev.referenceImageName || `${dev.model}.svg`,
                        role: 'device_ref',
                        dataUrl: dev.referenceImageUrl,
                        width: dev.canvas.width,
                        height: dev.canvas.height,
                        mimeType: 'image/svg+xml',
                        sizeBytes: 1500,
                        validationNote: dev.validated ? 'Validated' : 'Unvalidated',
                        addedAt: new Date().toISOString(),
                        linkedDeviceId: dev.id,
                      },
                      ...rest,
                    ]);
                  });
                }
                setActiveNav('studio');
              }}
              onToast={pushToast}
            />
          )}

          {activeNav === 'calibration' && (
            <CalibrationEditorView
              devices={devices}
              activeDeviceId={calibrationDeviceId}
              onSelectDevice={setCalibrationDeviceId}
              onSaveDevice={(updated) => {
                setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
              }}
              artworks={artworks}
              workerUrl={settings.workerUrl}
              onToast={pushToast}
            />
          )}

          {activeNav === 'artworks' && (
            <ArtworkManagerView
              artworks={artworks}
              onUploadArtworks={handleUploadArtworks}
              onUpdateArtwork={(id, patch) =>
                setArtworks((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))
              }
              onDeleteArtwork={(id) => {
                setArtworks((prev) => prev.filter((a) => a.id !== id));
                pushToast('Artwork removed.', 'info');
              }}
              onSendToStudio={(art) => {
                handleAddLibraryReference({
                  name: art.filename,
                  role: 'artwork',
                  dataUrl: art.dataUrl,
                  width: art.width,
                  height: art.height,
                  linkedArtworkId: art.id,
                });
                setActiveNav('studio');
                pushToast(`Attached "${art.name}" to Studio composer.`, 'success');
              }}
            />
          )}

          {activeNav === 'studio' && (
            <MockupStudioView
              devices={devices}
              artworks={artworks}
              references={references}
              history={history}
              selectedDeviceIds={selectedDeviceIds}
              onToggleDevice={(id) =>
                setSelectedDeviceIds((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
              onSelectOnlyDevice={(id) => setSelectedDeviceIds([id])}
              onAddReferences={(files, role) => void handleAddReferences(files, role)}
              onAddLibraryReference={handleAddLibraryReference}
              onUpdateReferenceRole={(id, role) =>
                setReferences((prev) => prev.map((r) => (r.id === id ? { ...r, role } : r)))
              }
              onReplaceReference={(id, file) => void handleReplaceReference(id, file)}
              onRemoveReference={(id) =>
                setReferences((prev) => relabelReferences(prev.filter((r) => r.id !== id)))
              }
              onReorderReference={handleReorderReference}
              prompt={prompt}
              onPromptChange={setPrompt}
              promptPresets={settings.promptPresets}
              onSavePreset={(name, instruction) => {
                setSettings((prev) => ({
                  ...prev,
                  promptPresets: [
                    ...prev.promptPresets,
                    { id: `preset-${Date.now().toString(36)}`, name, instruction },
                  ],
                }));
                pushToast(`Saved prompt preset "${name}".`, 'success');
              }}
              engine={engine}
              onEngineChange={setEngine}
              resolution={resolution}
              onResolutionChange={setResolution}
              fitMode={fitMode}
              onFitModeChange={setFitMode}
              backgroundPreset={backgroundPreset}
              onBackgroundPresetChange={setBackgroundPreset}
              backgroundColor={backgroundColor}
              onBackgroundColorChange={setBackgroundColor}
              format={format}
              onFormatChange={setFormat}
              cutoutMode={cutoutMode}
              onCutoutModeChange={setCutoutMode}
              vinylFinish={vinylFinish}
              onVinylFinishChange={setVinylFinish}
              allowUnvalidatedPreview={allowUnvalidatedPreview}
              onAllowUnvalidatedPreviewChange={setAllowUnvalidatedPreview}
              showMaskOverlay={showMaskOverlay}
              onShowMaskOverlayChange={setShowMaskOverlay}
              showBodyOutline={showBodyOutline}
              onShowBodyOutlineChange={setShowBodyOutline}
              maxRefs={settings.maxReferenceImages}
              mode={studioMode}
              onModeChange={setStudioMode}
              isRendering={isRendering}
              onGenerate={() => void handleStudioGenerate()}
              onDeleteResult={(id) => setHistory((prev) => prev.filter((r) => r.id !== id))}
              onOpenCalibration={(id) => {
                setCalibrationDeviceId(id);
                setActiveNav('calibration');
              }}
              onGoToBatch={() => setActiveNav('batch')}
            />
          )}

          {activeNav === 'batch' && (
            <BatchGeneratorView
              devices={devices}
              artworks={artworks}
              defaultResolution={resolution}
              defaultFitMode={fitMode}
              defaultBackground={backgroundPreset}
              defaultBackgroundColor={backgroundColor}
              defaultFormat={format}
              outputPattern={settings.outputPattern}
              onAddRenderResult={(result) => setHistory((prev) => [result, ...prev])}
              onToast={pushToast}
            />
          )}

          {activeNav === 'worker' && (
            <AIWorkerView
              workerUrl={settings.workerUrl}
              onWorkerUrlChange={(workerUrl) => setSettings((prev) => ({ ...prev, workerUrl }))}
              defaultModel={settings.defaultWorkerModel}
              onDefaultModelChange={(defaultWorkerModel) => {
                setSettings((prev) => ({ ...prev, defaultWorkerModel }));
                setEngine(defaultWorkerModel);
              }}
              defaultQuantization={settings.defaultQuantization}
              onDefaultQuantizationChange={(defaultQuantization) =>
                setSettings((prev) => ({ ...prev, defaultQuantization }))
              }
              workerStatus={workerStatus}
              onWorkerStatusChange={setWorkerStatus}
              onToast={pushToast}
            />
          )}

          {activeNav === 'history' && (
            <HistoryView
              history={history}
              onDeleteResult={(id) => setHistory((prev) => prev.filter((r) => r.id !== id))}
              onClearHistory={() => {
                setHistory([]);
                pushToast('Render history cleared.', 'info');
              }}
              onToast={pushToast}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              onExportBackup={() => ({
                exportedAt: new Date().toISOString(),
                devices,
                artworks,
                references,
                history,
                settings,
              })}
              onImportBackup={(raw) => {
                const data = raw as Partial<{
                  devices: DeviceProfile[];
                  artworks: ArtworkItem[];
                  references: ImageReferenceItem[];
                  history: RenderResult[];
                  settings: AppSettings;
                }>;
                if (Array.isArray(data.devices)) setDevices(data.devices);
                if (Array.isArray(data.artworks)) setArtworks(data.artworks);
                if (Array.isArray(data.references)) setReferences(relabelReferences(data.references));
                if (Array.isArray(data.history)) setHistory(data.history);
                if (data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
              }}
              onResetDemo={() => {
                seededPreviewRef.current = false;
                setDevices(INITIAL_DEVICES);
                setArtworks(INITIAL_ARTWORKS);
                setReferences(INITIAL_REFERENCES);
                setHistory([]);
                setSettings(DEFAULT_SETTINGS);
                setSelectedDeviceIds([INITIAL_DEVICES[0].id]);
                pushToast('Reset studio to initial DEMO data.', 'info');
              }}
              onToast={pushToast}
            />
          )}
        </main>
      </div>

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-16 right-5 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg border ${
                t.tone === 'error'
                  ? 'bg-red-600 text-white border-red-700'
                  : t.tone === 'success'
                    ? 'bg-neutral-900 text-white border-neutral-800'
                    : 'bg-white text-neutral-900 border-neutral-200'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
