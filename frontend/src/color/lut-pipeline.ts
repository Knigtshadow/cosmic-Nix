/**
 * Cosmic Nix — WebGL2 LUT pipeline
 *
 * Turns a parsed CubeLut (see `cube-lut.ts`) into a GPU resource:
 *   - `uploadLutTexture` — WebGL2 `TEXTURE_3D` upload (sampler3D path, the
 *     RTX 5050 / Chromium target per the KB: "WebGL 2: native sampler3D +
 *     texture(lut, vec3) → hardware trilinear. The recommended path").
 *   - `createLutProgram` — program that applies the LUT to a source texture
 *     with **tetrahedral** interpolation (the film-industry standard at 33³;
 *     hardware trilinear quantizes the fractional part and bands).
 *
 * Memory discipline (8 GB VRAM): the largest legal cube is 256³ × 3 floats
 * ≈ 6 MB of RGBA32F texels — trivial — but we still cap the texture to
 * `MAX_LUT_TEXTURE_SIZE` and free promptly on replace/dispose.
 */

import { CubeLut, LutError } from './cube-lut.ts';

/** Hard ceiling for the 3D texture; also the Adobe/FFmpeg practical max. */
export const MAX_LUT_TEXTURE_SIZE = 256;

export interface LutTexture {
  texture: WebGLTexture;
  size: number;
  kind: CubeLut['kind'];
  bytes: number;
}

/**
 * Upload a parsed LUT as a WebGL2 3D texture.
 * Returns null when the LUT is 1D (handled by `createLutProgram`'s 1D branch)
 * or when the context cannot take a texture of that size.
 */
export function uploadLutTexture(gl: WebGL2RenderingContext, lut: CubeLut): LutTexture | null {
  if (lut.kind !== '3d') return null;

  const maxTex = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) as number;
  if (lut.size > Math.min(MAX_LUT_TEXTURE_SIZE, maxTex)) {
    throw new LutError(
      `LUT size ${lut.size} exceeds this GPU's 3D texture limit ${Math.min(MAX_LUT_TEXTURE_SIZE, maxTex)}`,
    );
  }

  const texture = gl.createTexture();
  if (!texture) return null;

  gl.bindTexture(gl.TEXTURE_3D, texture);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

  // Pack RGB triplets into RGBA texels — RGB32F is not universally supported
  // as a sized internal format, RGBA32F is the safe portable choice.
  const texels = lut.size * lut.size * lut.size;
  const packed = new Float32Array(texels * 4);
  for (let i = 0; i < texels; i++) {
    packed[i * 4] = lut.data[i * 3];
    packed[i * 4 + 1] = lut.data[i * 3 + 1];
    packed[i * 4 + 2] = lut.data[i * 3 + 2];
    packed[i * 4 + 3] = 1.0;
  }

  gl.texImage3D(
    gl.TEXTURE_3D,
    0,
    gl.RGBA32F,
    lut.size,
    lut.size,
    lut.size,
    0,
    gl.RGBA,
    gl.FLOAT,
    packed,
  );

  gl.bindTexture(gl.TEXTURE_3D, null);

  return { texture, size: lut.size, kind: lut.kind, bytes: texels * 4 * 4 };
}

export function deleteLutTexture(gl: WebGL2RenderingContext, handle: LutTexture | null): void {
  if (handle) gl.deleteTexture(handle.texture);
}

/**
 * Tetrahedral LUT sampling — the reference from the KB
 * (`03-image-formats-and-luts.md` §4.2): 6 tetrahedra per cell, barycentric
 * weights, 4 texture fetches. Far fewer visible artifacts than hardware
 * trilinear at 33×33×33.
 */
const TETRAHEDRAL_GLSL = `
vec3 tetrahedralLut(sampler3D lut, int lutSize, vec3 rgb) {
  vec3 p = clamp(rgb, 0.0, 1.0) * float(lutSize - 1);
  vec3 fl = floor(p);
  vec3 f = p - fl;
  vec3 base = fl / float(lutSize);
  vec3 step = 1.0 / float(lutSize);

  vec4 n000 = texture(lut, base);
  vec4 n100 = texture(lut, base + vec3(step.x, 0.0, 0.0));
  vec4 n010 = texture(lut, base + vec3(0.0, step.y, 0.0));
  vec4 n001 = texture(lut, base + vec3(0.0, 0.0, step.z));
  vec4 n110 = texture(lut, base + vec3(step.x, step.y, 0.0));
  vec4 n101 = texture(lut, base + vec3(step.x, 0.0, step.z));
  vec4 n011 = texture(lut, base + vec3(0.0, step.y, step.z));
  vec4 n111 = texture(lut, base + step);

  vec4 w1, w2, w3, w4;
  if (f.x >= f.y) {
    if (f.y >= f.z) {            // x >= y >= z
      w1 = n000 * (1.0 - f.x);
      w2 = n100 * (f.x - f.y);
      w3 = n110 * (f.y - f.z);
      w4 = n111 * f.z;
    } else if (f.x >= f.z) {     // x >= z >= y
      w1 = n000 * (1.0 - f.x);
      w2 = n100 * (f.x - f.z);
      w3 = n101 * (f.z - f.y);
      w4 = n111 * f.y;
    } else {                     // z >= x >= y
      w1 = n000 * (1.0 - f.z);
      w2 = n001 * (f.z - f.x);
      w3 = n101 * (f.x - f.y);
      w4 = n111 * f.y;
    }
  } else {
    if (f.z >= f.y) {            // z >= y >= x
      w1 = n000 * (1.0 - f.z);
      w2 = n001 * (f.z - f.y);
      w3 = n011 * (f.y - f.x);
      w4 = n111 * f.x;
    } else if (f.z >= f.x) {     // y >= z >= x
      w1 = n000 * (1.0 - f.y);
      w2 = n010 * (f.y - f.z);
      w3 = n011 * (f.z - f.x);
      w4 = n111 * f.x;
    } else {                     // y >= x >= z
      w1 = n000 * (1.0 - f.y);
      w2 = n010 * (f.y - f.x);
      w3 = n110 * (f.x - f.z);
      w4 = n111 * f.z;
    }
  }
  return (w1 + w2 + w3 + w4).rgb;
}
`;

export const LUT_VERTEX_SHADER = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
uniform mat3 u_matrix;
out vec2 v_texCoord;

void main() {
  vec3 pos = u_matrix * vec3(a_position, 1.0);
  gl_Position = vec4(pos, 1.0);
  v_texCoord = a_texCoord;
}
`;

/**
 * Fragment shader: samples the source texture, applies the LUT (3D tetrahedral
 * or 1D ramp), mixes by `u_intensity`. Written as a self-contained effect so
 * it drops into the existing effect-chain vocabulary.
 */
export const LUT_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_source;
uniform sampler3D u_lut;
uniform sampler2D u_lut1d;
uniform int u_lutSize;
uniform int u_lutKind;   // 0 = 3D, 1 = 1D
uniform float u_intensity;
out vec4 outColor;

${TETRAHEDRAL_GLSL}

vec3 apply1d(sampler2D lut1d, vec3 rgb) {
  float n = float(u_lutSize - 1);
  return vec3(
    texture(lut1d, vec2(clamp(rgb.r, 0.0, 1.0), 0.5)).r,
    texture(lut1d, vec2(clamp(rgb.g, 0.0, 1.0), 0.5)).g,
    texture(lut1d, vec2(clamp(rgb.b, 0.0, 1.0), 0.5)).b
  );
}

void main() {
  vec4 src = texture(u_source, v_texCoord);
  vec3 graded = u_lutKind == 1
    ? apply1d(u_lut1d, src.rgb)
    : tetrahedralLut(u_lut, u_lutSize, src.rgb);
  vec3 rgb = mix(src.rgb, graded, u_intensity);
  outColor = vec4(rgb, src.a);
}
`;

export interface LutProgram {
  program: WebGLProgram;
  uniforms: {
    u_matrix: WebGLUniformLocation | null;
    u_source: WebGLUniformLocation | null;
    u_lut: WebGLUniformLocation | null;
    u_lut1d: WebGLUniformLocation | null;
    u_lutSize: WebGLUniformLocation | null;
    u_lutKind: WebGLUniformLocation | null;
    u_intensity: WebGLUniformLocation | null;
  };
}

function compile(gl: WebGL2RenderingContext, source: string, type: number): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('LUT shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createLutProgram(gl: WebGL2RenderingContext): LutProgram | null {
  const vs = compile(gl, LUT_VERTEX_SHADER, gl.VERTEX_SHADER);
  const fs = compile(gl, LUT_FRAGMENT_SHADER, gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('LUT program link error:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  return {
    program,
    uniforms: {
      u_matrix: gl.getUniformLocation(program, 'u_matrix'),
      u_source: gl.getUniformLocation(program, 'u_source'),
      u_lut: gl.getUniformLocation(program, 'u_lut'),
      u_lut1d: gl.getUniformLocation(program, 'u_lut1d'),
      u_lutSize: gl.getUniformLocation(program, 'u_lutSize'),
      u_lutKind: gl.getUniformLocation(program, 'u_lutKind'),
      u_intensity: gl.getUniformLocation(program, 'u_intensity'),
    },
  };
}
