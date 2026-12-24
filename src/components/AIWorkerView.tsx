import React, { useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  Laptop,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type {
  QuantizationMode,
  WorkerModelId,
  WorkerStatus,
} from '../types/studio';
import { evaluateWorkerModelFit, WORKER_MODEL_SPECS } from '../utils/geometry';
import { checkWorkerHealth, requestWorkerGenerateImage } from '../utils/storage';

interface AIWorkerViewProps {
  workerUrl: string;
  onWorkerUrlChange: (url: string) => void;
  defaultModel: WorkerModelId;
  onDefaultModelChange: (modelId: WorkerModelId) => void;
  defaultQuantization: QuantizationMode;
  onDefaultQuantizationChange: (q: QuantizationMode) => void;
  workerStatus: WorkerStatus | null;
  onWorkerStatusChange: (status: WorkerStatus) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export const AIWorkerView: React.FC<AIWorkerViewProps> = ({
  workerUrl,
  onWorkerUrlChange,
  defaultModel,
  onDefaultModelChange,
  defaultQuantization,
  onDefaultQuantizationChange,
  workerStatus,
  onWorkerStatusChange,
  onToast,
}) => {
  const [urlDraft, setUrlDraft] = useState(workerUrl);
  const [checking, setChecking] = useState(false);
  const [testPrompt, setTestPrompt] = useState(
    'minimalist japanese crimson sun waves vinyl skin pattern, flat 2D texture, crisp vector detail'
  );
  const [isTestingGen, setIsTestingGen] = useState(false);
  const [testImageUrl, setTestImageUrl] = useState<string | null>(null);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const cleaned = urlDraft.trim();
      onWorkerUrlChange(cleaned);
      const status = await checkWorkerHealth(cleaned);
      onWorkerStatusChange(status);
      if (status.online) {
        onToast(`Connected to ${status.deviceName} (${status.accelerator}).`, 'success');
      } else {
        onToast(status.error || 'Worker offline. Local fallback remains active.', 'info');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleTestGenerate = async () => {
    setIsTestingGen(true);
    try {
      const spec = WORKER_MODEL_SPECS.find((m) => m.id === defaultModel);
      const res = await requestWorkerGenerateImage({
        workerUrl: urlDraft.trim(),
        modelId: defaultModel,
        prompt: testPrompt,
        width: 512,
        height: 1024,
        steps: spec?.defaultSteps ?? 4,
        guidanceScale: spec?.defaultGuidance ?? 0,
        quantization: defaultQuantization,
      });
      if (!res.ok || !res.image_data_url) {
        onToast(res.error || 'Worker could not generate image.', 'error');
        return;
      }
      setTestImageUrl(res.image_data_url);
      onToast(
        `Generated test image with ${spec?.label ?? defaultModel} in ${res.elapsed_sec ?? '?'}s.`,
        'success'
      );
    } finally {
      setIsTestingGen(false);
    }
  };

  const firewallCmd = `New-NetFirewallRule -DisplayName "Garskin AI Worker LAN" -Direction Inbound -Protocol TCP -LocalPort 8010 -Profile Private -Action Allow`;

  const getModelInstallStatus = (id: WorkerModelId) => {
    if (!workerStatus?.online) return 'Worker offline';
    const found = workerStatus.modelStatuses?.find((m) => m.id === id);
    if (!found) return 'Not checked';
    return found.installed
      ? `Installed · ${found.format || found.backend || 'Local'}`
      : 'Weights missing';
  };

  return (
    <div className="h-full overflow-y-auto bg-white p-6 lg:p-10">
      <div className="max-w-[1080px] mx-auto space-y-8">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-neutral-900">
            AI Worker &amp; Diffusion Engines
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Run <strong>Stable Diffusion 3.5 Medium</strong>, <strong>FLUX.1 [schnell]</strong>, and <strong>FLUX.1 [dev]</strong> locally on your Windows Intel Arc A350M (4 GB VRAM · 32 GB RAM) over Private LAN. Generated artwork is always masked deterministically so camera cutouts stay locked.
          </p>
        </div>

        {/* Two-Computer Topology */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="border border-neutral-200 rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Laptop className="w-5 h-5 text-neutral-900" />
                <h2 className="text-sm font-semibold text-neutral-900">Computer A — Primary Server</h2>
              </div>
              <span className="text-xs font-medium text-emerald-700">Active</span>
            </div>
            <p className="text-xs text-neutral-600">MacBook Pro M1 Pro · 16 GB RAM</p>
            <p className="font-mono text-[11px] text-neutral-500">
              FastAPI Port 8000 / Studio Port 3000 · SQLite &amp; Deterministic Masking
            </p>
          </div>

          <div className="border border-neutral-200 rounded-2xl p-6 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Cpu className="w-5 h-5 text-blue-600" />
                <h2 className="text-sm font-semibold text-neutral-900">Computer B — Windows AI Worker</h2>
              </div>
              <span
                className={`text-xs font-medium ${
                  workerStatus?.online ? 'text-emerald-700' : 'text-neutral-500'
                }`}
              >
                {workerStatus?.online ? 'Online' : 'Offline'}
              </span>
            </div>
            <p className="text-xs text-neutral-600">
              Intel Arc A350M (4 GB VRAM) · 32 GB System RAM
            </p>
            <p className="font-mono text-[11px] text-neutral-500">
              Port 8010 · OpenCV + OpenVINO INT4 / stable-diffusion.cpp GGUF Q4 + CPU Offload
            </p>
          </div>
        </div>

        {/* Local Diffusion Models Selector */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-neutral-900">
              Windows Worker Diffusion Models
            </h2>
            <label className="flex items-center gap-2 text-xs">
              <span className="text-neutral-500">Memory Strategy</span>
              <select
                value={defaultQuantization}
                onChange={(e) => onDefaultQuantizationChange(e.target.value as QuantizationMode)}
                className="px-3 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs font-medium"
              >
                <option value="gguf_q4">GGUF Q4 + 32 GB RAM Offload (Recommended)</option>
                <option value="int4_ov">OpenVINO INT4 (Arc GPU / CPU)</option>
                <option value="fp16_cpu_offload">Diffusers FP16 Sequential Offload</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {WORKER_MODEL_SPECS.map((spec) => {
              const selected = defaultModel === spec.id;
              const fit = evaluateWorkerModelFit(spec.id, 4, 32);
              const installLabel = getModelInstallStatus(spec.id);
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => onDefaultModelChange(spec.id)}
                  className={`text-left p-5 rounded-2xl border transition-colors flex flex-col gap-3 ${
                    selected
                      ? 'border-neutral-900 bg-neutral-50/80'
                      : 'border-neutral-200 bg-white hover:border-neutral-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                      <div className="text-sm font-semibold text-neutral-900">{spec.label}</div>
                      <div className="text-[10px] font-mono text-neutral-500 mt-0.5 truncate" title={spec.repoId}>
                        {spec.repoId}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap ${
                        selected ? 'text-blue-700' : 'text-neutral-400'
                      }`}
                    >
                      {selected ? 'Active' : 'Select'}
                    </span>
                  </div>

                  <p className="text-xs text-neutral-600 leading-relaxed">{spec.arcNote}</p>

                  <div className="mt-auto pt-3 border-t border-neutral-100 space-y-1 text-[11px] text-neutral-500 tabular-nums">
                    <div>
                      Default: {spec.defaultSteps} steps · Guidance {spec.defaultGuidance}
                    </div>
                    <div>Mode (4 GB / 32 GB): {fit.modeLabel}</div>
                    <div className="font-medium text-neutral-700">Status: {installLabel}</div>
                    <div className="text-neutral-400">{spec.license}</div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-2.5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>4 GB VRAM Hardware Reality:</strong> Full FP16/BF16 weights for SD 3.5 Medium (~10+ GB) and FLUX.1 (~24 GB) cannot fit inside the Intel Arc A350M&apos;s 4 GB VRAM alone. Use quantized <strong>GGUF Q4</strong> (via <span className="font-mono">stable-diffusion.cpp</span>) or <strong>OpenVINO INT4 + 32 GB RAM sequential offload</strong> with tiled VAE. No fake weights are bundled — download models locally via <span className="font-mono">scripts/install_windows_diffusion.ps1</span>.
            </p>
          </div>
        </section>

        {/* Worker Endpoint Control & Test Generation */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="border border-neutral-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-neutral-900">Worker Connection</h2>
            <div className="flex items-center gap-2.5">
              <input
                type="text"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="http://192.168.1.50:8010"
                aria-label="Windows AI Worker LAN URL"
                className="flex-1 min-w-0 px-3 py-2 text-sm font-mono border border-neutral-200 rounded-xl focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                disabled={checking}
                onClick={handleCheck}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                Check Health
              </button>
            </div>

            {workerStatus && (
              <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 text-xs space-y-1">
                <div className="font-semibold text-neutral-900">
                  {workerStatus.online
                    ? `Connected · ${workerStatus.deviceName}`
                    : 'Worker Unreachable'}
                </div>
                {workerStatus.online ? (
                  <div className="text-neutral-600 font-mono text-[11px] space-y-0.5">
                    <div>Runtime: {workerStatus.runtime}</div>
                    <div>Active Device: {workerStatus.accelerator}</div>
                    <div>
                      Backends:{' '}
                      {workerStatus.diffusionBackends?.length
                        ? workerStatus.diffusionBackends.join(', ')
                        : 'OpenCV only (install diffusion deps)'}
                    </div>
                  </div>
                ) : (
                  <p className="text-neutral-600 leading-relaxed">{workerStatus.error}</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              {[
                'GET /health',
                'GET /device',
                'GET /models',
                'POST /detect-cutouts',
                'POST /generate-image',
                'POST /analyze-reference',
              ].map((ep) => (
                <div
                  key={ep}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-50 border border-neutral-200 font-mono text-[10px] text-neutral-700 truncate"
                >
                  {ep}
                </div>
              ))}
            </div>
          </div>

          <div className="border border-neutral-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-neutral-900">
              Test Local Diffusion Endpoint
            </h2>
            <textarea
              rows={3}
              value={testPrompt}
              onChange={(e) => setTestPrompt(e.target.value)}
              aria-label="Test diffusion prompt"
              className="w-full resize-none px-3 py-2 text-xs border border-neutral-200 rounded-xl focus:border-blue-600 focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-neutral-500">
                Target:{' '}
                <strong className="text-neutral-800">
                  {WORKER_MODEL_SPECS.find((m) => m.id === defaultModel)?.label}
                </strong>
              </span>
              <button
                type="button"
                disabled={isTestingGen}
                onClick={handleTestGenerate}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                {isTestingGen ? 'Generating...' : 'Test Generate'}
              </button>
            </div>
            {testImageUrl && (
              <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-xl flex justify-center">
                <img
                  src={testImageUrl}
                  alt="Windows worker test output"
                  referrerPolicy="no-referrer"
                  className="max-h-40 rounded-lg object-contain"
                />
              </div>
            )}
          </div>
        </div>

        {/* Private LAN Firewall Instructions */}
        <div className="border border-neutral-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-neutral-900" />
            <h2 className="text-sm font-semibold text-neutral-900">
              Windows Private Network Firewall Setup
            </h2>
          </div>
          <p className="text-xs text-neutral-600 leading-relaxed">
            Keep port 8010 strictly inside your Private LAN (never enable port forwarding). Run in Administrator PowerShell on Computer B:
          </p>
          <pre className="bg-neutral-950 text-neutral-200 text-[11px] font-mono rounded-xl p-4 overflow-x-auto">
            {firewallCmd}
          </pre>
        </div>
      </div>
    </div>
  );
};
