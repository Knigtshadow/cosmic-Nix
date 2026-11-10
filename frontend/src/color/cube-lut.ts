/**
 * Cosmic Nix — LUT parsing (.cube / .3dl)
 *
 * Pure TypeScript, no DOM and no WebGL: this module is the single source of
 * truth for LUT file semantics on the frontend. `lut-pipeline.ts` turns a
 * parsed CubeLut into GPU textures/shaders; `sampleLut()` is the CPU mirror of
 * the tetrahedral GLSL and is what the unit tests check the math against.
 *
 * Format notes (see "05 - Web Platform Technology/03-image-formats-and-luts.md"):
 *  - `.cube`  — 3D grid, N³ rows, **R varies fastest, then G, then B slowest**.
 *               Float values in [0,1], DOMAIN_MIN/MAX default 0/1.
 *  - `.3dl`   — Autodesk (Lustre/Flame). Integer rows, optional `3DMESH` +
 *               `Mesh <in-bits> <out-bits>` header, a shaper ramp line whose
 *               length is the grid size, and **blue varies fastest** — the
 *               exact opposite of `.cube`, so rows must be transposed.
 */

export type LutKind = '1d' | '3d';
export type LutFormat = 'cube' | '3dl';

export interface CubeLut {
  /** TITLE from the file, or the filename when absent. */
  title: string;
  /** '3d' for a cube grid, '1d' for a per-channel ramp. */
  kind: LutKind;
  /** Grid points per axis (3D) or ramp entries (1D). */
  size: number;
  format: LutFormat;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /**
   * Row-major RGB triplets.
   * 3D: index = (b * size + g) * size + r   (R fastest — .cube order)
   * 1D: index = channel entry, each row still R,G,B
   */
  data: Float32Array;
}

export class LutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LutError';
  }
}

/** Per the Adobe Cube spec; FFmpeg accepts the same range. */
export const MAX_3D_SIZE = 256;
export const MAX_1D_SIZE = 65536;
/** Refuse absurd uploads before parsing (a 256³ cube is ~3.5 MB of text). */
export const MAX_LUT_TEXT_BYTES = 8 * 1024 * 1024;

function splitTokens(line: string): string[] {
  return line.trim().split(/\s+/).filter((t) => t.length > 0);
}

function toNumbers(tokens: string[]): number[] {
  const out: number[] = [];
  for (const t of tokens) {
    const n = Number(t);
    if (!Number.isFinite(n)) throw new LutError(`Non-numeric value "${t}"`);
    out.push(n);
  }
  return out;
}

function stripQuotes(s: string): string {
  const t = s.trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1);
  }
  return t;
}

function checkSize(size: number, kind: LutKind): void {
  if (!Number.isInteger(size) || size < 2) {
    throw new LutError(`Invalid ${kind.toUpperCase()} size ${size} (minimum 2)`);
  }
  if (kind === '3d' && size > MAX_3D_SIZE) {
    throw new LutError(`3D LUT size ${size} exceeds maximum ${MAX_3D_SIZE}`);
  }
  if (kind === '1d' && size > MAX_1D_SIZE) {
    throw new LutError(`1D LUT size ${size} exceeds maximum ${MAX_1D_SIZE}`);
  }
}

/**
 * Parse an Adobe/Iridas `.cube` file.
 * Throws LutError on any structural problem — a half-parsed LUT silently
 * grading a frame is far worse than a rejected upload.
 */
export function parseCube(text: string): CubeLut {
  if (text.length > MAX_LUT_TEXT_BYTES) {
    throw new LutError(`LUT text exceeds ${MAX_LUT_TEXT_BYTES} bytes`);
  }

  let title = '';
  let size3d = 0;
  let size1d = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const rows: number[] = [];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    const tokens = splitTokens(line);
    const keyword = tokens[0].toUpperCase();

    if (keyword === 'TITLE') {
      title = stripQuotes(line.slice(line.indexOf(tokens[0]) + tokens[0].length));
    } else if (keyword === 'LUT_3D_SIZE') {
      size3d = Number(tokens[1]);
      if (!Number.isInteger(size3d)) throw new LutError(`Invalid LUT_3D_SIZE "${tokens[1]}"`);
      checkSize(size3d, '3d');
    } else if (keyword === 'LUT_1D_SIZE') {
      size1d = Number(tokens[1]);
      if (!Number.isInteger(size1d)) throw new LutError(`Invalid LUT_1D_SIZE "${tokens[1]}"`);
      checkSize(size1d, '1d');
    } else if (keyword === 'DOMAIN_MIN') {
      const v = toNumbers(tokens.slice(1));
      if (v.length !== 3) throw new LutError('DOMAIN_MIN needs 3 values');
      domainMin = [v[0], v[1], v[2]];
    } else if (keyword === 'DOMAIN_MAX') {
      const v = toNumbers(tokens.slice(1));
      if (v.length !== 3) throw new LutError('DOMAIN_MAX needs 3 values');
      domainMax = [v[0], v[1], v[2]];
    } else {
      const v = toNumbers(tokens);
      if (v.length !== 3) {
        throw new LutError(`Expected 3 values per row, got ${v.length}: "${line}"`);
      }
      rows.push(v[0], v[1], v[2]);
    }
  }

  if (size3d && size1d) {
    throw new LutError('Combined 1D shaper + 3D cube files are not supported yet');
  }
  if (!size3d && !size1d) {
    throw new LutError('Missing LUT_3D_SIZE or LUT_1D_SIZE');
  }

  const kind: LutKind = size3d ? '3d' : '1d';
  const size = size3d || size1d;
  const expected = kind === '3d' ? size * size * size * 3 : size * 3;
  if (rows.length !== expected) {
    throw new LutError(
      `Expected ${expected / 3} rows (${kind} size ${size}), got ${rows.length / 3}`,
    );
  }

  return {
    title,
    kind,
    size,
    format: 'cube',
    domainMin,
    domainMax,
    data: new Float32Array(rows),
  };
}

/** Standard Autodesk output depths, used when the Mesh header is absent. */
const DL_OUTPUT_DEPTHS = [10, 12, 14, 16];

function inferOutputDepth(maxValue: number): number {
  for (const bits of DL_OUTPUT_DEPTHS) {
    if (maxValue <= (1 << bits) - 1) return bits;
  }
  return 16;
}

/**
 * Parse an Autodesk `.3dl` file. Rows arrive **blue-fastest** as integers and
 * are transposed into `.cube` (red-fastest) order here — the single most
 * common source of wrong-looking grades.
 */
export function parse3dl(text: string): CubeLut {
  if (text.length > MAX_LUT_TEXT_BYTES) {
    throw new LutError(`LUT text exceeds ${MAX_LUT_TEXT_BYTES} bytes`);
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

  let cursor = 0;
  let outputDepth = 0;

  // Optional 3DMESH / Mesh <input-bits> <output-bits> header
  if (lines.length && lines[cursor].toUpperCase() === '3DMESH') cursor++;
  if (cursor < lines.length && lines[cursor].split(/\s+/)[0].toUpperCase() === 'MESH') {
    const meshTokens = splitTokens(lines[cursor]).slice(1);
    const mesh = toNumbers(meshTokens);
    if (mesh.length >= 2 && Number.isInteger(mesh[1]) && mesh[1] > 0) {
      outputDepth = mesh[1];
    }
    cursor++;
  }

  const rest = lines.slice(cursor);
  if (rest.length === 0) throw new LutError('Empty .3dl file (no data rows)');

  // The shaper ramp line: more than 3 integers, its length is the grid size.
  // Files without it derive the size from the cube root of the row count.
  let size = 0;
  let dataStart = 0;
  const firstTokens = splitTokens(rest[0]);
  if (firstTokens.length > 3) {
    const ramp = toNumbers(firstTokens);
    size = ramp.length;
    checkSize(size, '3d');
    dataStart = 1;
  }

  const rowLines = rest.slice(dataStart);
  const rowCount = rowLines.length;
  if (!size) {
    const cubeRoot = Math.round(Math.cbrt(rowCount));
    if (cubeRoot < 2 || cubeRoot * cubeRoot * cubeRoot !== rowCount) {
      throw new LutError(`Cannot infer grid size from ${rowCount} rows (not a perfect cube)`);
    }
    size = cubeRoot;
    checkSize(size, '3d');
  }
  if (rowCount !== size * size * size) {
    throw new LutError(`Expected ${size * size * size} rows for size ${size}, got ${rowCount}`);
  }

  const flat = new Float32Array(rowCount * 3);
  let maxValue = 0;
  for (let i = 0; i < rowCount; i++) {
    const v = toNumbers(splitTokens(rowLines[i]));
    if (v.length !== 3) {
      throw new LutError(`Row ${i + 1}: expected 3 values, got ${v.length}`);
    }
    for (let c = 0; c < 3; c++) {
      if (v[c] > maxValue) maxValue = v[c];
      flat[i * 3 + c] = v[c];
    }
  }

  if (!outputDepth) outputDepth = inferOutputDepth(maxValue);
  const outMax = (1 << outputDepth) - 1;
  for (let i = 0; i < flat.length; i++) flat[i] = flat[i] / outMax;

  // Transpose: file index i is (r, g, b) with blue fastest, memory is
  // (b, g, r) with red fastest — i.e. cube index j with r = j % size,
  // g = (j / size) % size, b = j / size².
  const data = new Float32Array(flat.length);
  for (let i = 0; i < rowCount; i++) {
    const r = Math.floor(i / (size * size));
    const g = Math.floor(i / size) % size;
    const b = i % size;
    const j = (b * size + g) * size + r;
    data[j * 3] = flat[i * 3];
    data[j * 3 + 1] = flat[i * 3 + 1];
    data[j * 3 + 2] = flat[i * 3 + 2];
  }

  return {
    title: '',
    kind: '3d',
    size,
    format: '3dl',
    domainMin: [0, 0, 0],
    domainMax: [1, 1, 1],
    data,
  };
}

/**
 * Parse either format. `filename` disambiguates when the extension is
 * trustworthy; otherwise the content is sniffed for `.cube` keywords.
 */
export function parseLutText(text: string, filename = ''): CubeLut {
  const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.') + 1).toLowerCase() : '';

  if (ext === '3dl') {
    const lut = parse3dl(text);
    lut.title = lut.title || filename;
    return lut;
  }
  if (ext === 'cube') {
    const lut = parseCube(text);
    lut.title = lut.title || filename;
    return lut;
  }

  if (/\bLUT_(1D|3D)_SIZE\b/i.test(text)) return parseCube(text);
  if (/\b3DMESH\b|\bMesh\s+\d+\s+\d+/i.test(text)) return parse3dl(text);
  throw new LutError('Unrecognised LUT format (expected .cube or .3dl)');
}

/** Read a File/Blob as text and parse it. Browser-side counterpart of the backend validator. */
export async function parseLutFile(file: Blob & { name?: string }): Promise<CubeLut> {
  const text = await file.text();
  return parseLutText(text, file.name ?? '');
}

function domainScale(lut: CubeLut, channel: number): { min: number; inv: number } {
  const min = lut.domainMin[channel];
  const span = lut.domainMax[channel] - min;
  const inv = span !== 0 ? 1 / span : 0;
  return { min, inv };
}

/** Trilinear CPU sampling — the CPU mirror of hardware trilinear filtering. */
function sampleTrilinear(lut: CubeLut, rgb: readonly [number, number, number]): [number, number, number] {
  const { size, data } = lut;
  const i: number[] = [0, 0, 0];
  const f: number[] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const { min, inv } = domainScale(lut, c);
    const p = (rgb[c] - min) * inv * (size - 1);
    i[c] = Math.min(size - 2, Math.max(0, Math.floor(p)));
    f[c] = Math.min(1, Math.max(0, p - i[c]));
  }

  const at = (r: number, g: number, b: number): [number, number, number] => {
    const o = ((b * size + g) * size + r) * 3;
    return [data[o], data[o + 1], data[o + 2]];
  };

  const mix = (
    a: [number, number, number],
    b: [number, number, number],
    t: number,
  ): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  const c00 = mix(at(i[0], i[1], i[2]), at(i[0] + 1, i[1], i[2]), f[0]);
  const c10 = mix(at(i[0], i[1] + 1, i[2]), at(i[0] + 1, i[1] + 1, i[2]), f[0]);
  const c01 = mix(at(i[0], i[1], i[2] + 1), at(i[0] + 1, i[1], i[2] + 1), f[0]);
  const c11 = mix(at(i[0], i[1] + 1, i[2] + 1), at(i[0] + 1, i[1] + 1, i[2] + 1), f[0]);
  const c0 = mix(c00, c10, f[1]);
  const c1 = mix(c01, c11, f[1]);
  return mix(c0, c1, f[2]);
}

/**
 * Tetrahedral CPU sampling — deliberately structured to mirror
 * `LUT_FRAGMENT_SHADER` branch-for-branch so the unit tests validate the same
 * math the GPU runs.
 */
function sampleTetrahedral(lut: CubeLut, rgb: readonly [number, number, number]): [number, number, number] {
  const { size, data } = lut;
  const p: number[] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const { min, inv } = domainScale(lut, c);
    p[c] = Math.min(1, Math.max(0, (rgb[c] - min) * inv)) * (size - 1);
  }
  const base = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
  const f: [number, number, number] = [
    p[0] - base[0],
    p[1] - base[1],
    p[2] - base[2],
  ];

  const at = (dr: number, dg: number, db: number): [number, number, number] => {
    const r = Math.min(size - 1, Math.max(0, base[0] + dr));
    const g = Math.min(size - 1, Math.max(0, base[1] + dg));
    const b = Math.min(size - 1, Math.max(0, base[2] + db));
    const o = ((b * size + g) * size + r) * 3;
    return [data[o], data[o + 1], data[o + 2]];
  };

  const c000 = at(0, 0, 0);
  const c100 = at(1, 0, 0);
  const c010 = at(0, 1, 0);
  const c001 = at(0, 0, 1);
  const c110 = at(1, 1, 0);
  const c101 = at(1, 0, 1);
  const c011 = at(0, 1, 1);
  const c111 = at(1, 1, 1);

  const blend = (
    a: [number, number, number],
    b: [number, number, number],
    wa: number,
    wb: number,
  ): [number, number, number] => [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];

  const [fr, fg, fb] = f;
  if (fr >= fg) {
    if (fg >= fb) {
      // r >= g >= b
      return blend(blend(blend(c000, c100, 1 - fr, fr - fg), c110, 1, fg - fb), c111, 1, fb);
    }
    if (fr >= fb) {
      // r >= b >= g
      return blend(blend(blend(c000, c100, 1 - fr, fr - fb), c101, 1, fb - fg), c111, 1, fg);
    }
    // b >= r >= g
    return blend(blend(blend(c000, c001, 1 - fb, fb - fr), c101, 1, fr - fg), c111, 1, fg);
  }
  if (fb >= fg) {
    // b >= g >= r
    return blend(blend(blend(c000, c001, 1 - fb, fb - fg), c011, 1, fg - fr), c111, 1, fr);
  }
  if (fb >= fr) {
    // g >= b >= r
    return blend(blend(blend(c000, c010, 1 - fg, fg - fb), c011, 1, fb - fr), c111, 1, fr);
  }
  // g >= r >= b
  return blend(blend(blend(c000, c010, 1 - fg, fg - fr), c110, 1, fr - fb), c111, 1, fb);
}

/**
 * Sample a parsed LUT on the CPU. Used by tests and available for
 * CPU-side verification of a grade without a GL context.
 */
export function sampleLut(
  lut: CubeLut,
  rgb: readonly [number, number, number],
  interpolation: 'tetrahedral' | 'trilinear' = 'tetrahedral',
): [number, number, number] {
  if (lut.kind === '1d') {
    const out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const { min, inv } = domainScale(lut, c);
      const p = Math.min(1, Math.max(0, (rgb[c] - min) * inv)) * (lut.size - 1);
      const i0 = Math.min(lut.size - 2, Math.max(0, Math.floor(p)));
      const t = p - i0;
      out[c] = lut.data[i0 * 3 + c] + (lut.data[(i0 + 1) * 3 + c] - lut.data[i0 * 3 + c]) * t;
    }
    return out;
  }
  return interpolation === 'trilinear' ? sampleTrilinear(lut, rgb) : sampleTetrahedral(lut, rgb);
}
