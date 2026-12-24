export type NavSection =
  | 'dashboard'
  | 'devices'
  | 'calibration'
  | 'artworks'
  | 'studio'
  | 'batch'
  | 'worker'
  | 'history'
  | 'settings';

export type DeviceBrand =
  | 'Apple'
  | 'Samsung'
  | 'Xiaomi'
  | 'Redmi'
  | 'POCO'
  | 'OPPO'
  | 'Vivo'
  | 'Realme'
  | 'Google Pixel'
  | 'OnePlus'
  | 'Other';

export type CutoutType = 'circle' | 'rounded_rect' | 'polygon';

export type CutoutPurpose = 'camera' | 'camera_module' | 'flash' | 'sensor' | 'lidar' | 'other';

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface DeviceCutout {
  id: string;
  name: string;
  type: CutoutType;
  purpose: CutoutPurpose;
  /** Normalized 0..1 center X for circle; left X for rounded_rect */
  x: number;
  /** Normalized 0..1 center Y for circle; top Y for rounded_rect */
  y: number;
  /** Normalized 0..1 radius relative to canvas width (for circle) */
  radius?: number;
  /** Normalized 0..1 width/height (for rounded_rect) */
  width?: number;
  height?: number;
  /** Normalized 0..1 corner radius relative to canvas width (for rounded_rect) */
  cornerRadius?: number;
  /** Normalized 0..1 vertices (for polygon) */
  points?: NormalizedPoint[];
  /** Optional inner lens rendering hint in demo templates */
  preserveReference?: boolean;
}

export interface DeviceBodyRect {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Normalized 0..1 corner radius relative to canvas width */
  cornerRadius: number;
}

export interface DeviceSafeArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CalibrationHistoryEntry {
  version: number;
  timestamp: string;
  note: string;
  validated: boolean;
}

export interface DeviceProfile {
  id: string;
  brand: DeviceBrand;
  series: string;
  model: string;
  variant: string;
  canvas: {
    width: number;
    height: number;
  };
  body: DeviceBodyRect;
  safeArea?: DeviceSafeArea;
  cutouts: DeviceCutout[];
  referenceImageUrl: string;
  referenceImageName?: string;
  /** Explicitly false until verified by user in Visual Calibration Editor */
  validated: boolean;
  /** Clearly marks sample demo templates so they are never mistaken for factory specs */
  isDemo: boolean;
  version: number;
  notes?: string;
  bodyColorHex?: string;
  updatedAt: string;
  calibrationHistory: CalibrationHistoryEntry[];
}

export type ImageReferenceRole =
  | 'device_ref'
  | 'artwork'
  | 'style_ref'
  | 'background_ref'
  | 'additional_ref';

export interface ImageReferenceItem {
  id: string;
  label: string;
  name: string;
  role: ImageReferenceRole;
  dataUrl: string;
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
  validationNote: string;
  addedAt: string;
  linkedDeviceId?: string;
  linkedArtworkId?: string;
}

export type FitMode = 'fill' | 'fit' | 'crop' | 'stretch';

export type CutoutMode = 'per_lens' | 'full_island';

export type VinylFinish = 'matte' | 'satin' | 'glossy';

export type BackgroundPreset = 'white' | 'light_gray' | 'custom' | 'image';

export type ExportFormat = 'png' | 'jpg';

export type ResolutionPreset = '1K' | '2K' | '4K';

export type CombinationMode =
  | 'single'
  | 'one_to_many'
  | 'many_to_one'
  | 'full_matrix'
  | 'custom';

export interface ArtworkItem {
  id: string;
  name: string;
  filename: string;
  category: string;
  tags: string[];
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface PromptPreset {
  id: string;
  name: string;
  instruction: string;
}

export interface CustomMappingPair {
  id: string;
  artworkId: string;
  deviceId: string;
}

export interface RenderOptions {
  fitMode: FitMode;
  backgroundPreset: BackgroundPreset;
  backgroundColor: string;
  backgroundImageUrl?: string;
  resolution: ResolutionPreset;
  format: ExportFormat;
  jpgQuality: number;
  allowUnvalidatedPreview: boolean;
  showMaskOverlay: boolean;
  preserveRefInCutouts: boolean;
  /** Subtle flat 2D rim outline so white skins stand out on white studio backgrounds */
  showBodyOutline: boolean;
  /** 'per_lens' wraps artwork through the camera island keeping lenses/flash open (Seedream-style); 'full_island' exposes full module */
  cutoutMode?: CutoutMode;
  /** Vinyl surface lighting simulation */
  vinylFinish?: VinylFinish;
  artworkOpacity: number;
  artworkScale: number;
  artworkOffsetX: number;
  artworkOffsetY: number;
}

export interface RenderResult {
  id: string;
  batchId?: string;
  skuCode?: string;
  deviceId: string;
  deviceLabel: string;
  brand: string;
  series?: string;
  model: string;
  variant?: string;
  artworkId?: string;
  artworkName: string;
  artworkFilename?: string;
  category?: string;
  outputUrl: string;
  outputFilename: string;
  format: ExportFormat;
  width: number;
  height: number;
  fitMode: FitMode;
  cutoutMode?: CutoutMode;
  vinylFinish?: VinylFinish;
  engineLabel?: string;
  backgroundPreset: BackgroundPreset;
  promptInstruction: string;
  referenceSummary: string[];
  validatedProfile: boolean;
  isDemoProfile: boolean;
  isPreviewOnly: boolean;
  createdAt: string;
}

export type BatchJobStatus = 'idle' | 'running' | 'paused' | 'completed' | 'cancelled' | 'error';

export type BatchItemStatus = 'queued' | 'rendering' | 'done' | 'failed' | 'skipped';

export interface BatchQueueItem {
  id: string;
  deviceId: string;
  deviceLabel: string;
  artworkId: string;
  artworkName: string;
  status: BatchItemStatus;
  error?: string;
  outputId?: string;
  outputFilename?: string;
}

export interface BatchJob {
  id: string;
  name: string;
  mode: CombinationMode;
  status: BatchJobStatus;
  total: number;
  completed: number;
  failed: number;
  items: BatchQueueItem[];
  logs: string[];
  startedAt: string;
  finishedAt?: string;
}

export type RenderEngineId = 'flat_2d' | 'sd35_medium' | 'flux1_schnell' | 'flux1_dev';

export type WorkerModelId = 'sd35_medium' | 'flux1_schnell' | 'flux1_dev';

export type QuantizationMode = 'int4_ov' | 'gguf_q4' | 'fp16_cpu_offload';

export interface WorkerModelSpec {
  id: WorkerModelId;
  label: string;
  repoId: string;
  license: string;
  defaultSteps: number;
  defaultGuidance: number;
  minVramGb: number;
  recommendedRamGb: number;
  recommendedStrategy: QuantizationMode;
  arcNote: string;
}

export interface WorkerModelStatus {
  id: WorkerModelId;
  installed: boolean;
  path?: string;
  backend?: string;
  format?: string;
}

export interface WorkerStatus {
  online: boolean;
  url: string;
  checkedAt: string;
  deviceName?: string;
  runtime?: string;
  gpuAvailable?: boolean;
  accelerator?: string;
  availableDevices?: string[];
  ramGb?: number;
  modelsLoaded?: string[];
  diffusionBackends?: string[];
  modelStatuses?: WorkerModelStatus[];
  error?: string;
}

export interface AppSettings {
  serverUrl: string;
  workerUrl: string;
  defaultEngine: RenderEngineId;
  defaultWorkerModel: WorkerModelId;
  defaultQuantization: QuantizationMode;
  defaultBackground: BackgroundPreset;
  defaultBackgroundColor: string;
  defaultFormat: ExportFormat;
  defaultResolution: ResolutionPreset;
  defaultFitMode: FitMode;
  maxReferenceImages: number;
  confirmOverwrite: boolean;
  outputPattern: string;
  promptPresets: PromptPreset[];
}
