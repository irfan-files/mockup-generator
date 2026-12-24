import React from 'react';
import {
  ArrowRight,
  Cpu,
  Image as ImageIcon,
  Layers,
  Play,
  Sliders,
  Smartphone,
} from 'lucide-react';
import type {
  ArtworkItem,
  DeviceProfile,
  NavSection,
  RenderResult,
  WorkerStatus,
} from '../types/studio';

interface DashboardViewProps {
  devices: DeviceProfile[];
  artworks: ArtworkItem[];
  history: RenderResult[];
  workerStatus: WorkerStatus | null;
  onNavigate: (section: NavSection) => void;
  onOpenCalibration: (deviceId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  devices,
  artworks,
  history,
  workerStatus,
  onNavigate,
  onOpenCalibration,
}) => {
  const validatedCount = devices.filter((d) => d.validated).length;
  const demoCount = devices.filter((d) => d.isDemo).length;

  return (
    <div className="h-full overflow-y-auto bg-white p-6 lg:p-10">
      <div className="max-w-[1160px] mx-auto space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight text-neutral-900">
              Garskin Local Studio
            </h1>
            <p className="text-sm text-neutral-500 mt-1">
              Deterministic Flat 2D vinyl mockup workspace. Runs locally with zero paid cloud APIs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Open Mockup Studio
          </button>
        </div>

        {/* Clean Tabular Summary Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-neutral-200 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-neutral-200 overflow-hidden">
          {[
            { label: 'Device Profiles', value: String(devices.length), sub: `${validatedCount} validated · ${demoCount} DEMO` },
            { label: 'Artwork Library', value: String(artworks.length), sub: 'Ready for batch matrix' },
            { label: 'Rendered Mockups', value: String(history.length), sub: 'Saved locally' },
            { label: 'AI Worker (LAN)', value: workerStatus?.online ? 'Online' : 'Offline', sub: workerStatus?.online ? workerStatus.accelerator : 'Browser fallback ready' },
          ].map((stat) => (
            <div key={stat.label} className="p-5 bg-white">
              <div className="text-xs text-neutral-500">{stat.label}</div>
              <div className="text-2xl font-semibold text-neutral-900 tabular-nums mt-1.5">{stat.value}</div>
              <div className="text-xs text-neutral-500 mt-1">{stat.sub}</div>
            </div>
          ))}
        </div>

        {/* Quick Workflow Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { title: 'Mockup Studio', desc: 'Multi-reference prompt composer & instant Flat 2D preview.', nav: 'studio' as NavSection, icon: Layers },
            { title: 'Calibration Editor', desc: 'Trace body contour, rounded modules, cameras, and flash.', nav: 'calibration' as NavSection, icon: Sliders },
            { title: 'Artwork Manager', desc: 'Batch upload 100+ JPG, PNG, or WEBP vinyl designs.', nav: 'artworks' as NavSection, icon: ImageIcon },
            { title: 'Batch Generator', desc: 'Full matrix queue with pause, resume, and ZIP export.', nav: 'batch' as NavSection, icon: Cpu },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onNavigate(item.nav)}
                className="text-left p-5 rounded-2xl border border-neutral-200 hover:border-neutral-400 transition-colors flex flex-col gap-3"
              >
                <Icon className="w-5 h-5 text-neutral-800" />
                <div>
                  <div className="text-sm font-semibold text-neutral-900 flex items-center justify-between">
                    {item.title}
                    <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
                  </div>
                  <p className="text-xs text-neutral-500 mt-1 leading-relaxed">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Templates Requiring Calibration */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="border border-neutral-200 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-neutral-900">Profiles Pending Calibration</h2>
              <button
                type="button"
                onClick={() => onNavigate('devices')}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-neutral-100">
              {devices
                .filter((d) => !d.validated)
                .slice(0, 5)
                .map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Smartphone className="w-4 h-4 text-neutral-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-neutral-900 truncate">
                          {d.brand} {d.model}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {d.isDemo ? 'DEMO template' : 'Draft'} · {d.cutouts.length} cutouts
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenCalibration(d.id)}
                      className="px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
                    >
                      Calibrate
                    </button>
                  </div>
                ))}
              {devices.every((d) => d.validated) && (
                <div className="py-6 text-xs text-neutral-500 text-center">
                  All device profiles are verified and validated.
                </div>
              )}
            </div>
          </section>

          <section className="border border-neutral-200 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-neutral-900">Recent Renders</h2>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                Open history
              </button>
            </div>
            {history.length > 0 ? (
              <div className="grid grid-cols-3 gap-3">
                {history.slice(0, 3).map((r) => (
                  <div key={r.id} className="border border-neutral-200 rounded-xl overflow-hidden bg-neutral-50">
                    <div className="aspect-[3/4] p-2">
                      <img
                        src={r.outputUrl}
                        alt={r.artworkName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="px-2 py-1.5 bg-white border-t border-neutral-100 text-[10px] font-medium text-neutral-800 truncate">
                      {r.model}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-xs text-neutral-500 text-center">
                No mockups rendered yet. Generate your first mockup in Studio.
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
