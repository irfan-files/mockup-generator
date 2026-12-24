import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Cpu,
  Download,
  Move,
  Pentagon,
  Redo2,
  RotateCcw,
  Save,
  ScanSearch,
  Square,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ArtworkItem,
  CutoutPurpose,
  DeviceCutout,
  DeviceProfile,
  NormalizedPoint,
} from '../types/studio';
import { clamp01, clampCutout, getDeviceDisplayName, round4 } from '../utils/geometry';
import { detectBodyCandidateLocally, renderFlat2DMockup } from '../utils/renderer';
import { requestWorkerCutoutDetection, triggerJsonDownload } from '../utils/storage';

type EditorTool = 'select' | 'circle' | 'rounded_rect' | 'flash' | 'sensor' | 'polygon';

interface CalibrationEditorViewProps {
  devices: DeviceProfile[];
  activeDeviceId: string;
  onSelectDevice: (id: string) => void;
  onSaveDevice: (updated: DeviceProfile) => void;
  artworks: ArtworkItem[];
  workerUrl: string;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export const CalibrationEditorView: React.FC<CalibrationEditorViewProps> = ({
  devices,
  activeDeviceId,
  onSelectDevice,
  onSaveDevice,
  artworks,
  workerUrl,
  onToast,
}) => {
  const sourceDevice = devices.find((d) => d.id === activeDeviceId) ?? devices[0];
  const [draft, setDraft] = useState<DeviceProfile | null>(sourceDevice ?? null);
  const [past, setPast] = useState<DeviceProfile[]>([]);
  const [future, setFuture] = useState<DeviceProfile[]>([]);
  const [tool, setTool] = useState<EditorTool>('select');
  const [selectedCutoutId, setSelectedCutoutId] = useState<string | null>(null);
  const [polygonDraft, setPolygonDraft] = useState<NormalizedPoint[]>([]);
  const [zoom, setZoom] = useState(1);
  const [showSafeArea, setShowSafeArea] = useState(true);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const refUploadInput = useRef<HTMLInputElement>(null);
  const dragState = useRef<{
    kind: 'cutout' | 'body';
    id?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const next = devices.find((d) => d.id === activeDeviceId) ?? devices[0] ?? null;
    setDraft(next ? structuredClone(next) : null);
    setPast([]);
    setFuture([]);
    setSelectedCutoutId(null);
    setPolygonDraft([]);
  }, [activeDeviceId, devices]);

  // Live miniature deterministic Flat 2D masked preview
  useEffect(() => {
    if (!draft || !artworks[0]) {
      setPreviewDataUrl(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      renderFlat2DMockup(draft, artworks[0].dataUrl, {
        fitMode: 'fill',
        backgroundPreset: 'light_gray',
        backgroundColor: '#f2f3f5',
        resolution: '1K',
        format: 'png',
        jpgQuality: 0.9,
        allowUnvalidatedPreview: true,
        showMaskOverlay: false,
        preserveRefInCutouts: true,
        showBodyOutline: true,
        artworkOpacity: 0.96,
        artworkScale: 1,
        artworkOffsetX: 0,
        artworkOffsetY: 0,
      })
        .then((res) => {
          if (!cancelled) setPreviewDataUrl(res.dataUrl);
        })
        .catch(() => {
          if (!cancelled) setPreviewDataUrl(null);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, artworks]);

  if (!draft) {
    return (
      <div className="p-10 text-center text-sm text-neutral-500">
        No device profiles available. Create one in Device Profiles first.
      </div>
    );
  }

  const commit = (updater: (curr: DeviceProfile) => DeviceProfile) => {
    setPast((p) => [...p.slice(-24), structuredClone(draft)]);
    setFuture([]);
    setDraft((curr) => (curr ? updater(curr) : curr));
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [structuredClone(draft), ...f]);
    setDraft(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, structuredClone(draft)]);
    setDraft(next);
  };

  const getNormalizedCoords = (e: React.MouseEvent): NormalizedPoint => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0.5, y: 0.5 };
    return {
      x: round4(clamp01((e.clientX - rect.left) / rect.width)),
      y: round4(clamp01((e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (tool === 'select') return;
    const pt = getNormalizedCoords(e);

    if (tool === 'polygon') {
      setPolygonDraft((pts) => [...pts, pt]);
      return;
    }

    const id = `cut-${Date.now().toString(36)}`;
    let cutout: DeviceCutout;
    if (tool === 'rounded_rect') {
      cutout = clampCutout({
        id,
        name: `camera_module_${draft.cutouts.length + 1}`,
        type: 'rounded_rect',
        purpose: 'camera_module',
        x: Math.max(0, pt.x - 0.12),
        y: Math.max(0, pt.y - 0.08),
        width: 0.24,
        height: 0.14,
        cornerRadius: 0.04,
        preserveReference: true,
      });
    } else if (tool === 'flash') {
      cutout = clampCutout({
        id,
        name: `flash_${draft.cutouts.length + 1}`,
        type: 'circle',
        purpose: 'flash',
        x: pt.x,
        y: pt.y,
        radius: 0.02,
        preserveReference: true,
      });
    } else if (tool === 'sensor') {
      cutout = clampCutout({
        id,
        name: `sensor_${draft.cutouts.length + 1}`,
        type: 'circle',
        purpose: 'sensor',
        x: pt.x,
        y: pt.y,
        radius: 0.024,
        preserveReference: true,
      });
    } else {
      cutout = clampCutout({
        id,
        name: `camera_${draft.cutouts.length + 1}`,
        type: 'circle',
        purpose: 'camera',
        x: pt.x,
        y: pt.y,
        radius: 0.048,
        preserveReference: true,
      });
    }

    commit((curr) => ({ ...curr, cutouts: [...curr.cutouts, cutout] }));
    setSelectedCutoutId(id);
    setTool('select');
  };

  const finishPolygon = () => {
    if (polygonDraft.length < 3) {
      onToast('Polygon requires at least 3 vertices.', 'error');
      return;
    }
    const id = `poly-${Date.now().toString(36)}`;
    const avgX = polygonDraft.reduce((s, p) => s + p.x, 0) / polygonDraft.length;
    const avgY = polygonDraft.reduce((s, p) => s + p.y, 0) / polygonDraft.length;
    const newCutout: DeviceCutout = {
      id,
      name: `polygon_cutout_${draft.cutouts.length + 1}`,
      type: 'polygon',
      purpose: 'camera_module',
      x: round4(avgX),
      y: round4(avgY),
      points: polygonDraft,
      preserveReference: true,
    };
    commit((curr) => ({ ...curr, cutouts: [...curr.cutouts, newCutout] }));
    setPolygonDraft([]);
    setSelectedCutoutId(id);
    setTool('select');
  };

  const handlePointerMove = (e: React.MouseEvent) => {
    if (!dragState.current || !stageRef.current) return;
    const pt = getNormalizedCoords(e);
    const dx = pt.x - dragState.current.startX;
    const dy = pt.y - dragState.current.startY;
    const ds = dragState.current;

    if (ds.kind === 'body') {
      setDraft((curr) => {
        if (!curr) return curr;
        return {
          ...curr,
          body: {
            ...curr.body,
            x: round4(Math.max(0, Math.min(1 - curr.body.width, ds.origX + dx))),
            y: round4(Math.max(0, Math.min(1 - curr.body.height, ds.origY + dy))),
          },
        };
      });
    } else if (ds.kind === 'cutout' && ds.id) {
      setDraft((curr) => {
        if (!curr) return curr;
        return {
          ...curr,
          cutouts: curr.cutouts.map((c) => {
            if (c.id !== ds.id) return c;
            if (c.type === 'polygon' && c.points) {
              return c;
            }
            return clampCutout({
              ...c,
              x: ds.origX + dx,
              y: ds.origY + dy,
            });
          }),
        };
      });
    }
  };

  const handlePointerUp = () => {
    dragState.current = null;
  };

  const handleUploadReference = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onload = () => {
        commit((curr) => ({
          ...curr,
          referenceImageUrl: dataUrl,
          referenceImageName: file.name,
          canvas: {
            width: img.naturalWidth || 1000,
            height: img.naturalHeight || 2000,
          },
          validated: false,
          isDemo: false,
        }));
        onToast(`Loaded reference photo "${file.name}". Profile reset to unvalidated until verified.`, 'info');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleLocalDetect = async () => {
    setIsDetecting(true);
    try {
      const candidate = await detectBodyCandidateLocally(draft.referenceImageUrl);
      commit((curr) => ({
        ...curr,
        body: {
          ...curr.body,
          x: candidate.x,
          y: candidate.y,
          width: candidate.width,
          height: candidate.height,
        },
        validated: false,
      }));
      onToast(candidate.note, 'info');
    } catch {
      onToast('Could not analyze reference image contrast locally.', 'error');
    } finally {
      setIsDetecting(false);
    }
  };

  const handleWorkerDetect = async () => {
    setIsDetecting(true);
    try {
      const res = await requestWorkerCutoutDetection(
        workerUrl,
        draft.referenceImageUrl,
        draft.referenceImageName || 'reference.png'
      );
      if (!res.ok) {
        onToast(res.error || 'Windows AI Worker is offline.', 'error');
        return;
      }
      commit((curr) => ({
        ...curr,
        body: res.body ? { ...curr.body, ...res.body } : curr.body,
        cutouts: res.cutouts && res.cutouts.length > 0 ? res.cutouts : curr.cutouts,
        validated: false,
      }));
      onToast(`Received candidate detections from Windows Worker (${res.engine || 'OpenVINO'}). Review before validating.`, 'success');
    } finally {
      setIsDetecting(false);
    }
  };

  const handleSave = (markValidated?: boolean) => {
    const validated = markValidated ?? draft.validated;
    const nextVersion = draft.version + 1;
    const updated: DeviceProfile = {
      ...draft,
      validated,
      isDemo: markValidated ? false : draft.isDemo,
      version: nextVersion,
      updatedAt: new Date().toISOString(),
      calibrationHistory: [
        {
          version: nextVersion,
          timestamp: new Date().toISOString(),
          note: markValidated
            ? 'Verified and marked VALIDATED in Visual Calibration Editor'
            : 'Saved calibration draft',
          validated,
        },
        ...draft.calibrationHistory.slice(0, 19),
      ],
    };
    setDraft(updated);
    onSaveDevice(updated);
    onToast(
      markValidated
        ? `${updated.brand} ${updated.model} marked VALIDATED (v${nextVersion}).`
        : `Saved ${updated.brand} ${updated.model} (v${nextVersion}).`,
      'success'
    );
  };

  const selectedCutout = draft.cutouts.find((c) => c.id === selectedCutoutId) ?? null;

  const updateCutout = (id: string, patch: Partial<DeviceCutout>) => {
    commit((curr) => ({
      ...curr,
      cutouts: curr.cutouts.map((c) => (c.id === id ? clampCutout({ ...c, ...patch }) : c)),
    }));
  };

  const canvasAspect = draft.canvas.width / Math.max(1, draft.canvas.height);

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      <input
        ref={refUploadInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadReference(f);
          e.target.value = '';
        }}
      />

      {/* Editor Header Toolbar */}
      <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-base font-semibold text-neutral-900 whitespace-nowrap">Calibration Editor</h1>
          <select
            aria-label="Select device to calibrate"
            value={draft.id}
            onChange={(e) => onSelectDevice(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-neutral-50 border border-neutral-200 rounded-lg max-w-[260px]"
          >
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {getDeviceDisplayName(d)} {d.validated ? '(Validated)' : d.isDemo ? '(DEMO)' : '(Draft)'}
              </option>
            ))}
          </select>
          <span className="text-xs text-neutral-500 whitespace-nowrap tabular-nums">
            v{draft.version} · {draft.validated ? 'Validated' : 'Unvalidated'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => refUploadInput.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Reference Photo
          </button>
          <button
            type="button"
            onClick={() => triggerJsonDownload(draft, `${draft.brand}_${draft.model}_profile.json`.replace(/\s+/g, '_').toLowerCase())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save Draft
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Mark Validated
          </button>
        </div>
      </div>

      {/* Editor Body */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_340px] min-h-0 overflow-hidden">
        {/* Left: Canvas Area */}
        <div className="flex flex-col min-h-0 bg-neutral-100/80">
          {/* Toolstrip */}
          <div className="px-4 py-2.5 bg-white border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  ['select', 'Select / Drag', Move],
                  ['circle', 'Camera Circle', Circle],
                  ['rounded_rect', 'Module Rect', Square],
                  ['flash', 'Flash', Circle],
                  ['sensor', 'Sensor', Circle],
                  ['polygon', 'Polygon', Pentagon],
                ] as Array<[EditorTool, string, React.FC<{ className?: string }>]>
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setTool(key);
                    setPolygonDraft([]);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                    tool === key
                      ? 'bg-blue-600 text-white'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
              {tool === 'polygon' && polygonDraft.length > 0 && (
                <button
                  type="button"
                  onClick={finishPolygon}
                  className="px-2.5 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg whitespace-nowrap"
                >
                  Close Polygon ({polygonDraft.length})
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Undo"
                disabled={past.length === 0}
                onClick={handleUndo}
                className="p-1.5 text-neutral-600 hover:bg-neutral-100 rounded-lg disabled:opacity-30"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Redo"
                disabled={future.length === 0}
                onClick={handleRedo}
                className="p-1.5 text-neutral-600 hover:bg-neutral-100 rounded-lg disabled:opacity-30"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Reset calibration"
                onClick={() => {
                  const orig = devices.find((d) => d.id === draft.id);
                  if (orig) {
                    setDraft(structuredClone(orig));
                    setPast([]);
                    setFuture([]);
                    setPolygonDraft([]);
                  }
                }}
                className="p-1.5 text-neutral-600 hover:bg-neutral-100 rounded-lg"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <span className="h-4 w-px bg-neutral-200 mx-1" />
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100))}
                className="p-1.5 text-neutral-600 hover:bg-neutral-100 rounded-lg"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono tabular-nums text-neutral-600 w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100))}
                className="p-1.5 text-neutral-600 hover:bg-neutral-100 rounded-lg"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Normalized Calibration Stage */}
          <div className="flex-1 overflow-auto flex items-center justify-center p-8">
            <div
              ref={stageRef}
              onClick={handleCanvasClick}
              onMouseMove={handlePointerMove}
              onMouseUp={handlePointerUp}
              onMouseLeave={handlePointerUp}
              className="relative bg-white border border-neutral-300 shadow-md select-none"
              style={{
                height: `${560 * zoom}px`,
                width: `${560 * zoom * canvasAspect}px`,
                cursor: tool === 'select' ? 'default' : 'crosshair',
              }}
            >
              <img
                src={draft.referenceImageUrl}
                alt={draft.model}
                draggable={false}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-fill pointer-events-none"
              />

              {/* Normalized SVG Overlay */}
              <svg
                viewBox={`0 0 1 ${1 / canvasAspect}`}
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full"
              >
                {/* Body Contour */}
                <rect
                  x={draft.body.x}
                  y={draft.body.y / canvasAspect}
                  width={draft.body.width}
                  height={draft.body.height / canvasAspect}
                  rx={draft.body.cornerRadius}
                  fill="rgba(37,99,235,0.06)"
                  stroke="#2563eb"
                  strokeWidth="0.006"
                  strokeDasharray="0.02 0.012"
                  className={tool === 'select' ? 'cursor-move' : ''}
                  onMouseDown={(e) => {
                    if (tool !== 'select') return;
                    e.stopPropagation();
                    const pt = getNormalizedCoords(e);
                    setPast((p) => [...p.slice(-24), structuredClone(draft)]);
                    dragState.current = {
                      kind: 'body',
                      startX: pt.x,
                      startY: pt.y,
                      origX: draft.body.x,
                      origY: draft.body.y,
                    };
                  }}
                />

                {/* Safe Area */}
                {showSafeArea && draft.safeArea && (
                  <rect
                    x={draft.safeArea.x}
                    y={draft.safeArea.y / canvasAspect}
                    width={draft.safeArea.width}
                    height={draft.safeArea.height / canvasAspect}
                    fill="none"
                    stroke="#16a34a"
                    strokeWidth="0.004"
                    strokeDasharray="0.012 0.012"
                    pointerEvents="none"
                  />
                )}

                {/* Cutouts */}
                {draft.cutouts.map((c) => {
                  const isSel = c.id === selectedCutoutId;
                  const stroke = isSel ? '#2563eb' : c.purpose === 'flash' ? '#d97706' : '#dc2626';
                  const fill = isSel
                    ? 'rgba(37,99,235,0.22)'
                    : c.purpose === 'flash'
                      ? 'rgba(217,119,6,0.22)'
                      : 'rgba(220,38,38,0.18)';

                  const startDrag = (e: React.MouseEvent) => {
                    if (tool !== 'select') return;
                    e.stopPropagation();
                    setSelectedCutoutId(c.id);
                    const pt = getNormalizedCoords(e);
                    setPast((p) => [...p.slice(-24), structuredClone(draft)]);
                    dragState.current = {
                      kind: 'cutout',
                      id: c.id,
                      startX: pt.x,
                      startY: pt.y,
                      origX: c.x,
                      origY: c.y,
                    };
                  };

                  if (c.type === 'circle') {
                    return (
                      <circle
                        key={c.id}
                        cx={c.x}
                        cy={c.y / canvasAspect}
                        r={c.radius ?? 0.04}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSel ? '0.008' : '0.005'}
                        className="cursor-move"
                        onMouseDown={startDrag}
                      />
                    );
                  }
                  if (c.type === 'rounded_rect') {
                    return (
                      <rect
                        key={c.id}
                        x={c.x}
                        y={c.y / canvasAspect}
                        width={c.width ?? 0.25}
                        height={(c.height ?? 0.15) / canvasAspect}
                        rx={c.cornerRadius ?? 0.04}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSel ? '0.008' : '0.005'}
                        className="cursor-move"
                        onMouseDown={startDrag}
                      />
                    );
                  }
                  if (c.type === 'polygon' && c.points && c.points.length >= 3) {
                    const pts = c.points.map((p) => `${p.x},${p.y / canvasAspect}`).join(' ');
                    return (
                      <polygon
                        key={c.id}
                        points={pts}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSel ? '0.008' : '0.005'}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCutoutId(c.id);
                        }}
                      />
                    );
                  }
                  return null;
                })}

                {/* Active Polygon Draft */}
                {polygonDraft.length > 0 && (
                  <polyline
                    points={polygonDraft.map((p) => `${p.x},${p.y / canvasAspect}`).join(' ')}
                    fill="rgba(37,99,235,0.12)"
                    stroke="#2563eb"
                    strokeWidth="0.006"
                    pointerEvents="none"
                  />
                )}
              </svg>
            </div>
          </div>

          {/* Candidate Assist Footer */}
          <div className="px-5 py-2.5 bg-white border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-xs text-neutral-500">
              AI-assisted results are editable candidates only. Always verify cutout alignment before marking Validated.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isDetecting}
                onClick={handleLocalDetect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-neutral-100 hover:bg-neutral-200 rounded-lg text-neutral-800 whitespace-nowrap"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                Local Contour Candidate
              </button>
              <button
                type="button"
                disabled={isDetecting}
                onClick={handleWorkerDetect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg whitespace-nowrap"
              >
                <Cpu className="w-3.5 h-3.5" />
                Windows Worker Detect
              </button>
            </div>
          </div>
        </div>

        {/* Right: Inspector Panel */}
        <aside className="border-t lg:border-t-0 lg:border-l border-neutral-200 bg-white overflow-y-auto p-5 space-y-5">
          {/* Live Preview */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold text-neutral-900">Live Cutout Preview</h2>
              <label className="flex items-center gap-1.5 text-[11px] text-neutral-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSafeArea}
                  onChange={(e) => setShowSafeArea(e.target.checked)}
                  className="accent-blue-600"
                />
                Safe Area
              </label>
            </div>
            <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3 flex items-center justify-center h-44">
              {previewDataUrl ? (
                <img
                  src={previewDataUrl}
                  alt="Live calibration masked preview"
                  referrerPolicy="no-referrer"
                  className="h-full w-auto object-contain rounded"
                />
              ) : (
                <span className="text-xs text-neutral-400">Preview renders with artwork</span>
              )}
            </div>
          </div>

          {/* Body Coordinates (Normalized 0..1) */}
          <div className="pt-4 border-t border-neutral-100">
            <h2 className="text-xs font-semibold text-neutral-900 mb-2.5">Body Contour (0–1)</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  ['x', 'X'],
                  ['y', 'Y'],
                  ['width', 'Width'],
                  ['height', 'Height'],
                ] as Array<['x' | 'y' | 'width' | 'height', string]>
              ).map(([field, label]) => (
                <label key={field} className="block">
                  <span className="text-[11px] text-neutral-500">{label}</span>
                  <input
                    type="number"
                    step="0.005"
                    min="0"
                    max="1"
                    value={draft.body[field]}
                    onChange={(e) =>
                      commit((curr) => ({
                        ...curr,
                        body: { ...curr.body, [field]: round4(clamp01(Number(e.target.value))) },
                      }))
                    }
                    className="w-full mt-0.5 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-neutral-200 rounded-lg"
                  />
                </label>
              ))}
            </div>
            <label className="block mt-3">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 mb-1">
                <span>Corner Radius</span>
                <span className="font-mono tabular-nums">{draft.body.cornerRadius.toFixed(3)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="0.2"
                step="0.002"
                value={draft.body.cornerRadius}
                onChange={(e) =>
                  commit((curr) => ({
                    ...curr,
                    body: { ...curr.body, cornerRadius: round4(Number(e.target.value)) },
                  }))
                }
                className="w-full accent-blue-600"
              />
            </label>
          </div>

          {/* Cutout Elements List */}
          <div className="pt-4 border-t border-neutral-100">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold text-neutral-900">
                Cutouts ({draft.cutouts.length})
              </h2>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {draft.cutouts.map((c) => {
                const isSel = c.id === selectedCutoutId;
                return (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs ${
                      isSel ? 'border-blue-600 bg-blue-50/50' : 'border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCutoutId(c.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="font-medium text-neutral-900 truncate">{c.name}</div>
                      <div className="text-[10px] text-neutral-500 font-mono tabular-nums">
                        {c.type} · {c.purpose}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete cutout ${c.name}`}
                      onClick={() => {
                        commit((curr) => ({
                          ...curr,
                          cutouts: curr.cutouts.filter((item) => item.id !== c.id),
                        }));
                        if (selectedCutoutId === c.id) setSelectedCutoutId(null);
                      }}
                      className="p-1 text-neutral-400 hover:text-red-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
              {draft.cutouts.length === 0 && (
                <div className="text-xs text-neutral-400 py-3 text-center">
                  No cutouts drawn yet. Pick a tool above to add cameras, flash, or sensors.
                </div>
              )}
            </div>
          </div>

          {/* Selected Cutout Exact Inspector */}
          {selectedCutout && (
            <div className="pt-4 border-t border-neutral-100 space-y-2.5">
              <h2 className="text-xs font-semibold text-neutral-900">Edit Cutout</h2>
              <label className="block">
                <span className="text-[11px] text-neutral-500">Name</span>
                <input
                  type="text"
                  value={selectedCutout.name}
                  onChange={(e) => updateCutout(selectedCutout.id, { name: e.target.value })}
                  className="w-full mt-0.5 px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-neutral-500">Purpose</span>
                <select
                  value={selectedCutout.purpose}
                  onChange={(e) =>
                    updateCutout(selectedCutout.id, { purpose: e.target.value as CutoutPurpose })
                  }
                  className="w-full mt-0.5 px-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="camera">Camera Lens</option>
                  <option value="camera_module">Camera Module</option>
                  <option value="flash">Flash</option>
                  <option value="sensor">Sensor</option>
                  <option value="lidar">LiDAR</option>
                  <option value="other">Other</option>
                </select>
              </label>
              {selectedCutout.type === 'circle' && (
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-neutral-500">X</span>
                    <input
                      type="number"
                      step="0.005"
                      value={selectedCutout.x}
                      onChange={(e) => updateCutout(selectedCutout.id, { x: Number(e.target.value) })}
                      className="w-full px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-neutral-500">Y</span>
                    <input
                      type="number"
                      step="0.005"
                      value={selectedCutout.y}
                      onChange={(e) => updateCutout(selectedCutout.id, { y: Number(e.target.value) })}
                      className="w-full px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-neutral-500">Radius</span>
                    <input
                      type="number"
                      step="0.002"
                      value={selectedCutout.radius ?? 0.04}
                      onChange={(e) =>
                        updateCutout(selectedCutout.id, { radius: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                    />
                  </label>
                </div>
              )}
              {selectedCutout.type === 'rounded_rect' && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-neutral-500">X</span>
                    <input
                      type="number"
                      step="0.005"
                      value={selectedCutout.x}
                      onChange={(e) => updateCutout(selectedCutout.id, { x: Number(e.target.value) })}
                      className="w-full px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-neutral-500">Y</span>
                    <input
                      type="number"
                      step="0.005"
                      value={selectedCutout.y}
                      onChange={(e) => updateCutout(selectedCutout.id, { y: Number(e.target.value) })}
                      className="w-full px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-neutral-500">Width</span>
                    <input
                      type="number"
                      step="0.005"
                      value={selectedCutout.width ?? 0.24}
                      onChange={(e) =>
                        updateCutout(selectedCutout.id, { width: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-neutral-500">Height</span>
                    <input
                      type="number"
                      step="0.005"
                      value={selectedCutout.height ?? 0.14}
                      onChange={(e) =>
                        updateCutout(selectedCutout.id, { height: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                    />
                  </label>
                  <label className="block col-span-2">
                    <span className="text-[10px] text-neutral-500">Corner Radius</span>
                    <input
                      type="number"
                      step="0.005"
                      value={selectedCutout.cornerRadius ?? 0.04}
                      onChange={(e) =>
                        updateCutout(selectedCutout.id, { cornerRadius: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 text-xs font-mono border border-neutral-200 rounded"
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
