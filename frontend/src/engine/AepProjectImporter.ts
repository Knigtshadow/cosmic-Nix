import { Clip, ClipType, Composition, Keyframe } from '@/types/core';
import { StudioNodeParams } from '@/store/useStudioStore';

export const CNIX_MAGIC = 'CNIX_V5';
export const CNIX_SCHEMA_VERSION = '5.0.0';

export interface CnixProjectDocument {
  magic: typeof CNIX_MAGIC;
  schemaVersion: typeof CNIX_SCHEMA_VERSION;
  savedAt: string;
  composition: Composition;
  clips: Clip[];
  nodeParams: StudioNodeParams;
}

export interface ImportedProjectPayload {
  sourceFormat: 'aep' | 'aepx' | 'cnix';
  sourceName: string;
  composition: Composition;
  clips: Clip[];
  nodeParams?: Partial<StudioNodeParams>;
  footagePaths: string[];
  chunkCount: number;
}

interface RifxChunkNode {
  tag: string;
  listType?: string;
  offset: number;
  size: number;
  data?: Uint8Array;
  children?: RifxChunkNode[];
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] ?? 0x20,
    bytes[offset + 1] ?? 0x20,
    bytes[offset + 2] ?? 0x20,
    bytes[offset + 3] ?? 0x20
  );
}

function isPrintableAscii(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return false;
  }
  return true;
}

/**
 * Clean-room Big-Endian RIFX chunk tree walker.
 * Reads unencrypted chunk nodes without embedding proprietary SDK structs.
 */
function parseRifxTree(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  stats: { chunks: number },
  depth = 0
): RifxChunkNode[] {
  const nodes: RifxChunkNode[] = [];
  if (depth > 24) return nodes;

  let cursor = start;
  while (cursor + 8 <= end) {
    const tag = readFourCC(bytes, cursor);
    const size = view.getUint32(cursor + 4, false);
    const dataStart = cursor + 8;
    const dataEnd = Math.min(end, dataStart + size);
    stats.chunks++;

    if (!isPrintableAscii(tag) || size > end - dataStart + 4) {
      break;
    }

    if ((tag === 'RIFX' || tag === 'LIST') && dataStart + 4 <= dataEnd) {
      const listType = readFourCC(bytes, dataStart);
      const children = parseRifxTree(bytes, view, dataStart + 4, dataEnd, stats, depth + 1);
      nodes.push({
        tag,
        listType,
        offset: cursor,
        size,
        children,
      });
    } else {
      nodes.push({
        tag,
        offset: cursor,
        size,
        data: bytes.subarray(dataStart, dataEnd),
      });
    }

    // RIFX chunks are padded to 16-bit (even byte) boundaries.
    const paddedSize = size + (size % 2);
    cursor = dataStart + paddedSize;
  }

  return nodes;
}

function decodeUtf8Text(data: Uint8Array): string {
  const decoder = new TextDecoder('utf-8', { fatal: false });
  return decoder
    .decode(data)
    .replace(/\0+$/g, '')
    .trim();
}

function extractReadableStrings(node: RifxChunkNode, out: string[]): void {
  if (node.data && node.data.length > 1) {
    if (node.tag === 'Utf8' || node.tag === 'fnam' || node.tag === 'alas' || node.tag === 'Nm  ') {
      const text = decodeUtf8Text(node.data);
      if (text.length >= 2) out.push(text);
    } else {
      // Recover null-terminated ASCII/UTF-8 names cleanly when present.
      const raw = decodeUtf8Text(node.data);
      const matches = raw.match(/[A-Za-z0-9_.\-\\/: ]{3,160}/g);
      if (matches) {
        for (const m of matches) {
          const trimmed = m.trim();
          if (trimmed.length >= 3) out.push(trimmed);
        }
      }
    }
  }
  if (node.children) {
    for (const child of node.children) {
      extractReadableStrings(child, out);
    }
  }
}

function findListNodes(nodes: RifxChunkNode[], targetListType: string, out: RifxChunkNode[]): void {
  for (const node of nodes) {
    if (node.listType === targetListType) {
      out.push(node);
    }
    if (node.children) {
      findListNodes(node.children, targetListType, out);
    }
  }
}

function inferTypeFromName(name: string): ClipType {
  const lower = name.toLowerCase();
  if (/\.(wav|mp3|ogg|flac|aac|m4a)$/.test(lower)) return 'audio';
  if (/\.(png|jpg|jpeg|webp|svg|psd)$/.test(lower)) return 'image';
  if (/title|text|caption/.test(lower)) return 'text';
  if (/solid|matte|bg/.test(lower)) return 'solid';
  return 'video';
}

function defaultTrackForClipType(type: ClipType, idx: number): string {
  if (type === 'audio') return 'track-a1';
  if (type === 'text') return 'track-v3';
  return idx % 2 === 0 ? 'track-v1' : 'track-v2';
}

function createClipFromName(name: string, index: number, sourceUrl?: string, startFrame = 0, durationFrames = 300): Clip {
  const type = inferTypeFromName(name);
  return {
    id: `imported-clip-${Date.now()}-${index}`,
    name,
    trackId: defaultTrackForClipType(type, index),
    startFrame: Math.max(0, startFrame),
    durationFrames: Math.max(30, durationFrames),
    sourceUrl,
    type,
    transform: {
      anchorPoint: [0, 0, 0],
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      opacity: 1,
    },
    switches: {
      continuouslyRasterize: type === 'text' || type === 'shape',
      effectsEnabled: true,
      motionBlur: false,
      adjustmentLayer: false,
      is3D: false,
    },
  };
}

export class AepProjectImporter {
  /**
   * Serializes the active workspace to Cosmic Nix's signature-free .cnix v5 format.
   */
  public static serializeCnix(
    composition: Composition,
    clips: Clip[],
    nodeParams: StudioNodeParams
  ): string {
    const doc: CnixProjectDocument = {
      magic: CNIX_MAGIC,
      schemaVersion: CNIX_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      composition,
      clips,
      nodeParams,
    };
    return JSON.stringify(doc, null, 2);
  }

  /**
   * Parses a clean-room .cnix v5 JSON document.
   */
  public static parseCnix(rawJson: string, sourceName = 'Project.cnix'): ImportedProjectPayload {
    const parsed = JSON.parse(rawJson) as Partial<CnixProjectDocument>;
    if (parsed.magic !== CNIX_MAGIC) {
      throw new Error(`Invalid Cosmic Nix project header (expected ${CNIX_MAGIC})`);
    }
    const composition: Composition = parsed.composition ?? {
      id: 'comp-imported',
      name: sourceName.replace(/\.cnix$/i, ''),
      width: 1920,
      height: 1080,
      fps: 30,
      durationFrames: 900,
    };
    const clips = Array.isArray(parsed.clips) ? parsed.clips : [];
    const footagePaths = clips.map((c) => c.sourceUrl).filter((u): u is string => Boolean(u));
    return {
      sourceFormat: 'cnix',
      sourceName,
      composition,
      clips,
      nodeParams: parsed.nodeParams,
      footagePaths,
      chunkCount: clips.length + 1,
    };
  }

  /**
   * Clean-room reader for Big-Endian RIFX (.aep) project containers.
   */
  public static parseAepBinary(bytes: Uint8Array, sourceName = 'Imported.aep'): ImportedProjectPayload {
    if (bytes.byteLength < 12 || readFourCC(bytes, 0) !== 'RIFX') {
      throw new Error('Selected .aep file is not a valid Big-Endian RIFX container');
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const stats = { chunks: 0 };
    const tree = parseRifxTree(bytes, view, 0, bytes.byteLength, stats);

    const layerLists: RifxChunkNode[] = [];
    const itemLists: RifxChunkNode[] = [];
    findListNodes(tree, 'Layr', layerLists);
    findListNodes(tree, 'Item', itemLists);

    const allStrings: string[] = [];
    for (const root of tree) {
      extractReadableStrings(root, allStrings);
    }

    const footagePaths = Array.from(
      new Set(
        allStrings.filter((s) =>
          /^(?:[a-zA-Z]:[\\/]|\/).*\.(mp4|mov|webm|mkv|wav|mp3|png|jpg|jpeg|svg|psd)$/i.test(s)
        )
      )
    );

    const layerNames: string[] = [];
    for (const layr of layerLists) {
      const strs: string[] = [];
      extractReadableStrings(layr, strs);
      const bestName = strs.find((s) => !/^(Utf8|cdat|ldat|tdgp|tdbs|list)$/i.test(s) && s.length >= 2);
      if (bestName) layerNames.push(bestName);
    }

    const itemNames: string[] = [];
    for (const item of itemLists) {
      const strs: string[] = [];
      extractReadableStrings(item, strs);
      const bestName = strs.find((s) => !/^(Utf8|cdat|ldat|pin )$/i.test(s) && s.length >= 2);
      if (bestName) itemNames.push(bestName);
    }

    const compName =
      itemNames.find((n) => !/\.(mp4|mov|wav|png|jpg)$/i.test(n)) ||
      sourceName.replace(/\.aep$/i, '');

    const clips: Clip[] = [];
    const sourceNames = layerNames.length > 0 ? layerNames : footagePaths.map((p) => p.split(/[\\/]/).pop() || p);
    sourceNames.slice(0, 24).forEach((name, idx) => {
      const linkedPath = footagePaths.find((p) => p.toLowerCase().includes(name.toLowerCase()));
      clips.push(createClipFromName(name, idx, linkedPath, idx * 15, 300));
    });

    if (clips.length === 0) {
      clips.push(createClipFromName(`${compName} Layer 1`, 0, footagePaths[0], 0, 450));
    }

    return {
      sourceFormat: 'aep',
      sourceName,
      composition: {
        id: `comp-aep-${Date.now()}`,
        name: compName,
        width: 1920,
        height: 1080,
        fps: 30,
        durationFrames: 900,
      },
      clips,
      footagePaths,
      chunkCount: stats.chunks,
    };
  }

  /**
   * Clean-room XML parser for .aepx text project files.
   */
  public static parseAepxXml(xmlText: string, sourceName = 'Imported.aepx'): ImportedProjectPayload {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error('Malformed XML structure in .aepx file');
    }

    const compEl = doc.querySelector('Composition, Comp');
    const width = Number(compEl?.getAttribute('width') || doc.querySelector('width')?.textContent) || 1920;
    const height = Number(compEl?.getAttribute('height') || doc.querySelector('height')?.textContent) || 1080;
    const fps = Number(compEl?.getAttribute('fps') || compEl?.getAttribute('frameRate') || doc.querySelector('fps')?.textContent) || 30;
    const durationFrames =
      Number(compEl?.getAttribute('durationFrames')) ||
      Math.max(300, Math.round((Number(compEl?.getAttribute('duration')) || 30) * fps));
    const compName = compEl?.getAttribute('name') || sourceName.replace(/\.aepx$/i, '');

    const footagePaths: string[] = [];
    doc.querySelectorAll('Footage, fileReference').forEach((el) => {
      const p = el.getAttribute('fullpath') || el.getAttribute('path') || el.textContent?.trim();
      if (p) footagePaths.push(p);
    });

    const clips: Clip[] = [];
    const layerNodes = doc.querySelectorAll('Layer');
    layerNodes.forEach((layerEl, idx) => {
      const name = layerEl.getAttribute('name') || `Layer ${idx + 1}`;
      const inSec = Number(layerEl.getAttribute('inPoint') || 0);
      const outSec = Number(layerEl.getAttribute('outPoint') || 10);
      const startFrame = Math.max(0, Math.round(inSec * fps));
      const clipDur = Math.max(30, Math.round(Math.max(1, outSec - inSec) * fps));
      const clip = createClipFromName(name, idx, footagePaths[idx], startFrame, clipDur);

      const kfOpacity: Keyframe<number>[] = [];
      layerEl.querySelectorAll('Keyframe').forEach((kfEl, kIdx) => {
        const t = Number(kfEl.getAttribute('time') || 0);
        const val = Number(kfEl.getAttribute('value') || 1);
        kfOpacity.push({
          id: `aepx-kf-${idx}-${kIdx}`,
          frame: Math.round(t * fps),
          value: val,
          easing: 'linear',
        });
      });
      if (kfOpacity.length > 0) {
        clip.keyframes = { opacity: kfOpacity };
      }
      clips.push(clip);
    });

    if (clips.length === 0) {
      clips.push(createClipFromName(`${compName} Master`, 0, footagePaths[0], 0, durationFrames));
    }

    return {
      sourceFormat: 'aepx',
      sourceName,
      composition: {
        id: `comp-aepx-${Date.now()}`,
        name: compName,
        width,
        height,
        fps,
        durationFrames,
      },
      clips,
      footagePaths,
      chunkCount: doc.querySelectorAll('*').length,
    };
  }
}
