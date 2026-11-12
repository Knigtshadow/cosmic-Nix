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
  task: 'ping' | 'status' | 'super_resolution' | 'denoise';
  id?: string;
  width?: number;
  height?: number;
  channels?: number;
  scale?: number;
  strength?: number;
  frameBuffer?: Uint8Array;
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
  allocateSharedFrame: (width: number, height: number) => Promise<ArrayBuffer>;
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
}

interface Window {
  stepForward: () => void;
  stepBackward: () => void;
  loopPlayback: () => void;
  electronAPI?: ElectronBridgeAPI;
}

interface ImportMeta {
  url: string;
}
