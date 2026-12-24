import type {
  AppSettings,
  ArtworkItem,
  DeviceProfile,
  ImageReferenceItem,
  RenderResult,
  WorkerStatus,
} from '../types/studio';

export interface StudioDatabasePayload {
  devices: DeviceProfile[];
  artworks: ArtworkItem[];
  references: ImageReferenceItem[];
  history: RenderResult[];
  settings: AppSettings;
}

const LOCAL_STORAGE_KEY = 'garskin_studio_local_v1';

export async function loadStudioState(): Promise<StudioDatabasePayload | null> {
  try {
    const res = await fetch('/api/state', { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const json = (await res.json()) as StudioDatabasePayload & { initialized?: boolean };
      if (json.initialized === false) {
        return null;
      }
      return json;
    }
  } catch {
    // Fall back to localStorage when backend is unavailable
  }

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StudioDatabasePayload;
  } catch {
    return null;
  }
}

export async function saveStudioSlice<K extends keyof StudioDatabasePayload>(
  slice: K,
  value: StudioDatabasePayload[K]
): Promise<void> {
  try {
    const existingRaw = localStorage.getItem(LOCAL_STORAGE_KEY);
    const existing = existingRaw ? (JSON.parse(existingRaw) as Partial<StudioDatabasePayload>) : {};
    existing[slice] = value;
    // History images can be large; store lightweight cap in localStorage as safety net
    if (slice === 'history' && Array.isArray(value)) {
      existing[slice] = value.slice(0, 12) as StudioDatabasePayload[K];
    }
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore localStorage quota errors; Express disk storage handles full persistence
  }

  try {
    await fetch(`/api/${slice}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
  } catch {
    // Offline fallback already saved above
  }
}

export async function checkWorkerHealth(workerUrl: string): Promise<WorkerStatus> {
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch('/api/worker/health', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workerUrl }),
    });
    const data = (await res.json()) as WorkerStatus;
    return data;
  } catch (err) {
    return {
      online: false,
      url: workerUrl,
      checkedAt,
      error: err instanceof Error ? err.message : 'Unable to reach local server proxy.',
    };
  }
}

export async function requestWorkerCutoutDetection(
  workerUrl: string,
  imageDataUrl: string,
  filename: string
): Promise<{ ok: boolean; body?: DeviceProfile['body']; cutouts?: DeviceProfile['cutouts']; engine?: string; error?: string }> {
  try {
    const res = await fetch('/api/worker/detect-cutouts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workerUrl, imageDataUrl, filename }),
    });
    return await res.json();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Worker request failed.',
    };
  }
}

export async function requestWorkerGenerateImage(params: {
  workerUrl: string;
  modelId: 'sd35_medium' | 'flux1_schnell' | 'flux1_dev';
  prompt: string;
  width?: number;
  height?: number;
  steps?: number;
  guidanceScale?: number;
  quantization?: 'int4_ov' | 'gguf_q4' | 'fp16_cpu_offload';
  imageDataUrl?: string;
}): Promise<{
  ok: boolean;
  image_data_url?: string;
  backend?: string;
  device_used?: string;
  elapsed_sec?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/worker/generate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Worker generation request failed.',
    };
  }
}

export async function fetchRemoteDeviceImage(
  imageUrl: string,
  suggestedName?: string
): Promise<{
  ok: boolean;
  dataUrl?: string;
  contentType?: string;
  sizeBytes?: number;
  savedPath?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/devices/fetch-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl, suggestedName }),
    });
    return (await res.json()) as {
      ok: boolean;
      dataUrl?: string;
      contentType?: string;
      sizeBytes?: number;
      savedPath?: string;
      error?: string;
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server lokal.',
    };
  }
}

export function triggerFileDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function triggerJsonDownload(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  triggerFileDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
