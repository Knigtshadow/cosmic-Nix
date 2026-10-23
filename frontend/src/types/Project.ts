// src/types/Project.ts
export interface AssetMeta {
  duration: number;
  codec: string;
  width: number;
  height: number;
  bitrate?: number;
}

export interface Asset {
  id: string;
  path: string;
  meta: AssetMeta;
  tags: string[];
}

export interface Effect {
  id: string;
  name: string;
  category: string;
  active: boolean;
  intensity?: number;
  split?: number;
  amount?: number;
  radius?: number;
  contrast?: number;
}

export interface Clip {
  id: string;
  assetId: string;
  in: number;
  out: number;
  start: number;
  trackId: string;
  effects: Effect[];
}

export type TrackType = 'video' | 'audio' | 'text' | 'effect' | 'shape' | 'null';

export interface Track {
  id: string;
  type: TrackType;
  clips: Clip[];
}

export interface Project {
  id: string;
  name: string;
  assets: Asset[];
  tracks: Track[];
  timelineDuration: number;
}
