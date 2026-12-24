import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ALL_BRANDS, buildDemoReferenceSvg } from '../data/demoAssets';
import type { DeviceBrand, DeviceProfile } from '../types/studio';
import { validateDeviceProfile } from '../utils/geometry';
import { triggerJsonDownload } from '../utils/storage';
import { ImportDevicesExcelModal } from './ImportDevicesExcelModal';

interface DeviceProfilesViewProps {
  devices: DeviceProfile[];
  onCreateDevice: (device: DeviceProfile) => void;
  onCreateDevices: (devices: DeviceProfile[], openFirstInCalibration?: boolean) => void;
  onDeleteDevice: (id: string) => void;
  onOpenCalibration: (id: string) => void;
  onUseInStudio: (id: string) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export const DeviceProfilesView: React.FC<DeviceProfilesViewProps> = ({
  devices,
  onCreateDevice,
  onCreateDevices,
  onDeleteDevice,
  onOpenCalibration,
  onUseInStudio,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState<string>('All');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showExcelImportModal, setShowExcelImportModal] = useState(false);
  const [brand, setBrand] = useState<DeviceBrand>('Samsung');
  const [series, setSeries] = useState('');
  const [model, setModel] = useState('');
  const [variant, setVariant] = useState('Standard');
  const [formError, setFormError] = useState('');
  const importInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (brandFilter !== 'All' && d.brand !== brandFilter) return false;
      if (!q) return true;
      return `${d.brand} ${d.series} ${d.model} ${d.variant}`.toLowerCase().includes(q);
    });
  }, [devices, search, brandFilter]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const trimmedModel = model.trim();
    if (!trimmedModel) {
      setFormError('Model name is required.');
      return;
    }

    const baseBody = { x: 0.14, y: 0.08, width: 0.72, height: 0.84, cornerRadius: 0.07 };
    const newProfile: DeviceProfile = {
      id: `dev-${Date.now().toString(36)}`,
      brand,
      series: series.trim() || `${brand} Series`,
      model: trimmedModel,
      variant: variant.trim() || 'Standard',
      canvas: { width: 1000, height: 2000 },
      body: baseBody,
      safeArea: { x: 0.18, y: 0.34, width: 0.64, height: 0.54 },
      cutouts: [],
      referenceImageUrl: buildDemoReferenceSvg({
        canvasW: 1000,
        canvasH: 2000,
        body: baseBody,
        bodyColor: '#3a3d45',
        frameColor: '#23262c',
        cutouts: [],
        subtleLabel: 'UPLOAD REF',
      }),
      referenceImageName: 'blank_template.svg',
      validated: false,
      isDemo: false,
      version: 1,
      bodyColorHex: '#3a3d45',
      notes: 'No camera cutouts guessed. Upload reference photo and calibrate manually.',
      updatedAt: new Date().toISOString(),
      calibrationHistory: [
        {
          version: 1,
          timestamp: new Date().toISOString(),
          note: 'Created uncalibrated profile without guessed camera coordinates',
          validated: false,
        },
      ],
    };

    const issues = validateDeviceProfile(newProfile);
    if (issues.length > 0) {
      setFormError(issues[0].message);
      return;
    }

    onCreateDevice(newProfile);
    setShowCreateModal(false);
    setSeries('');
    setModel('');
    setVariant('Standard');
    onToast(`Created uncalibrated profile "${brand} ${trimmedModel}". Open Calibration Editor to upload a reference photo.`, 'success');
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as DeviceProfile;
        const issues = validateDeviceProfile(parsed);
        if (issues.length > 0) {
          onToast(`Invalid profile JSON: ${issues[0].message}`, 'error');
          return;
        }
        const imported: DeviceProfile = {
          ...parsed,
          id: `imp-${Date.now().toString(36)}`,
          updatedAt: new Date().toISOString(),
        };
        onCreateDevice(imported);
        onToast(`Imported profile "${imported.brand} ${imported.model}".`, 'success');
      } catch {
        onToast('Could not parse JSON profile file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="h-full overflow-y-auto bg-white p-6 lg:p-10">
      <input
        ref={importInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportJson(f);
          e.target.value = '';
        }}
      />

      <div className="max-w-[1160px] mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight text-neutral-900">Device Profiles</h1>
            <p className="text-sm text-neutral-500 mt-1">
              Normalized 0–1 body &amp; camera geometry database. Demo profiles are explicitly marked Unvalidated until calibrated against your photo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowExcelImportModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-xl hover:bg-emerald-100 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Import Excel
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-neutral-200 rounded-xl hover:bg-neutral-50 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Profile
            </button>
          </div>
        </div>

        {/* Search & Brand Filter */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand, series, model, or variant..."
              aria-label="Search device profiles"
              className="w-full pl-10 pr-4 py-2 text-sm border border-neutral-200 rounded-xl focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter devices by brand"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="px-3.5 py-2 text-sm border border-neutral-200 rounded-xl bg-white"
          >
            <option value="All">All Brands</option>
            {ALL_BRANDS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        {/* Profile Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((dev) => (
            <div
              key={dev.id}
              className="bg-white border border-neutral-200 rounded-2xl p-4 flex flex-col gap-4 hover:border-neutral-300 transition-colors"
            >
              <div className="flex items-start gap-4">
                <div className="w-16 h-28 rounded-xl bg-neutral-50 border border-neutral-200 p-1.5 shrink-0 flex items-center justify-center">
                  <img
                    src={dev.referenceImageUrl}
                    alt={dev.model}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-neutral-500 truncate">
                    {dev.brand} · {dev.series}
                  </div>
                  <h2 className="text-sm font-semibold text-neutral-900 mt-0.5 truncate">
                    {dev.model}
                  </h2>
                  <div className="text-xs text-neutral-500 mt-1 tabular-nums">
                    {dev.variant} · {dev.cutouts.length} cutouts · v{dev.version}
                  </div>
                  <div className="text-xs font-medium mt-2">
                    {dev.validated ? (
                      <span className="text-emerald-700">Validated</span>
                    ) : dev.isDemo ? (
                      <span className="text-amber-700">DEMO · Unvalidated</span>
                    ) : (
                      <span className="text-neutral-600">Draft · Needs Calibration</span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-neutral-400 tabular-nums mt-1">
                    {dev.canvas.width}×{dev.canvas.height}px
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-neutral-100 mt-auto">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenCalibration(dev.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 whitespace-nowrap"
                  >
                    <Sliders className="w-3 h-3" />
                    Calibrate
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseInStudio(dev.id)}
                    className="px-3 py-1.5 text-xs font-medium border border-neutral-200 text-neutral-800 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
                  >
                    Use
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Export JSON for ${dev.model}`}
                    onClick={() =>
                      triggerJsonDownload(
                        dev,
                        `${dev.brand}_${dev.model}_profile.json`.replace(/\s+/g, '_').toLowerCase()
                      )
                    }
                    className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete profile ${dev.model}`}
                    onClick={() => onDeleteDevice(dev.id)}
                    className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="py-12 text-center border border-dashed border-neutral-200 rounded-2xl text-sm text-neutral-500">
            No device profiles match your filter.
          </div>
        )}
      </div>

      {/* Create Profile Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-label="Create new device profile"
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-neutral-900">Create Device Profile</h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-neutral-400 hover:text-neutral-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-neutral-500">
              New profiles start empty with zero guessed camera cutouts. Upload your real reference photo in Calibration Editor to trace body and lenses accurately.
            </p>
            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-neutral-700">Brand</span>
                <select
                  value={brand}
                  onChange={(e) => setBrand(e.target.value as DeviceBrand)}
                  className="w-full mt-1 px-3 py-2 text-sm border border-neutral-200 rounded-lg bg-white"
                >
                  {ALL_BRANDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-neutral-700">Series</span>
                <input
                  type="text"
                  value={series}
                  onChange={(e) => setSeries(e.target.value)}
                  placeholder="e.g. Galaxy S25, Redmi Note 14"
                  className="w-full mt-1 px-3 py-2 text-sm border border-neutral-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-neutral-700">Model Name *</span>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g. S25 Ultra"
                  required
                  className="w-full mt-1 px-3 py-2 text-sm border border-neutral-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-neutral-700">Variant</span>
                <input
                  type="text"
                  value={variant}
                  onChange={(e) => setVariant(e.target.value)}
                  placeholder="e.g. Global / 5G"
                  className="w-full mt-1 px-3 py-2 text-sm border border-neutral-200 rounded-lg"
                />
              </label>
            </div>
            {formError && <p className="text-xs text-red-600">{formError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800"
              >
                Create Profile
              </button>
            </div>
          </form>
        </div>
      )}
      {showExcelImportModal && (
        <ImportDevicesExcelModal
          onClose={() => setShowExcelImportModal(false)}
          onImportDevices={(importedProfiles, openFirst) => {
            onCreateDevices(importedProfiles, openFirst);
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
};
