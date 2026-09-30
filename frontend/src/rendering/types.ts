export interface LayerTexture {
  width: number;
  height: number;
  data: Uint8Array; // RGBA pixel data, row-major
}

export interface LayerUniforms {
  u_time: number;
  u_resolution: [number, number];
  u_effectIntensity?: number;
}

export type NodeType = 'media' | 'text' | 'fx' | 'color' | '3d' | 'null' | 'audio' | 'solid' | 'transition';

export interface CompositorLayer {
  id: string;
  type: NodeType;
  x: number;        // content-space position (before zoom/pan)
  y: number;
  width: number;
  height: number;
  rotation: number; // radians
  opacity: number;
  visible: boolean;
  texture?: LayerTexture;
  effectChain: string[]; // effect names in order
  colorGrade?: {
    lift: [number, number, number];
    gamma: [number, number, number];
    gain: [number, number, number];
  };
}

export interface RenderOptions {
  width: number;
  height: number;
  panX: number;
  panY: number;
  zoom: number;
  playheadX: number;
  currentTime: number;
  isPlaying: boolean;
}
