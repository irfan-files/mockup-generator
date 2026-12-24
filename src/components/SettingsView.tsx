import React, { useRef } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import type {
  AppSettings,
  BackgroundPreset,
  ExportFormat,
  FitMode,
  ResolutionPreset,
} from '../types/studio';
import { triggerJsonDownload } from '../utils/storage';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportBackup: () => unknown;
  onImportBackup: (data: unknown) => void;
  onResetDemo: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetDemo,
  onToast,
}) => {
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const handleRestore = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        onImportBackup(parsed);
        onToast('Local studio database restored successfully.', 'success');
      } catch {
        onToast('Invalid backup JSON file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="h-full overflow-y-auto bg-white p-6 lg:p-10">
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleRestore(f);
          e.target.value = '';
        }}
      />

      <div className="max-w-[820px] mx-auto space-y-8">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-neutral-900">Settings</h1>
          <p className="text-sm text-neutral-500 mt-1">
            Configure local server defaults, output naming templates, and database backup.
          </p>
        </div>

        <section className="border border-neutral-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-neutral-900">Render Defaults</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs text-neutral-600">Default Background</span>
              <select
                value={settings.defaultBackground}
                onChange={(e) =>
                  onUpdateSettings({ defaultBackground: e.target.value as BackgroundPreset })
                }
                className="w-full mt-1 px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white"
              >
                <option value="white">White (#FFFFFF)</option>
                <option value="light_gray">Light Gray (#F2F3F5)</option>
                <option value="custom">Custom Color</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-neutral-600">Default Format</span>
              <select
                value={settings.defaultFormat}
                onChange={(e) => onUpdateSettings({ defaultFormat: e.target.value as ExportFormat })}
                className="w-full mt-1 px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white"
              >
                <option value="png">PNG</option>
                <option value="jpg">JPG</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-neutral-600">Default Resolution</span>
              <select
                value={settings.defaultResolution}
                onChange={(e) =>
                  onUpdateSettings({ defaultResolution: e.target.value as ResolutionPreset })
                }
                className="w-full mt-1 px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white"
              >
                <option value="1K">1K</option>
                <option value="2K">2K</option>
                <option value="4K">4K</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-neutral-600">Default Artwork Fit</span>
              <select
                value={settings.defaultFitMode}
                onChange={(e) => onUpdateSettings({ defaultFitMode: e.target.value as FitMode })}
                className="w-full mt-1 px-3 py-2 text-sm border border-neutral-200 rounded-xl bg-white"
              >
                <option value="fill">Fill (Preserve Ratio)</option>
                <option value="fit">Fit Inside Body</option>
                <option value="crop">Crop</option>
                <option value="stretch">Stretch (Warning)</option>
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-xs text-neutral-600">Output Path Naming Pattern</span>
            <input
              type="text"
              value={settings.outputPattern}
              onChange={(e) => onUpdateSettings({ outputPattern: e.target.value })}
              className="w-full mt-1 px-3 py-2 text-sm font-mono border border-neutral-200 rounded-xl"
            />
            <span className="text-[11px] text-neutral-400 mt-1 block">
              Variables: {'{brand}'}, {'{model}'}, {'{artwork}'}
            </span>
          </label>
          <label className="block">
            <span className="block text-xs text-neutral-600">Max Reference Images per Project</span>
            <input
              type="number"
              min={2}
              max={100}
              value={settings.maxReferenceImages}
              onChange={(e) =>
                onUpdateSettings({ maxReferenceImages: Math.max(2, Math.min(100, Number(e.target.value))) })
              }
              className="w-36 mt-1 px-3 py-2 text-sm font-mono tabular-nums border border-neutral-200 rounded-xl"
            />
          </label>
        </section>

        <section className="border border-neutral-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-neutral-900">Local Network Endpoints</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs text-neutral-600">MacBook FastAPI Server (Optional)</span>
              <input
                type="text"
                value={settings.serverUrl}
                onChange={(e) => onUpdateSettings({ serverUrl: e.target.value })}
                className="w-full mt-1 px-3 py-2 text-sm font-mono border border-neutral-200 rounded-xl"
              />
            </label>
            <label className="block">
              <span className="text-xs text-neutral-600">Windows AI Worker URL</span>
              <input
                type="text"
                value={settings.workerUrl}
                onChange={(e) => onUpdateSettings({ workerUrl: e.target.value })}
                className="w-full mt-1 px-3 py-2 text-sm font-mono border border-neutral-200 rounded-xl"
              />
            </label>
          </div>
        </section>

        <section className="border border-neutral-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-neutral-900">Local Database Backup &amp; Restore</h2>
          <p className="text-xs text-neutral-500">
            All data stays on your local disk under <span className="font-mono">data/</span> (or SQLite when running the companion Python server). Export a JSON backup anytime.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                triggerJsonDownload(onExportBackup(), `garskin_studio_backup_${Date.now()}.json`);
                onToast('Backup JSON downloaded.', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup JSON
            </button>
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-neutral-200 rounded-xl hover:bg-neutral-50"
            >
              <Upload className="w-3.5 h-3.5" />
              Restore Backup
            </button>
            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-600 border border-red-200 rounded-xl hover:bg-red-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Demo Data
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
