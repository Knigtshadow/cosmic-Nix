export interface RenderOptions {
  width?: number;
  height?: number;
  frameNumber?: number;
  exposure?: number;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  gamma?: number;
  vignette?: number;
  grain?: number;
  opacity?: number;
  blur?: number;
  colorMatrix?: Float32Array;
  lut3d?: Float32Array;
  lutSize?: number;
  lutIntensity?: number;
  backend?: 'auto' | 'cuda' | 'cpu';
}

export interface RenderResult {
  backend: 'cuda' | 'cpu';
  elapsedMs: number;
  width: number;
  height: number;
  fallbackReason?: string;
}

export interface DeviceInfo {
  backend: 'cuda' | 'cpu';
  cudaCompiled: boolean;
  cudaAvailable: boolean;
  deviceCount: number;
  deviceName: string;
  computeCapability: string;
  totalVramMB: number;
  freeVramMB: number;
  cpuThreads: number;
  poolSlots?: number;
  poolHits?: number;
  poolMisses?: number;
  cudaError?: string;
}

export function allocateSharedFrame(width: number, height: number): ArrayBuffer;

export function renderFrame(
  buffer: Buffer | Uint8Array | Uint8ClampedArray | ArrayBuffer,
  frameNumber?: number | RenderOptions,
  options?: RenderOptions
): RenderResult;

export function renderFrameCUDA(
  buffer: Buffer | Uint8Array | Uint8ClampedArray | ArrayBuffer,
  frameNumber?: number | RenderOptions,
  options?: RenderOptions
): boolean;

export function renderFrameAsync(
  buffer: Buffer | Uint8Array | Uint8ClampedArray | ArrayBuffer,
  frameNumber?: number | RenderOptions,
  options?: RenderOptions
): Promise<RenderResult>;

export function getDeviceInfo(): DeviceInfo;

export function shutdown(): boolean;
