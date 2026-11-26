'use strict';

/**
 * 32-bit Linear Float Color Pipeline (OCIO-Compatible), Continuously Rasterized
 * Vector Shape Engine & OpenFX 1.5 GPU Effect Host Registry (Phase 4).
 */

// ---------------------------------------------------------------------------
// 1. OCIO-Compatible Linear 32-bit Float Color Transforms
// ---------------------------------------------------------------------------
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c) {
  const v = Math.max(0, c);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1.0 / 2.4) - 0.055;
}

// Rec.709 Linear -> ACEScg (AP1) 3x3 chromaticity matrix
const MAT_REC709_TO_ACESCG = [
  0.613097, 0.339523, 0.047379,
  0.070194, 0.916354, 0.013452,
  0.020616, 0.109570, 0.869815,
];

// ACEScg (AP1) -> Rec.709 Linear 3x3 inverse matrix
const MAT_ACESCG_TO_REC709 = [
  1.705051, -0.621792, -0.083259,
  -0.130256, 1.140805, -0.010548,
  -0.024003, -0.128969, 1.152972,
];

function applyColorMatrix3x3(rgb, m) {
  const [r, g, b] = rgb;
  return [
    m[0] * r + m[1] * g + m[2] * b,
    m[3] * r + m[4] * g + m[5] * b,
    m[6] * r + m[7] * g + m[8] * b,
  ];
}

// ---------------------------------------------------------------------------
// 2. Analytic Anti-Aliased Continuously Rasterized Vector Layer Engine
// ---------------------------------------------------------------------------
function rasterizeVectorLayer(width, height, params = {}) {
  const out = new Uint8Array(width * height * 4);
  const transform = params.transform || { position: [0, 0], scale: [1, 1], rotation: 0 };
  const tx = Number((transform.position && transform.position[0]) || 0);
  const ty = Number((transform.position && transform.position[1]) || 0);
  const sx = Math.max(1e-3, Number((transform.scale && transform.scale[0]) || 1));
  const sy = Math.max(1e-3, Number((transform.scale && transform.scale[1]) || 1));
  const shapes = Array.isArray(params.vectorShapes) && params.vectorShapes.length > 0
    ? params.vectorShapes
    : [{ type: 'circle', cx: width * 0.5, cy: height * 0.5, radius: Math.min(width, height) * 0.25, color: params.color || [0.55, 0.35, 0.98, 1.0] }];

  for (const shape of shapes) {
    const col = shape.color || params.color || [0.55, 0.35, 0.98, 1.0];
    const R = Math.round(Math.max(0, Math.min(1, col[0])) * 255);
    const G = Math.round(Math.max(0, Math.min(1, col[1])) * 255);
    const B = Math.round(Math.max(0, Math.min(1, col[2])) * 255);
    const A = Math.max(0, Math.min(1, col[3] ?? 1.0));

    const cx = (shape.cx ?? width * 0.5) + tx;
    const cy = (shape.cy ?? height * 0.5) + ty;

    if (shape.type === 'rect') {
      const hw = ((shape.width ?? width * 0.3) * 0.5) * sx;
      const hh = ((shape.height ?? height * 0.3) * 0.5) * sy;
      const x0 = Math.max(0, Math.floor(cx - hw - 1));
      const x1 = Math.min(width - 1, Math.ceil(cx + hw + 1));
      const y0 = Math.max(0, Math.floor(cy - hh - 1));
      const y1 = Math.min(height - 1, Math.ceil(cy + hh + 1));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = Math.abs(x - cx) - hw;
          const dy = Math.abs(y - cy) - hh;
          const dist = Math.max(dx, dy);
          const cov = Math.max(0, Math.min(1, 0.5 - dist)) * A;
          if (cov <= 0) continue;
          const i = (y * width + x) * 4;
          out[i] = R;
          out[i + 1] = G;
          out[i + 2] = B;
          out[i + 3] = Math.round(cov * 255);
        }
      }
    } else {
      const r = (shape.radius ?? Math.min(width, height) * 0.25) * ((sx + sy) * 0.5);
      const x0 = Math.max(0, Math.floor(cx - r - 2));
      const x1 = Math.min(width - 1, Math.ceil(cx + r + 2));
      const y0 = Math.max(0, Math.floor(cy - r - 2));
      const y1 = Math.min(height - 1, Math.ceil(cy + r + 2));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dist = Math.hypot(x - cx, y - cy) - r;
          const cov = Math.max(0, Math.min(1, 0.5 - dist)) * A;
          if (cov <= 0) continue;
          const i = (y * width + x) * 4;
          out[i] = R;
          out[i + 1] = G;
          out[i + 2] = B;
          out[i + 3] = Math.round(cov * 255);
        }
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 3. OpenFX 1.5 GPU Plugin Host Registry
// ---------------------------------------------------------------------------
const OPENFX_REGISTRY = [
  {
    pluginId: 'com.cosmic.ofx.gaussianBlur',
    apiVersion: '1.5',
    label: 'OFX Gaussian Blur (GPU)',
    nativeOp: 'gaussianBlur',
    supportsCuda: true,
    params: [{ name: 'radius', type: 'double', default: 4.0, min: 0, max: 128 }],
  },
  {
    pluginId: 'com.cosmic.ofx.glowBloom',
    apiVersion: '1.5',
    label: 'OFX Glow / Bloom (GPU)',
    nativeOp: 'glowBloom',
    supportsCuda: true,
    params: [
      { name: 'threshold', type: 'double', default: 0.75, min: 0, max: 2 },
      { name: 'intensity', type: 'double', default: 0.6, min: 0, max: 5 },
      { name: 'radius', type: 'double', default: 12.0, min: 1, max: 64 },
    ],
  },
  {
    pluginId: 'com.cosmic.ofx.chromaKey',
    apiVersion: '1.5',
    label: 'OFX Chroma Key (GPU)',
    nativeOp: 'chromaKey',
    supportsCuda: true,
    params: [
      { name: 'keyColor', type: 'rgba', default: [0, 1, 0, 1] },
      { name: 'tolerance', type: 'double', default: 0.25, min: 0, max: 1 },
    ],
  },
  {
    pluginId: 'com.cosmic.ofx.acesToneMap',
    apiVersion: '1.5',
    label: 'OFX ACES Film ToneMap (OCIO)',
    nativeOp: 'toneMapACES',
    supportsCuda: true,
    params: [{ name: 'exposureScale', type: 'double', default: 1.0, min: 0.1, max: 8.0 }],
  },
  {
    pluginId: 'com.cosmic.ofx.colorMatrix',
    apiVersion: '1.5',
    label: 'OFX 3x3 Color Matrix (OCIO)',
    nativeOp: 'colorMatrix3x3',
    supportsCuda: true,
    params: [{ name: 'matrix', type: 'mat3', default: MAT_REC709_TO_ACESCG }],
  },
];

function listOpenFXPlugins() {
  return OPENFX_REGISTRY.map((p) => ({ ...p }));
}

function compileOpenFXToNativeNode(effectTypeOrPluginId, params = {}) {
  const found = OPENFX_REGISTRY.find(
    (p) => p.pluginId === effectTypeOrPluginId || p.nativeOp === effectTypeOrPluginId
  );
  return {
    op: found ? found.nativeOp : effectTypeOrPluginId || 'exposureContrastSat',
    enabled: true,
    ...params,
  };
}

module.exports = {
  srgbToLinear,
  linearToSrgb,
  MAT_REC709_TO_ACESCG,
  MAT_ACESCG_TO_REC709,
  applyColorMatrix3x3,
  rasterizeVectorLayer,
  listOpenFXPlugins,
  compileOpenFXToNativeNode,
};
