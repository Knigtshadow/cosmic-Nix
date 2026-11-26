// Global type declarations for the Cosmic Nix frontend
declare const lucide: {
  createIcons: () => void;
  icons: Record<string, unknown>;
};

declare const gsap: {
  to: (target: unknown, vars: Record<string, unknown>) => unknown;
  from: (target: unknown, vars: Record<string, unknown>) => unknown;
  fromTo: (
    target: unknown,
    fromVars: Record<string, unknown>,
    toVars: Record<string, unknown>
  ) => unknown;
  set: (target: unknown, vars: Record<string, unknown>) => unknown;
  timeline: (vars?: Record<string, unknown>) => unknown;
  context: (func: () => void, scope?: unknown) => { revert: () => void };
};

// Extend EventTarget to include common DOM properties
interface EventTarget {
  closest(selector: string): HTMLElement | null;
  tagName?: string;
  isContentEditable?: boolean;
}

// Extend Element to include dataset
interface Element {
  dataset: DOMStringMap;
  click(): void;
  style: CSSStyleDeclaration;
  pointerId?: number;
  pointerType?: string;
  clientX?: number;
  clientY?: number;
}

interface HTMLElementEventMap {
  pointerdown: PointerEvent;
  pointermove: PointerEvent;
  pointerup: PointerEvent;
  pointercancel: PointerEvent;
  wheel: WheelEvent;
  click: MouseEvent;
  keydown: KeyboardEvent;
  contextmenu: MouseEvent;
}

interface NativeRenderOptions {
  width?: number;
  height?: number;
  exposure?: number;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  gamma?: number;
  vignette?: number;
  grain?: number;
  opacity?: number;
  blur?: number;
  backend?: 'auto' | 'cuda' | 'cpu';
}

interface NativeRenderResponse {
  status: 'success' | 'error';
  backend?: string;
  nativeLoaded?: boolean;
  fallbackReason?: string | null;
  frameNumber?: number;
  width?: number;
  height?: number;
  byteLength?: number;
  elapsedMs?: number;
  totalIpcMs?: number;
  buffer?: Uint8Array;
  message?: string;
}

interface AIDaemonTaskPayload {
  task:
    | 'ping'
    | 'status'
    | 'list_models'
    | 'super_resolution'
    | 'denoise'
    | 'roto_mask'
    | 'depth_map'
    | 'shot_detect'
    | 'optical_flow'
    | 'transcribe'
    | 'audio_separate';
  id?: string;
  width?: number;
  height?: number;
  channels?: number;
  scale?: number;
  strength?: number;
  softness?: number;
  threshold?: number;
  media_path?: string;
  audio_path?: string;
  output_dir?: string;
  max_frames?: number;
  sample_step?: number;
  language?: string;
  frameBuffer?: Uint8Array;
  frame2Buffer?: Uint8Array;
}

interface AIDaemonTaskResponse {
  status: 'success' | 'error';
  task?: string;
  id?: string;
  message?: string;
  method?: string;
  mode?: string;
  device?: string;
  transport?: string;
  width?: number;
  height?: number;
  channels?: number;
  outputBytes?: number;
  elapsedMs?: number;
  totalIpcMs?: number;
  buffer?: Uint8Array;
  cuts?: Array<{ frame: number; time_s: number; score: number }>;
  segments?: Array<{ start_s: number; end_s: number; text: string; confidence: number }>;
  vocalsPath?: string;
  accompanimentPath?: string;
  foregroundRatio?: number;
  score?: number;
  isCut?: boolean;
  meanMagnitude?: number;
  maxMagnitude?: number;
  speechRatio?: number;
  durationS?: number;
}

interface MediaFileEntry {
  name: string;
  path: string;
  ext: string;
  sizeBytes: number;
  modifiedAt: number;
}

interface ReadDirResponse {
  status: 'success' | 'error';
  directory: string;
  files: MediaFileEntry[];
  message?: string;
}

interface ElectronBridgeAPI {
  platform?: string;
  versions?: {
    electron?: string;
    chrome?: string;
    node?: string;
  };
  renderFrameNative: (
    buffer: Uint8Array | Uint8ClampedArray,
    frameNum: number,
    options?: NativeRenderOptions
  ) => Promise<NativeRenderResponse>;
  processEffectGraph?: (
    buffer: Float32Array | Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    frameNum: number,
    nodes: Array<Record<string, unknown>>,
    options?: { backend?: 'auto' | 'cuda' | 'cpu' }
  ) => Promise<{
    status: 'success' | 'error';
    backend?: string;
    format?: 'rgba8' | 'rgba32f';
    width?: number;
    height?: number;
    elapsedMs?: number;
    buffer?: Float32Array | Uint8Array;
    message?: string;
  }>;
  parseCubeLut?: (textOrPath: string) => Promise<{
    valid: boolean;
    size: number;
    title?: string;
    error?: string;
    domainMin?: [number, number, number];
    domainMax?: [number, number, number];
    data?: Float32Array;
  }>;
  openCubeLutDialog?: () => Promise<{
    status: 'success' | 'canceled' | 'error';
    filePath?: string;
    fileName?: string;
    valid?: boolean;
    size?: number;
    title?: string;
    error?: string;
    domainMin?: [number, number, number];
    domainMax?: [number, number, number];
    data?: Float32Array;
    message?: string;
  }>;
  computeVideoScopes?: (
    buffer: Float32Array | Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    bins?: number
  ) => Promise<{
    status: 'success' | 'error';
    bins?: number;
    waveform?: Uint32Array;
    paradeRgb?: Uint32Array;
    vectorscope?: Uint32Array;
    message?: string;
  }>;
  allocateSharedFrame: (width: number, height: number) => Promise<ArrayBuffer>;
  getRenderCapabilities?: () => Promise<{
    available: boolean;
    binary?: string;
    versionLine?: string;
    error?: string;
    cpu_threads?: number;
    codecs?: {
      h264_nvenc: boolean;
      hevc_nvenc: boolean;
      av1_nvenc?: boolean;
      libx264: boolean;
      prores_ks: boolean;
      png_seq: boolean;
    };
    gpu?: {
      name?: string;
      vram_mb?: number;
      nvenc_available?: boolean;
      hevc_nvenc_available?: boolean;
      opencl_available?: boolean;
    };
    ae?: {
      installed?: boolean;
      version?: string | null;
      mfr_supported?: boolean;
    };
  }>;
  selectRenderOutput?: (
    codec?: string,
    suggestedName?: string
  ) => Promise<{ status: 'success' | 'canceled'; filePath?: string }>;
  startRenderSession?: (config: {
    jobId?: string;
    outputPath: string;
    width: number;
    height: number;
    fps: number;
    codec: string;
    crf?: number;
    audioPath?: string;
  }) => Promise<{ status: 'success' | 'error'; jobId?: string; outputPath?: string; filename?: string; hwAccelerated?: boolean; message?: string }>;
  pushRenderFrame?: (
    jobId: string,
    rawRgba: Uint8Array | Uint8ClampedArray
  ) => Promise<{ status: 'success' | 'error'; framesWritten?: number; message?: string }>;
  finishRenderSession?: (
    jobId: string
  ) => Promise<{
    status: 'success' | 'error';
    outputPath?: string;
    filename?: string;
    downloadUrl?: string;
    framesWritten?: number;
    elapsedMs?: number;
    hwAccelerated?: boolean;
    probe?: {
      verified?: boolean;
      width?: number;
      height?: number;
      fps?: number;
      duration_s?: number;
      video_codec?: string | null;
      size_bytes?: number;
    };
    message?: string;
  }>;
  cancelRenderSession?: (jobId: string) => Promise<{ status: 'canceled' }>;
  getDiskCacheFrame?: (hash: string) => Promise<{
    hit: boolean;
    width?: number;
    height?: number;
    buffer?: Uint8Array;
  }>;
  putDiskCacheFrame?: (
    hash: string,
    width: number,
    height: number,
    rawRgba: Uint8Array | Uint8ClampedArray
  ) => Promise<{ status: 'success' | 'error' }>;
  clearDiskCache?: () => Promise<{ status: 'success' }>;
  runAIDaemonTask: (payload: AIDaemonTaskPayload) => Promise<AIDaemonTaskResponse>;
  readDir: (dirPath?: string) => Promise<ReadDirResponse>;
  readAudioFile: (filePath: string) => Promise<{
    status: 'success' | 'error';
    buffer?: Uint8Array;
    message?: string;
  }>;
  openMediaOrProject: () => Promise<{
    status: 'success' | 'canceled' | 'error';
    files: MediaFileEntry[];
    message?: string;
  }>;
  parseAepProject: (filePath: string) => Promise<{
    status: 'success' | 'error';
    format?: 'aep' | 'aepx' | 'cnix';
    name?: string;
    filePath?: string;
    bytes?: Uint8Array;
    text?: string;
    message?: string;
  }>;
  saveCnixProject: (
    serializedJson: string,
    suggestedName?: string
  ) => Promise<{
    status: 'success' | 'canceled' | 'error';
    filePath?: string;
    message?: string;
  }>;
  autosaveCnixProject?: (
    serializedJson: string,
    projectName?: string
  ) => Promise<{ status: 'success' | 'error'; filePath?: string; message?: string }>;
  listCnixAutosaves?: () => Promise<{
    status: 'success' | 'error';
    files: Array<{ name: string; path: string; sizeBytes: number; modifiedAt: number }>;
    message?: string;
  }>;
  getEngineDeviceInfo?: () => Promise<{
    status: 'success' | 'error';
    nativeLoaded: boolean;
    backend?: string;
    cudaCompiled?: boolean;
    cudaAvailable?: boolean;
    torchCudaAvailable?: boolean;
    openclAvailable?: boolean;
    openclDevice?: string | null;
    nvencAvailable?: boolean;
    hevcNvencAvailable?: boolean;
    av1NvencAvailable?: boolean;
    deviceName?: string;
    driverVersion?: string | null;
    computeCapability?: string;
    cpuThreads?: number;
    totalVramMB?: number;
    usedVramMB?: number;
    freeVramMB?: number;
    gpuUtilizationPct?: number | null;
    gpuTemperatureC?: number | null;
    powerDrawW?: number | null;
    aeInstalled?: boolean;
    aeVersion?: string | null;
    aeMfrSupported?: boolean;
    webglRenderer?: string;
    aiDaemonOnline?: boolean;
    aiDevice?: string;
    message?: string;
  }>;
  compositeLayers?: (
    dstBuffer: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    layers: Array<{
      buffer: Uint8Array | Uint8ClampedArray;
      opacity?: number;
      blendMode?: 'normal' | 'multiply' | 'screen' | 'add' | 'overlay';
    }>
  ) => Promise<{
    status: 'success' | 'error';
    backend?: string;
    width?: number;
    height?: number;
    layerCount?: number;
    elapsedMs?: number;
    buffer?: Uint8Array;
    message?: string;
  }>;
  probeMedia?: (filePath: string) => Promise<{
    status: 'success' | 'error';
    filePath?: string;
    formatName?: string;
    durationS?: number;
    width?: number;
    height?: number;
    fps?: number;
    videoCodec?: string | null;
    audioCodec?: string | null;
    sampleRate?: number;
    audioChannels?: number;
    message?: string;
  }>;
  extractThumbnail?: (
    filePath: string,
    timeSeconds?: number
  ) => Promise<{ status: 'success' | 'error'; cached?: boolean; thumbnailPath?: string; message?: string }>;
  generateProxy?: (
    filePath: string
  ) => Promise<{ status: 'success' | 'error'; cached?: boolean; proxyPath?: string; message?: string }>;
  getBackendStatus?: () => Promise<BackendStatus>;
  restartBackend?: () => Promise<BackendStatus & { port: number | null }>;
  getAppVersion?: () => Promise<string>;
  openDevTools?: () => Promise<{ status: 'success' | 'error'; message?: string }>;
  restartEngine?: () => Promise<Record<string, any>>;
  getDiagnosticsReport?: () => Promise<Record<string, any>>;
}

interface BackendStatus {
  ready: boolean;
  port: number | null;
  baseUrl: string | null;
  error: string | null;
  logPath: string;
  stderrTail: string;
  stdoutTail: string;
}

interface Window {
  stepForward: () => void;
  stepBackward: () => void;
  loopPlayback: () => void;
  electronAPI?: ElectronBridgeAPI;
  __COSMIC_API_BASE__?: string;
}

interface ImportMeta {
  url: string;
  env: {
    PROD: boolean;
    DEV: boolean;
    MODE: string;
    BASE_URL: string;
  };
}

declare module 'opentype.js' {
  export interface OpenTypeGlyph {
    advanceWidth?: number;
    unicode?: number;
  }
  export interface OpenTypeFont {
    unitsPerEm: number;
    charToGlyph(ch: string): OpenTypeGlyph;
  }
  export type Font = OpenTypeFont;
  export function parse(buffer: ArrayBuffer): OpenTypeFont;
}
