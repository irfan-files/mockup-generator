# Garskin Studio — Garskin Local AI Mockup Generator

Aplikasi web lokal (offline-first) beserta stack pendamping Python untuk membuat **mockup Garskin / skin vinyl smartphone** secara otomatis dan massal. Dirancang untuk menghasilkan katalog produk **Straight Rear View — Flat 2D** yang bersih, konsisten, dan siap pakai untuk Shopee, TikTok Shop, Lazada, serta toko online lainnya — **tanpa API AI berbayar, tanpa Gemini/OpenAI saat runtime, dan tanpa unggah gambar ke cloud**.

---

## Fitur Utama

1. **Mockup Generator (Multi-Input `@Image`)**
   - Mendukung beberapa input referensi sekaligus (`@Image 1` sebagai perangkat, `@Image 2` sebagai artwork, serta referensi tambahan gaya/latar) seperti alur edit modern.
   - **Per-Lens Wrap (Default)**: Artwork menutup seluruh bodi belakang hingga area kaca modul kamera dengan garis bezel tipis transparan, sementara **hanya lensa kamera, flash, dan sensor** yang terbuka agar tampak menyatu dan realistis.
   - **Full Island**: Opsi potongan klasik yang membiarkan seluruh modul kamera terbuka.
   - **Vinyl Finish**: Pilihan tampilan permukaan `Matte`, `Satin`, atau `Glossy` lengkap dengan shading tepi rangka.
   - Mode **Single**, **Multi-Device**, dan **Matrix**, serta slider perbandingan **Ref / Mockup** dan overlay mask kalibrasi.

2. **Device Profile Manager**
   - Database profil smartphone dengan koordinat ternormalisasi (`0–1`) agar bebas resolusi (Apple iPhone, Samsung Galaxy, Xiaomi, Redmi, POCO, OPPO, Vivo, Realme, Google Pixel, OnePlus, dan merek lain).
   - **Import Excel / HTTP Link Gambar**: Impor daftar tipe HP & link gambar belakang (`http://` / `https://`) langsung dari file `.xlsx`, `.xls`, `.csv`, atau copy-paste teks, lengkap dengan **Download Template `.xlsx`**, auto-deteksi merek, preview tabel, dan pengunduhan gambar otomatis lewat server lokal (aman dari CORS, mendukung PNG/JPG/WebP/GIF/AVIF maks 10 MB).
   - Profil bawaan diberi label **`DEMO · Unvalidated`** sampai diverifikasi terhadap foto referensi asli.

3. **Calibration Editor**
   - Sesuaikan posisi bodi, radius sudut, lubang kamera lingkaran, modul persegi membulat, flash, sensor, atau poligon secara visual langsung di atas foto referensi.
   - Mendukung deteksi kandidat kamera otomatis via AI Worker Windows (OpenCV / OpenVINO) maupun kalibrasi manual.

4. **Artwork Manager**
   - Unggah banyak desain Garskin sekaligus (100+ gambar) lengkap dengan pencarian, filter kategori, dan tag untuk kebutuhan produksi massal.

5. **Batch Generator**
   - 5 mode kombinasi: **Single**, **1 Artwork × Many Devices**, **Many Artworks × 1 Device**, **Full Matrix**, dan **Custom Mapping**.
   - Pengaturan terpadu: `Cutout` (`Per-Lens Wrap` / `Full Island`), `Finish`, `Fit`, `Resolution`, `Background`, dan `Format` (`PNG` / `JPG`).
   - Ekspor hasil sekaligus ke **ZIP + Excel (`mapping.xlsx`)**.

6. **Export Excel (`.xlsx`) Mapping Otomatis**
   - Menghasilkan file `.xlsx` asli dengan **3 sheet** siap kelola katalog:
     - `Mockup Mapping` — SKU otomatis, Brand, Series, Model, Variant, nama & file artwork, kategori, gaya cutout, finish vinyl, path output, resolusi, format, fit mode, engine, status profil, referensi `@Image`, instruksi, dan waktu render.
     - `Summary by Device` — Rekap jumlah mockup, tervalidasi, dan preview per tipe HP.
     - `Summary by Artwork` — Rekap cakupan setiap desain ke daftar perangkat.
   - Tombol **Export Excel (.xlsx)** dan **ZIP + Excel** tersedia di halaman **Batch Generator** dan **Render History**.

7. **AI Worker (LAN Dua Komputer)**
   - Memantau status worker Windows, perangkat akselerasi (Intel Arc / CPU fallback), dan kompatibilitas model **Stable Diffusion 3.5 Medium**, **FLUX.1 [schnell]**, serta **FLUX.1 [dev]**.
   - Proxy LAN lokal dilengkapi perlindungan SSRF (hanya mengizinkan alamat jaringan privat LAN/localhost).

8. **Render History & Settings**
   - Riwayat seluruh hasil render yang tersimpan lokal di folder `./data/`, lengkap dengan filter, unduh satuan, ekspor Excel/ZIP, dan tombol **Reset Demo Data**.

---

## Arsitektur Dua Komputer (LAN / Wi-Fi)

| Peran | Perangkat | Port | Fungsi Utama |
| --- | --- | --- | --- |
| **Web Studio & Server Lokal** | MacBook Pro M1 Pro (16 GB RAM) | `3000` | Dashboard React, server Express, penyimpanan lokal `./data/`, rendering Flat 2D & ekspor ZIP/Excel |
| **Python Server (Opsional)** | MacBook Pro M1 Pro (16 GB RAM) | `8000` | Backend FastAPI (`server/main.py`), database SQLite, renderer Python Pillow (`mockup_engine.py`) |
| **AI Worker (Opsional)** | Windows Laptop (Intel Arc A350M 4 GB VRAM, 32 GB RAM) | `8010` | FastAPI worker (`worker/main.py`), deteksi kamera OpenCV, akselerasi OpenVINO (fallback CPU), dan difusi lokal |

> **Catatan:** Aplikasi web di port `3000` sudah bisa langsung digunakan secara penuh untuk kalibrasi, rendering **Flat 2D Local**, batch generation, dan ekspor **Excel (`.xlsx`) / ZIP** meskipun AI Worker Windows sedang offline.

---

## Prasyarat

- **Node.js** `20+` dan **npm** (untuk menjalankan aplikasi web Garskin Studio)
- **Python** `3.10+` (opsional, untuk stack pendamping MacBook & AI Worker Windows)
- **Git** (opsional)

---

## Instalasi One-Click (Tinggal Klik — Direkomendasikan)

Tersedia script otomatis yang langsung memeriksa/menginstal dependensi, library Node.js, environment Python, dan build produksi lokal:

### macOS (Komputer A — MacBook Pro)
1. **Instalasi penuh**: Double-click `install_mac_oneclick.command` (atau di Terminal: `chmod +x install_mac_oneclick.command start_mac.command && ./install_mac_oneclick.command`).
   - Mengecek/memasang Homebrew, Node.js, dan Python 3.
   - Menjalankan `npm install`, `npm run build`, serta membuat virtualenv `garskin-local-ai/.venv` dan memasang seluruh library Python (`FastAPI`, `Uvicorn`, `OpenCV`, `Pillow`, `NumPy`, `HTTPX`, `Pydantic`).
2. **Menjalankan kapan saja**: Double-click `start_mac.command` — otomatis menjalankan Web Studio (`http://localhost:3000`), server Python opsional (`http://localhost:8000`), dan membuka browser.

### Windows (Komputer B — Laptop Intel Arc A350M / 32 GB RAM)
1. **Instalasi penuh**: Double-click `install_windows_oneclick.bat`.
   - Mengecek/memasang Python 3.11 & Node.js LTS via `winget`.
   - Menjalankan `npm install` + `npm run build`, membuat `garskin-local-ai\.venv`, memasang seluruh library AI Worker + Intel OpenVINO (otomatis fallback CPU), opsi instal library difusi lokal (SD 3.5 Medium & FLUX.1), aturan firewall Private LAN port `8010`, dan menampilkan IP LAN (`http://<IP>:8010`) untuk ditempel ke menu **AI Worker**.
2. **Menjalankan kapan saja**:
   - Double-click `start_windows_worker.bat` untuk menjalankan AI Worker (`port 8010`).
   - Double-click `start_windows_studio.bat` jika ingin menjalankan Web Studio penuh (`port 3000`) langsung di Windows.

---

## 1. Instalasi Manual Aplikasi Web (Port 3000)

Cocok dijalankan di **MacBook Pro (Komputer A)** atau komputer utama Anda.

```bash
# 1. Masuk ke folder proyek
cd <folder-proyek>

# 2. Instal dependensi
npm install

# 3. Jalankan mode pengembangan (Express + Vite di http://localhost:3000)
npm run dev
```

Untuk build dan menjalankan mode produksi lokal:

```bash
npm run build
npm start
```

Buka browser ke **`http://localhost:3000`**. Seluruh data perangkat, artwork, referensi, riwayat, dan file output disimpan secara lokal di dalam folder `./data/`:

- `data/devices.json` & `data/devices/`
- `data/artworks.json` & `data/artworks/`
- `data/references.json` & `data/references/`
- `data/history.json` & `data/outputs/`
- `data/settings.json`

### Konfigurasi Environment (`.env`)

Salin `.env.example` jika diperlukan. Tidak ada API key eksternal yang dibutuhkan saat aplikasi berjalan secara lokal — seluruh pemrosesan gambar dan ekspor berjalan offline.

---

## 2. Instalasi Python Server Pendamping di MacBook (Opsional, Port 8000)

```bash
cd garskin-local-ai
chmod +x scripts/install_mac.sh
./scripts/install_mac.sh
source .venv/bin/activate
uvicorn server.main:app --host 0.0.0.0 --port 8000
```

Cek status server:

```bash
curl http://localhost:8000/health
```

---

## 3. Instalasi AI Worker di Laptop Windows (Opsional, Port 8010)

Jalankan perintah berikut di **Komputer B (Windows)**:

```powershell
cd garskin-local-ai
powershell -ExecutionPolicy Bypass -File .\scripts\install_windows.ps1
```

Izinkan port `8010` **khusus jaringan Private LAN** (buka PowerShell sebagai Administrator — jangan membuka ke internet publik):

```powershell
New-NetFirewallRule -DisplayName "Garskin AI Worker LAN" -Direction Inbound -Protocol TCP -LocalPort 8010 -Profile Private -Action Allow
```

Jalankan AI Worker:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn worker.main:app --host 0.0.0.0 --port 8010
```

Uji dari MacBook atau browser:

- `http://<IP-LAN-WINDOWS>:8010/health`
- `http://<IP-LAN-WINDOWS>:8010/device`
- `http://<IP-LAN-WINDOWS>:8010/models`

Lalu masukkan URL `http://<IP-LAN-WINDOWS>:8010` di menu **AI Worker** atau **Settings** pada Garskin Studio.

### Model Difusi Lokal (SD 3.5 Medium & FLUX.1)

Untuk mengaktifkan endpoint `POST /generate-image` pada worker Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install_windows_diffusion.ps1
```

**Catatan penting untuk Intel Arc A350M (4 GB VRAM) + 32 GB RAM:**

- Bobot penuh FP16/BF16 untuk **SD 3.5 Medium** (~10+ GB) dan **FLUX.1** (~24 GB) **tidak muat** hanya di VRAM 4 GB.
- Gunakan salah satu backend hemat memori berikut:
  1. **GGUF `Q4_K_S` / `Q4_0`** melalui `stable-diffusion.cpp` (`sd-cli` di `PATH` atau set variabel lingkungan `SD_CPP_BIN`).
  2. **OpenVINO GenAI `INT4`** yang ditempatkan di:
     - `worker/models/sd35-medium-ov-int4`
     - `worker/models/flux1-schnell-ov-int4`
     - `worker/models/flux1-dev-ov-int4`
  3. **Diffusers** dengan `enable_sequential_cpu_offload()` dan tiled VAE memanfaatkan RAM 32 GB.
- Hasil generasi gambar dari worker tetap **dimasking secara deterministik** menggunakan Device Profile terkalibrasi di Garskin Studio sehingga posisi lensa kamera, flash, dan sensor tidak pernah tertutup.

---

## Ringkasan Endpoint Lokal

### Express Local Server (`server.ts`, port `3000`)

| Method | Endpoint | Fungsi |
| --- | --- | --- |
| `GET` | `/api/health` | Status server lokal |
| `GET` | `/api/state` | Muat state lokal dari `./data/` |
| `PUT` | `/api/:slice` | Simpan perubahan state (`devices`, `artworks`, `references`, `history`, `settings`) |
| `POST` | `/api/outputs/save` | Simpan gambar hasil render ke `./data/outputs/` |
| `POST` | `/api/devices/fetch-image` | Unduh gambar belakang HP dari link publik HTTP/HTTPS ke `./data/devices/` (validasi URL, MIME gambar raster, batas 10 MB) |
| `POST` | `/api/worker/health` | Proxy cek status AI Worker (Private LAN only) |
| `POST` | `/api/worker/detect-cutouts` | Proxy deteksi kandidat kamera via AI Worker |
| `POST` | `/api/worker/generate-image` | Proxy pembuatan gambar lokal via AI Worker |

### Python Server (`garskin-local-ai/server/main.py`, port `8000`)

- `GET /health`, `GET /devices`, `POST /devices`, `POST /render`, `GET /worker/health`

### Python AI Worker (`garskin-local-ai/worker/main.py`, port `8010`)

- `GET /health`, `GET /device`, `GET /models`, `POST /analyze-reference`, `POST /detect-cutouts`, `POST /generate-image`

---

## Pengujian & Pemeriksaan Kode

```bash
# Cek tipe TypeScript
npm run lint

# Jalankan unit test geometri & ekspor Excel
npx --yes tsx --test src/utils/geometry.test.ts src/utils/excelExport.test.ts

# Build produksi
npm run build
```

Untuk pengujian renderer Python (di dalam virtualenv `garskin-local-ai`):

```bash
pytest tests/test_renderer.py
```

---

## Struktur Folder

```text
.
├── server.ts                         # Server Express lokal + proxy LAN AI Worker
├── src/
│   ├── App.tsx                       # Shell aplikasi & navigasi 9 modul
│   ├── components/                   # UI Studio, Composer, Calibration, Batch, History, Worker, Settings
│   ├── data/demoAssets.ts            # Template perangkat & artwork vektor DEMO
│   ├── types/studio.ts               # Tipe TypeScript utama
│   └── utils/
│       ├── geometry.ts               # Perhitungan koordinat 0–1, batch pairs, validasi & model fit
│       ├── renderer.ts               # Renderer Flat 2D (Per-Lens Wrap, Full Island, Vinyl Finish)
│       ├── excelExport.ts            # Generator workbook Excel (.xlsx) 3 sheet + SKU otomatis
│       └── storage.ts                # Persistensi lokal Express API + fallback localStorage
├── garskin-local-ai/
│   ├── server/                       # FastAPI server, SQLite & Pillow renderer (mockup_engine.py)
│   ├── worker/                       # FastAPI AI Worker, OpenCV, OpenVINO & diffusion engine
│   ├── scripts/                      # Skrip instalasi MacBook & Windows PowerShell
│   └── tests/                        # Pengujian renderer Python
└── data/                             # Penyimpanan lokal otomatis (perangkat, artwork, output)
```

---

## Troubleshooting

- **GPU Intel Arc tidak terdeteksi oleh OpenVINO**: Perbarui driver Intel Graphics untuk Arc A350M lalu jalankan `python -c "import openvino as ov; print(ov.Core().available_devices)"`. Jika GPU belum tersedia, worker otomatis memakai fallback `CPU`.
- **MacBook tidak dapat terhubung ke AI Worker Windows**: Pastikan kedua laptop berada di jaringan Wi-Fi/LAN privat yang sama, port `8010` diizinkan pada profil `Private`, dan gunakan IP yang ditampilkan perintah `ipconfig` di Windows.
- **Ekspor final diblokir karena profil belum tervalidasi**: Buka **Calibration Editor**, sejajarkan area bodi dan potongan kamera dengan foto referensi asli, lalu klik **Mark Validated** (atau aktifkan opsi **Allow unvalidated preview** untuk pratinjau cepat).
- **Ingin mengembalikan data demo awal**: Buka menu **Settings** lalu klik **Reset Demo Data**.

---

## Catatan Penting

- Semua pemrosesan berjalan **100% lokal di perangkat Anda** tanpa biaya per gambar dan tanpa ketergantungan koneksi internet setelah instalasi selesai.
- Pastikan Anda menggunakan foto referensi dan desain artwork yang Anda miliki hak penggunaannya.
