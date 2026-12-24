import dns from 'dns/promises';
import express from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const OUTPUTS_DIR = path.resolve(DATA_DIR, 'outputs');
const DEVICES_DIR = path.resolve(DATA_DIR, 'devices');
const MAX_REMOTE_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Map<string, string>([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/avif', 'avif'],
]);

for (const dir of [DATA_DIR, OUTPUTS_DIR, path.join(DATA_DIR, 'devices'), path.join(DATA_DIR, 'artworks'), path.join(DATA_DIR, 'references')]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const VALID_SLICES = new Set(['devices', 'artworks', 'references', 'history', 'settings']);

function readSlice<T>(slice: string): T | null {
  const filePath = path.join(DATA_DIR, `${slice}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

function writeSlice(slice: string, data: unknown): void {
  const filePath = path.join(DATA_DIR, `${slice}.json`);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * Only allow HTTP(S) worker URLs pointing to localhost or private LAN ranges
 * (RFC 1918) so the proxy cannot be abused against public/cloud metadata hosts.
 */
function isAllowedWorkerUrl(rawUrl: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return parsed;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return parsed;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return parsed;
  const m172 = host.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return parsed;
  if (host.endsWith('.local')) return parsed;
  return null;
}

function isBlockedIpAddress(ip: string): boolean {
  let clean = ip.toLowerCase().trim();
  if (clean.startsWith('::ffff:')) {
    clean = clean.slice('::ffff:'.length);
  }
  const version = net.isIP(clean);
  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function validatePublicImageUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'URL gambar tidak valid.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Hanya URL http:// atau https:// yang diizinkan.' };
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    return { ok: false, error: 'Host lokal atau internal tidak diizinkan untuk unduh gambar publik.' };
  }

  if (net.isIP(hostname) !== 0) {
    if (isBlockedIpAddress(hostname)) {
      return { ok: false, error: 'Alamat IP privat/lokal tidak diizinkan.' };
    }
    return { ok: true, url: parsed };
  }

  try {
    const resolved = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!resolved.length) {
      return { ok: false, error: 'Domain gambar tidak dapat ditemukan.' };
    }
    for (const entry of resolved) {
      if (isBlockedIpAddress(entry.address)) {
        return { ok: false, error: 'Domain mengarah ke jaringan lokal/privat yang tidak diizinkan.' };
      }
    }
  } catch {
    return { ok: false, error: 'Gagal me-resolve domain URL gambar.' };
  }

  return { ok: true, url: parsed };
}

async function readStreamWithLimit(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<Buffer> {
  const reader = body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`Ukuran gambar melebihi batas maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '60mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'Garskin Studio Local Server',
      storage: DATA_DIR,
      offlineReady: true,
    });
  });

  app.get('/api/state', (_req, res) => {
    const devices = readSlice('devices');
    const artworks = readSlice('artworks');
    const references = readSlice('references');
    const history = readSlice('history');
    const settings = readSlice('settings');

    if (!devices && !artworks && !settings) {
      res.json({ initialized: false });
      return;
    }

    res.json({
      initialized: true,
      devices: devices ?? [],
      artworks: artworks ?? [],
      references: references ?? [],
      history: history ?? [],
      settings: settings ?? null,
    });
  });

  app.put('/api/:slice', (req, res) => {
    const { slice } = req.params;
    if (!VALID_SLICES.has(slice)) {
      res.status(400).json({ ok: false, error: 'Invalid storage slice.' });
      return;
    }
    try {
      writeSlice(slice, req.body);
      res.json({ ok: true, slice });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to persist local data.',
      });
    }
  });

  // Save an individual rendered image to disk under data/outputs/<brand>/<model>/
  app.post('/api/outputs/save', (req, res) => {
    const { relativePath, dataUrl } = req.body ?? {};
    if (typeof relativePath !== 'string' || typeof dataUrl !== 'string') {
      res.status(400).json({ ok: false, error: 'relativePath and dataUrl are required.' });
      return;
    }
    const trimmedPath = relativePath.trim();
    if (
      !trimmedPath ||
      path.isAbsolute(trimmedPath) ||
      trimmedPath.includes('..') ||
      trimmedPath.includes('\\') ||
      trimmedPath.includes('\0')
    ) {
      res.status(400).json({ ok: false, error: 'Invalid output path.' });
      return;
    }
    const ext = path.extname(trimmedPath).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      res.status(400).json({ ok: false, error: 'Only PNG, JPG, JPEG, and WebP output files are allowed.' });
      return;
    }
    const normalized = path.normalize(trimmedPath);
    const targetPath = path.resolve(OUTPUTS_DIR, normalized);
    if (!targetPath.startsWith(OUTPUTS_DIR + path.sep)) {
      res.status(400).json({ ok: false, error: 'Invalid output path.' });
      return;
    }
    const headerMatch = dataUrl.match(/^data:(image\/(png|jpeg|jpg|webp));base64,/i);
    if (!headerMatch) {
      res.status(400).json({ ok: false, error: 'Invalid image data URL.' });
      return;
    }
    const b64 = dataUrl.slice(headerMatch[0].length);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, Buffer.from(b64, 'base64'));
    res.json({ ok: true, path: normalized });
  });

  // Fetch a remote public smartphone rear image URL via HTTP/HTTPS (avoids browser CORS issues)
  app.post('/api/devices/fetch-image', async (req, res) => {
    const rawUrl = String(req.body?.imageUrl ?? '').trim();
    const suggestedName = String(req.body?.suggestedName ?? 'device_ref').trim();
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ ok: false, error: 'URL gambar wajib diisi (maks 2048 karakter).' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      let currentUrl = rawUrl;
      let response: Response | null = null;

      for (let hop = 0; hop < 4; hop++) {
        const check = await validatePublicImageUrl(currentUrl);
        if (!check.ok) {
          res.status(400).json({ ok: false, error: check.error });
          return;
        }

        const resp = await fetch(check.url.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif;q=0.9,*/*;q=0.1',
            'User-Agent': 'GarskinStudioLocalFetcher/1.0',
          },
        });

        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          if (!location) {
            res.status(502).json({ ok: false, error: 'Redirect gambar tidak memiliki tujuan.' });
            return;
          }
          currentUrl = new URL(location, check.url).toString();
          continue;
        }

        response = resp;
        break;
      }

      if (!response) {
        res.status(502).json({ ok: false, error: 'Terlalu banyak redirect pada URL gambar.' });
        return;
      }

      if (!response.ok) {
        res.status(502).json({ ok: false, error: `Server gambar merespons HTTP ${response.status}.` });
        return;
      }

      const rawContentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const ext = ALLOWED_IMAGE_MIME_TYPES.get(rawContentType);
      if (!ext) {
        res.status(415).json({
          ok: false,
          error: `Format tidak didukung (${rawContentType || 'unknown'}). Gunakan link langsung PNG, JPG, WebP, GIF, atau AVIF.`,
        });
        return;
      }

      const contentLength = Number(response.headers.get('content-length') || '0');
      if (contentLength > MAX_REMOTE_IMAGE_BYTES) {
        res.status(413).json({
          ok: false,
          error: 'Ukuran gambar melebihi batas maksimal 10 MB.',
        });
        return;
      }

      if (!response.body) {
        res.status(502).json({ ok: false, error: 'Respons gambar kosong.' });
        return;
      }

      const buffer = await readStreamWithLimit(response.body, MAX_REMOTE_IMAGE_BYTES);
      const mime = rawContentType === 'image/jpg' ? 'image/jpeg' : rawContentType;
      const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;

      const safeBase = suggestedName
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60) || 'device_ref';
      const filename = `${safeBase}_${Date.now().toString(36)}.${ext}`;
      const targetPath = path.resolve(DEVICES_DIR, filename);
      if (targetPath.startsWith(DEVICES_DIR + path.sep)) {
        fs.mkdirSync(DEVICES_DIR, { recursive: true });
        fs.writeFileSync(targetPath, buffer);
      }

      res.json({
        ok: true,
        dataUrl,
        contentType: mime,
        sizeBytes: buffer.byteLength,
        savedPath: `data/devices/${filename}`,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Waktu unduh gambar habis (timeout 12 detik).'
          : err instanceof Error
            ? err.message
            : 'Gagal mengunduh gambar dari URL.';
      res.status(502).json({ ok: false, error: message });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Proxy health & device info from Windows AI Worker on Private LAN (default port 8010)
  app.post('/api/worker/health', async (req, res) => {
    const rawUrl = String(req.body?.workerUrl ?? '').trim();
    const checkedAt = new Date().toISOString();
    const parsed = isAllowedWorkerUrl(rawUrl);
    if (!parsed) {
      res.json({
        online: false,
        url: rawUrl,
        checkedAt,
        error: 'Worker URL must use a Private LAN IP (192.168.x.x, 10.x.x.x, 172.16–31.x.x), localhost, or .local hostname.',
      });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const base = parsed.origin;
      const [healthResp, deviceResp] = await Promise.all([
        fetch(`${base}/health`, { signal: controller.signal }),
        fetch(`${base}/device`, { signal: controller.signal }).catch(() => null),
      ]);
      clearTimeout(timeout);

      if (!healthResp.ok) {
        res.json({
          online: false,
          url: base,
          checkedAt,
          error: `Worker responded with HTTP ${healthResp.status}`,
        });
        return;
      }

      const health = (await healthResp.json().catch(() => ({}))) as Record<string, unknown>;
      const device = deviceResp && deviceResp.ok
        ? ((await deviceResp.json().catch(() => ({}))) as Record<string, unknown>)
        : {};

      res.json({
        online: true,
        url: base,
        checkedAt,
        deviceName: String(device.device_name ?? health.hostname ?? 'Windows AI Worker'),
        runtime: String(device.runtime ?? health.runtime ?? 'OpenVINO'),
        gpuAvailable: Boolean(device.gpu_available ?? false),
        accelerator: String(device.active_device ?? 'CPU'),
        availableDevices: Array.isArray(device.available_devices) ? device.available_devices : ['CPU'],
        ramGb: typeof device.ram_gb === 'number' ? device.ram_gb : undefined,
        modelsLoaded: Array.isArray(device.models_loaded) ? device.models_loaded : [],
        diffusionBackends: Array.isArray(device.diffusion_backends) ? device.diffusion_backends : [],
        modelStatuses: Array.isArray(device.model_statuses) ? device.model_statuses : [],
      });
    } catch (err) {
      const msg = err instanceof Error && err.name === 'AbortError'
        ? 'Connection timed out (3s). Verify Windows worker is running on port 8010 and Private LAN firewall allows inbound TCP 8010.'
        : 'Worker unreachable on local network. You can continue using the local browser editor and OpenCV fallback.';
      res.json({
        online: false,
        url: parsed.origin,
        checkedAt,
        error: msg,
      });
    }
  });

  app.post('/api/worker/generate-image', async (req, res) => {
    const rawUrl = String(req.body?.workerUrl ?? '').trim();
    const parsed = isAllowedWorkerUrl(rawUrl);
    if (!parsed) {
      res.status(400).json({ ok: false, error: 'Invalid LAN worker URL.' });
      return;
    }

    const modelId = String(req.body?.modelId ?? 'flux1_schnell');
    if (!['sd35_medium', 'flux1_schnell', 'flux1_dev'].includes(modelId)) {
      res.status(400).json({ ok: false, error: 'Unsupported worker model ID.' });
      return;
    }

    const prompt = String(req.body?.prompt ?? '').trim();
    if (!prompt) {
      res.status(400).json({ ok: false, error: 'Prompt is required.' });
      return;
    }

    try {
      const controller = new AbortController();
      // Diffusion on Intel Arc A350M (4 GB VRAM) + CPU offload can take up to 3 minutes
      const timeout = setTimeout(() => controller.abort(), 180000);
      const workerResp = await fetch(`${parsed.origin}/generate-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model_id: modelId,
          prompt,
          width: Number(req.body?.width ?? 768),
          height: Number(req.body?.height ?? 1344),
          steps: Number(req.body?.steps ?? (modelId === 'flux1_schnell' ? 4 : 20)),
          guidance_scale: Number(req.body?.guidanceScale ?? (modelId === 'flux1_schnell' ? 0 : 4.0)),
          quantization: String(req.body?.quantization ?? 'gguf_q4'),
          seed: req.body?.seed ?? null,
          image_data_url: req.body?.imageDataUrl ?? null,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const data = (await workerResp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!workerResp.ok) {
        res.status(workerResp.status === 404 ? 404 : 502).json({
          ok: false,
          error: String(data.detail ?? data.error ?? `Worker returned HTTP ${workerResp.status}`),
        });
        return;
      }
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'Generation timed out after 180s on Windows AI Worker.'
            : 'Windows AI Worker is offline. Start worker/main.py on port 8010 with SD 3.5 Medium or FLUX.1 weights installed, or switch engine to Flat 2D Local.',
      });
    }
  });

  app.post('/api/worker/detect-cutouts', async (req, res) => {
    const rawUrl = String(req.body?.workerUrl ?? '').trim();
    const parsed = isAllowedWorkerUrl(rawUrl);
    if (!parsed) {
      res.status(400).json({ ok: false, error: 'Invalid LAN worker URL.' });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const workerResp = await fetch(`${parsed.origin}/detect-cutouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_data_url: req.body?.imageDataUrl,
          filename: req.body?.filename ?? 'reference.png',
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!workerResp.ok) {
        res.status(502).json({ ok: false, error: `Worker returned HTTP ${workerResp.status}` });
        return;
      }
      const data = await workerResp.json();
      res.json({ ok: true, ...data });
    } catch {
      res.status(503).json({
        ok: false,
        error: 'Windows AI Worker is offline. Start worker/main.py on port 8010 or use local browser candidate detection.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Garskin Studio running locally on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
