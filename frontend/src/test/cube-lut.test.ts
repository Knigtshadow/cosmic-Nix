import { describe, it, expect } from 'vitest';
import {
  parseCube,
  parse3dl,
  parseLutText,
  sampleLut,
  LutError,
} from '../color/cube-lut.ts';

/** Build a `.cube` 3D LUT whose output is whatever `fn` returns per grid point. */
function buildCube(
  size: number,
  fn: (r: number, g: number, b: number) => [number, number, number],
  header = '',
): string {
  const lines = [header.trim(), `LUT_3D_SIZE ${size}`].filter(Boolean);
  // .cube row order: R fastest, then G, then B slowest.
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const [ro, go, bo] = fn(r / (size - 1), g / (size - 1), b / (size - 1));
        lines.push(`${ro} ${go} ${bo}`);
      }
    }
  }
  return lines.join('\n') + '\n';
}

describe('parseCube', () => {
  it('parses an identity LUT and preserves grid order (R fastest)', () => {
    const text = buildCube(2, (r, g, b) => [r, g, b], 'TITLE "Identity"');
    const lut = parseCube(text);

    expect(lut.kind).toBe('3d');
    expect(lut.size).toBe(2);
    expect(lut.format).toBe('cube');
    expect(lut.title).toBe('Identity');
    expect(lut.data).toHaveLength(8 * 3);

    // Row 0 = (r,g,b) = (0,0,0); row 1 = one step of red → (1,0,0)
    expect(Array.from(lut.data.slice(0, 3))).toEqual([0, 0, 0]);
    expect(Array.from(lut.data.slice(3, 6))).toEqual([1, 0, 0]);
    // Row 2 = one step of green → (0,1,0)
    expect(Array.from(lut.data.slice(6, 9))).toEqual([0, 1, 0]);
    // Row 4 = one step of blue → (0,0,1)
    expect(Array.from(lut.data.slice(12, 15))).toEqual([0, 0, 1]);
  });

  it('honours DOMAIN_MIN / DOMAIN_MAX', () => {
    const text = [
      'LUT_3D_SIZE 2',
      'DOMAIN_MIN 0.0 0.0 0.0',
      'DOMAIN_MAX 0.5 0.5 0.5',
      '0 0 0',
      '1 0 0',
      '0 1 0',
      '1 1 0',
      '0 0 1',
      '1 0 1',
      '0 1 1',
      '1 1 1',
    ].join('\n');
    const lut = parseCube(text);
    expect(lut.domainMax).toEqual([0.5, 0.5, 0.5]);
    // Input 0.5 is the top of the domain → maps to grid point 1 → output (1,1,1)
    expect(sampleLut(lut, [0.5, 0.5, 0.5])).toEqual([1, 1, 1]);
  });

  it('parses a 1D LUT', () => {
    const text = ['LUT_1D_SIZE 2', '0 0 0', '1 0.5 0.25'].join('\n');
    const lut = parseCube(text);
    expect(lut.kind).toBe('1d');
    expect(lut.size).toBe(2);
    expect(sampleLut(lut, [1, 1, 1])).toEqual([1, 0.5, 0.25]);
  });

  it('rejects a wrong row count', () => {
    const text = ['LUT_3D_SIZE 3', '0 0 0', '1 1 1'].join('\n');
    expect(() => parseCube(text)).toThrow(LutError);
    expect(() => parseCube(text)).toThrow(/Expected 27 rows/);
  });

  it('rejects a missing size keyword', () => {
    expect(() => parseCube('0 0 0\n1 1 1\n')).toThrow(/Missing LUT_3D_SIZE or LUT_1D_SIZE/);
  });

  it('rejects non-numeric rows', () => {
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 x\n')).toThrow(LutError);
  });

  it('rejects an out-of-range grid size', () => {
    expect(() => parseCube('LUT_3D_SIZE 257\n')).toThrow(/exceeds maximum 256/);
  });
});

describe('parse3dl', () => {
  it('transposes blue-fastest rows into red-fastest order', () => {
    // Size 2, blue fastest, 10-bit values. A channel-swap LUT written in
    // .3dl order (input blue=1 → output red, input red=1 → output blue):
    //   row 0 = (r,g,b)=(0,0,0)   → out (0,0,0)
    //   row 1 = one step of BLUE  → out (1023,0,0)
    //   row 2 = one step of GREEN → out (0,1023,0)
    //   row 3 = blue+green        → out (1023,1023,0)
    //   row 4 = one step of RED   → out (0,0,1023)
    //   ... and so on
    const rows = [
      [0, 0, 0],
      [1023, 0, 0],
      [0, 1023, 0],
      [1023, 1023, 0],
      [0, 0, 1023],
      [1023, 0, 1023],
      [0, 1023, 1023],
      [1023, 1023, 1023],
    ];
    const text = rows.map((r) => r.join(' ')).join('\n');
    const lut = parse3dl(text);

    expect(lut.kind).toBe('3d');
    expect(lut.size).toBe(2);
    expect(lut.format).toBe('3dl');

    // In red-fastest memory order, index 1 is (r,g,b)=(1,0,0), which came from
    // the file's one-step-of-RED row — output (0,0,1023) → (0,0,1).
    expect(Array.from(lut.data.slice(3, 6))).toEqual([0, 0, 1]);
    // Index 4 is (r,g,b)=(0,0,1), the file's one-step-of-BLUE row — output
    // (1023,0,0) → (1,0,0). Had the transpose been skipped these would swap.
    expect(Array.from(lut.data.slice(12, 15))).toEqual([1, 0, 0]);

    // End-to-end channel swap: input red → output blue, input blue → output red.
    expect(sampleLut(lut, [1, 0, 0])).toEqual([0, 0, 1]);
    expect(sampleLut(lut, [0, 0, 1])).toEqual([1, 0, 0]);
  });

  it('reads the 3DMESH / Mesh header and normalises by output depth', () => {
    const header = ['3DMESH', 'Mesh 10 10'].join('\n');
    const rows = [
      [0, 0, 0],
      [1023, 0, 0],
      [0, 1023, 0],
      [1023, 1023, 0],
      [0, 0, 1023],
      [1023, 0, 1023],
      [0, 1023, 1023],
      [1023, 1023, 1023],
    ];
    const lut = parse3dl(header + '\n' + rows.map((r) => r.join(' ')).join('\n'));

    expect(lut.size).toBe(2);
    // Identity-ish LUT at 10-bit: max value normalises to 1.0
    expect(sampleLut(lut, [1, 1, 1])[0]).toBeCloseTo(1, 5);
  });

  it('infers the grid size from the shaper ramp length', () => {
    const ramp = '0 64 128 192 256 320 384 448 512 576 640 704 768 832 896 960 1023';
    const rows: string[] = [];
    for (let i = 0; i < 17 ** 3; i++) {
      const r = Math.floor(i / 289);
      const g = Math.floor(i / 17) % 17;
      const b = i % 17;
      rows.push(`${r * 60} ${g * 60} ${b * 60}`);
    }
    const lut = parse3dl([ramp, ...rows].join('\n'));
    expect(lut.size).toBe(17);
    expect(lut.data).toHaveLength(17 ** 3 * 3);
  });

  it('rejects a non-cube row count when no ramp is present', () => {
    const rows = Array.from({ length: 9 }, () => '0 0 0').join('\n');
    expect(() => parse3dl(rows)).toThrow(/not a perfect cube/);
  });
});

describe('parseLutText (format detection)', () => {
  it('dispatches on extension', () => {
    const cube = buildCube(2, (r, g, b) => [r, g, b]);
    expect(parseLutText(cube, 'grade.cube').format).toBe('cube');
    expect(parseLutText(cube, 'grade.CUBE').format).toBe('cube');

    const dl = ['0 0 0', '1 0 0', '0 1 0', '1 1 0', '0 0 1', '1 0 1', '0 1 1', '1 1 1'].join('\n');
    expect(parseLutText(dl, 'grade.3dl').format).toBe('3dl');
  });

  it('falls back to content sniffing with no filename', () => {
    const cube = buildCube(2, (r, g, b) => [r, g, b]);
    expect(parseLutText(cube).format).toBe('cube');
    const dl = '3DMESH\nMesh 10 10\n' + ['0 0 0', '1 0 0', '0 1 0', '1 1 0', '0 0 1', '1 0 1', '0 1 1', '1 1 1'].join('\n');
    expect(parseLutText(dl).format).toBe('3dl');
  });

  it('defaults the title to the filename', () => {
    const cube = buildCube(2, (r, g, b) => [r, g, b]);
    expect(parseLutText(cube, 'kodak_2383.cube').title).toBe('kodak_2383.cube');
  });

  it('rejects an unrecognised format', () => {
    expect(() => parseLutText('hello world')).toThrow(/Unrecognised LUT format/);
  });
});

describe('sampleLut', () => {
  it('is the identity for an identity LUT', () => {
    const lut = parseCube(buildCube(4, (r, g, b) => [r, g, b]));
    for (const c of [0, 0.25, 0.5, 0.75, 1]) {
      const out = sampleLut(lut, [c, c, c]);
      out.forEach((v) => expect(v).toBeCloseTo(c, 5));
    }
  });

  it('applies a channel swap exactly at grid points', () => {
    // Output = input with R and B swapped.
    const lut = parseCube(buildCube(3, (r, g, b) => [b, g, r]));
    expect(sampleLut(lut, [1, 0, 0])).toEqual([0, 0, 1]);
    expect(sampleLut(lut, [0, 0, 1])).toEqual([1, 0, 0]);
    expect(sampleLut(lut, [0, 1, 0])).toEqual([0, 1, 0]);
  });

  it('tetrahedral and trilinear agree on a linear LUT', () => {
    // Linear LUT: tetrahedral and trilinear are both exact.
    const lut = parseCube(buildCube(5, (r, g, b) => [r * 1.1, g * 0.9, b * 0.5]));
    for (const c of [0.13, 0.37, 0.61, 0.88]) {
      const tetra = sampleLut(lut, [c, c, c], 'tetrahedral');
      const tri = sampleLut(lut, [c, c, c], 'trilinear');
      tetra.forEach((v, i) => expect(v).toBeCloseTo(tri[i], 5));
    }
  });

  it('clamps out-of-range input instead of reading outside the cube', () => {
    const lut = parseCube(buildCube(4, (r, g, b) => [r, g, b]));
    const hi = sampleLut(lut, [2, 2, 2]);
    hi.forEach((v) => expect(v).toBeCloseTo(1, 5));
    const lo = sampleLut(lut, [-1, -1, -1]);
    lo.forEach((v) => expect(v).toBeCloseTo(0, 5));
  });
});

describe('3dl round-trip transpose', () => {
  it('round-trips a blue-fastest 3dl through sampleLut at grid and interior points', () => {
    // Size-2 3dl, blue-fastest, 10-bit. The rows, read in file order (b fastest):
    //   i=0 (r,g,b)=(0,0,0)   -> [0,0,0]
    //   i=1 (0,0,1)           -> [10,0,0]
    //   i=2 (0,1,0)           -> [0,10,0]
    //   i=3 (0,1,1)           -> [10,10,0]
    //   i=4 (1,0,0)           -> [0,0,10]
    //   i=5 (1,0,1)           -> [10,0,10]
    //   i=6 (1,1,0)           -> [0,10,10]
    //   i=7 (1,1,1)           -> [10,10,10]
    const rows = [
      [0, 0, 0],
      [1023, 0, 0],
      [0, 1023, 0],
      [1023, 1023, 0],
      [0, 0, 1023],
      [1023, 0, 1023],
      [0, 1023, 1023],
      [1023, 1023, 1023],
    ];
    const text = rows.map((r) => r.join(' ')).join('\n');
    const parsed = parse3dl(text);

    // Independent red-fastest transpose: cube index j = (b*size + g)*size + r,
    // file row for (r,g,b) is i = b*size*size + g*size + r.
    const expected = new Float32Array(8 * 3);
    for (let r = 0; r < 2; r++) {
      for (let g = 0; g < 2; g++) {
        for (let b = 0; b < 2; b++) {
          const i = r * 4 + g * 2 + b;
          const j = (b * 2 + g) * 2 + r;
          expected[j * 3] = rows[i][0] / 1023;
          expected[j * 3 + 1] = rows[i][1] / 1023;
          expected[j * 3 + 2] = rows[i][2] / 1023;
        }
      }
    }

    expect(parsed.kind).toBe('3d');
    expect(parsed.size).toBe(2);
    expect(parsed.format).toBe('3dl');
    expect(Array.from(parsed.data)).toEqual(Array.from(expected));

    // End-to-end: the transposed LUT must behave like the hand-built cube.
    const identity = parseCube(
      'TITLE "ref"\n' +
      'LUT_3D_SIZE 2\n' +
      '0 0 0\n' +
      '0 0 1\n' +
      '0 1 0\n' +
      '0 1 1\n' +
      '1 0 0\n' +
      '1 0 1\n' +
      '1 1 0\n' +
      '1 1 1\n',
    );
    const points: readonly [number, number, number][] = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 0, 1],
      [0.25, 0.5, 0.75],
      [1, 1, 1],
    ];
    for (const pt of points) {
      const a = sampleLut(parsed, pt, 'tetrahedral');
      const b = sampleLut(identity, pt, 'tetrahedral');
      a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 5), `point ${pt.join(',')}`);
    }
  });

  it('preserves the channel-swap grade end-to-end (red <-> blue)', () => {
    const rows = [
      [0, 0, 0],
      [1023, 0, 0],
      [0, 1023, 0],
      [1023, 1023, 0],
      [0, 0, 1023],
      [1023, 0, 1023],
      [0, 1023, 1023],
      [1023, 1023, 1023],
    ];
    const parsed = parse3dl(rows.map((r) => r.join(' ')).join('\n'));
    // input red -> output blue; input blue -> output red (the .3dl transpose is
    // correct only if this holds at every point, not just grid corners).
    expect(sampleLut(parsed, [1, 0, 0])).toEqual([0, 0, 1]);
    expect(sampleLut(parsed, [0, 0, 1])).toEqual([1, 0, 0]);
    expect(sampleLut(parsed, [1, 1, 0])).toEqual([0, 1, 1]);
    expect(sampleLut(parsed, [0.25, 0.25, 0.75])).toEqual([0.75, 0.25, 0.25]);
  });
});

describe('1D LUT path', () => {
  it('parses and samples a 1D cube LUT', () => {
    const text = 'LUT_1D_SIZE 4\n0 0 0\n0.33 0.33 0.33\n0.66 0.66 0.66\n1 1 1\n';
    const lut = parseCube(text);
    expect(lut.kind).toBe('1d');
    expect(lut.size).toBe(4);
    expect(lut.format).toBe('cube');
    expect(sampleLut(lut, [0, 0, 0])).toEqual([0, 0, 0]);
    expect(sampleLut(lut, [1, 1, 1])).toEqual([1, 1, 1]);
    const mid = sampleLut(lut, [0.5, 0.5, 0.5]);
    expect(mid[0]).toBeCloseTo(0.495, 2);
    expect(mid[1]).toBeCloseTo(0.495, 2);
    expect(mid[2]).toBeCloseTo(0.495, 2);
  });

  it('normalises a 1D LUT against DOMAIN_MIN/MAX', () => {
    const text = [
      'LUT_1D_SIZE 3',
      'DOMAIN_MIN 0.2 0.2 0.2',
      'DOMAIN_MAX 0.8 0.8 0.8',
      '0 0 0',
      '0.5 0.5 0.5',
      '1 1 1',
    ].join('\n');
    const lut = parseCube(text);
    expect(lut.domainMin).toEqual([0.2, 0.2, 0.2]);
    expect(lut.domainMax).toEqual([0.8, 0.8, 0.8]);
    // input 0.8 (top of domain) -> grid point 2 -> output 1.0
    expect(sampleLut(lut, [0.8, 0.8, 0.8])).toEqual([1, 1, 1]);
  });
});

describe('parseLutText format detection', () => {
  it('parses a .3dl file and defaults the title from the filename', () => {
    const rows = [
      [0, 0, 0],
      [1023, 0, 0],
      [0, 1023, 0],
      [1023, 1023, 0],
      [0, 0, 1023],
      [1023, 0, 1023],
      [0, 1023, 1023],
      [1023, 1023, 1023],
    ];
    const text = rows.map((r) => r.join(' ')).join('\n');
    const lut = parseLutText(text, 'grade.3dl');
    expect(lut.format).toBe('3dl');
    expect(lut.title).toBe('grade.3dl');
    expect(lut.kind).toBe('3d');
  });

  it('rejects a 1D-shaper + 3D-cube combined file on the .cube path', () => {
    const text = 'LUT_1D_SIZE 3\nLUT_3D_SIZE 2\n0 0 0\n';
    expect(() => parseLutText(text, 'mixed.cube')).toThrow(/not supported yet/);
  });
});
