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
  format?: 'rgba8' | 'rgba32f';
  fallbackReason?: string;
}

export interface RenderFloatOptions extends RenderOptions {
  temperature?: number;
  tint?: number;
  highlights?: number;
  shadows?: number;
  lutData?: Float32Array | number[];
  toneMapAces?: boolean;
  acesExposureScale?: number;
}

export type EffectNodeOp =
  | 'exposureContrastSat'
  | 'colorMatrix3x3'
  | 'lut3d'
  | 'gaussianBlur'
  | 'directionalBlur'
  | 'glowBloom'
  | 'chromaKey'
  | 'vignetteGrain'
  | 'toneMapACES'
  | number;

export interface EffectNodeDescriptor {
  op?: EffectNodeOp;
  type?: EffectNodeOp;
  enabled?: boolean;
  clamp01?: boolean;
  params?: Float32Array | number[];
  [key: string]: unknown;
}

export interface ParsedCubeLutResult {
  valid: boolean;
  size: number;
  title: string;
  error: string;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  data: Float32Array;
}

export interface VideoScopesResult {
  bins: number;
  waveform: Uint32Array;
  paradeRgb: Uint32Array;
  vectorscope: Uint32Array;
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

export function renderFrameFloat(
  buffer: Float32Array,
  width: number,
  height: number,
  frameNumber: number,
  options?: RenderFloatOptions
): RenderResult;

export function renderFrameFloatAsync(
  buffer: Float32Array,
  width: number,
  height: number,
  frameNumber: number,
  options?: RenderFloatOptions
): Promise<RenderResult>;

export function processEffectGraph(
  buffer: Float32Array | Buffer | Uint8Array | Uint8ClampedArray | ArrayBuffer,
  width: number,
  height: number,
  frameNumber: number,
  nodes: EffectNodeDescriptor[],
  options?: { backend?: 'auto' | 'cuda' | 'cpu' }
): RenderResult;

export function processEffectGraphAsync(
  buffer: Float32Array | Buffer | Uint8Array | Uint8ClampedArray | ArrayBuffer,
  width: number,
  height: number,
  frameNumber: number,
  nodes: EffectNodeDescriptor[],
  options?: { backend?: 'auto' | 'cuda' | 'cpu' }
): Promise<RenderResult>;

export function parseCubeLut(cubeText: string): ParsedCubeLutResult;

export function computeVideoScopes(
  buffer: Float32Array | Buffer | Uint8Array | Uint8ClampedArray | ArrayBuffer,
  width: number,
  height: number,
  bins?: number
): VideoScopesResult;

export type CompositeBlendMode = 'normal' | 'multiply' | 'screen' | 'add' | 'overlay';

export interface CompositeLayerDescriptor {
  buffer: Buffer | Uint8Array | Uint8ClampedArray | ArrayBuffer;
  opacity?: number;
  blendMode?: CompositeBlendMode;
}

export interface CompositeLayersResult {
  backend: 'cpu' | 'cuda';
  width: number;
  height: number;
  layerCount: number;
  elapsedMs: number;
}

export function compositeLayersAsync(
  dstBuffer: Buffer | Uint8Array | Uint8ClampedArray | ArrayBuffer,
  width: number,
  height: number,
  layers: CompositeLayerDescriptor[]
): Promise<CompositeLayersResult>;

export function getDeviceInfo(): DeviceInfo;

export function shutdown(): boolean;
