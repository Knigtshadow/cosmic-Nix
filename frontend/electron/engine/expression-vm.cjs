'use strict';

/**
 * Sandboxed Expression VM with After Effects Array-Math Pre-Processing (Phase 4)
 *
 * Evaluates user expressions inside a locked-down VM context (no `require`,
 * no `process`, no `fs`, 25ms execution timeout) with AE vector math operators
 * (`[a, b] + [c, d]`, `value * 2`), `wiggle()`, `linear()`, `ease()`, `clamp()`.
 */

const vm = require('vm');

function vecOp(a, b, fn) {
  const aArr = Array.isArray(a);
  const bArr = Array.isArray(b);
  if (aArr && bArr) {
    const len = Math.max(a.length, b.length);
    const out = new Array(len);
    for (let i = 0; i < len; i++) out[i] = fn(Number(a[i] || 0), Number(b[i] || 0));
    return out;
  }
  if (aArr) return a.map((x) => fn(Number(x || 0), Number(b || 0)));
  if (bArr) return b.map((y) => fn(Number(a || 0), Number(y || 0)));
  return fn(a, b);
}

const _add = (a, b) => (typeof a === 'string' || typeof b === 'string' ? a + b : vecOp(a, b, (x, y) => x + y));
const _sub = (a, b) => vecOp(a, b, (x, y) => x - y);
const _mul = (a, b) => vecOp(a, b, (x, y) => x * y);
const _div = (a, b) => vecOp(a, b, (x, y) => (y === 0 ? 0 : x / y));

/**
 * Lightweight AE Array-Math Pre-Processor:
 * Rewrites binary array-literal or `value` vector arithmetic like:
 *   `value + [10, 20]` -> `_add(value, [10, 20])`
 *   `[1, 2] * 3`       -> `_mul([1, 2], 3)`
 */
function preprocessArrayMath(source) {
  let code = String(source || '').trim();
  const atom = String.raw`(\[[^\[\]]+\]|value|\d+(?:\.\d+)?)`;
  const patterns = [
    [new RegExp(`${atom}\\s*\\*\\s*${atom}`, 'g'), '_mul($1, $2)'],
    [new RegExp(`${atom}\\s*\\/\\s*${atom}`, 'g'), '_div($1, $2)'],
    [new RegExp(`${atom}\\s*\\+\\s*${atom}`, 'g'), '_add($1, $2)'],
    [new RegExp(`${atom}\\s*-\\s*${atom}`, 'g'), '_sub($1, $2)'],
  ];
  for (let pass = 0; pass < 2; pass++) {
    for (const [re, rep] of patterns) {
      code = code.replace(re, (m, lhs, rhs) => {
        if (lhs.startsWith('[') || rhs.startsWith('[') || lhs === 'value' || rhs === 'value') {
          return rep.replace('$1', lhs).replace('$2', rhs);
        }
        return m;
      });
    }
  }
  return code;
}

function deterministicNoise1D(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return (s - Math.floor(s)) * 2 - 1;
  };
  return hash(i) * (1 - u) + hash(i + 1) * u;
}

function evaluateExpression(source, context = {}) {
  const time = Number(context.time) || 0;
  const fps = Number(context.fps) || 30;
  const frame = context.frame !== undefined ? Number(context.frame) : Math.round(time * fps);
  const value = context.value !== undefined ? context.value : 0;

  const wiggle = (freq = 1, amp = 10, octaves = 1, ampMult = 0.5, t = time) => {
    const sampleChannel = (seedOffset) => {
      let sum = 0;
      let a = amp;
      let f = freq;
      for (let o = 0; o < Math.max(1, Math.min(8, Math.floor(octaves))); o++) {
        sum += deterministicNoise1D(t * f + seedOffset * 19.37 + o * 7.13) * a;
        f *= 2;
        a *= ampMult;
      }
      return sum;
    };
    if (Array.isArray(value)) {
      return value.map((v, idx) => Number(v || 0) + sampleChannel(idx + 1));
    }
    return Number(value || 0) + sampleChannel(1);
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const linear = (t, tMin, tMax, v1, v2) => {
    const u = clamp((t - tMin) / Math.max(1e-6, tMax - tMin), 0, 1);
    return _add(v1, _mul(_sub(v2, v1), u));
  };
  const ease = (t, tMin, tMax, v1, v2) => {
    const u = clamp((t - tMin) / Math.max(1e-6, tMax - tMin), 0, 1);
    const s = u * u * (3 - 2 * u);
    return _add(v1, _mul(_sub(v2, v1), s));
  };
  const length = (a, b) => {
    const diff = b !== undefined ? _sub(a, b) : a;
    if (!Array.isArray(diff)) return Math.abs(Number(diff) || 0);
    return Math.sqrt(diff.reduce((acc, x) => acc + x * x, 0));
  };

  const sandbox = Object.create(null);
  Object.assign(sandbox, {
    Math,
    time,
    frame,
    fps,
    value,
    wiggle,
    clamp,
    linear,
    ease,
    length,
    degreesToRadians: (d) => (d * Math.PI) / 180,
    radiansToDegrees: (r) => (r * 180) / Math.PI,
    _add,
    _sub,
    _mul,
    _div,
  });

  try {
    const transformed = preprocessArrayMath(source);
    const result = vm.runInNewContext(transformed, sandbox, { timeout: 25 });
    return { ok: true, value: result, transformed };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err), value };
  }
}

module.exports = {
  preprocessArrayMath,
  evaluateExpression,
};
