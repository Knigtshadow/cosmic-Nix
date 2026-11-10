import {
  buildShaderProgram,
  getNodeColor,
  createProgram,
  type ShaderProgram,
} from './shader-pipeline';
import {
  CompositorLayer,
  RenderOptions,
  NodeType,
} from './types';
import { createQuadGeometry, createViewMatrix, multiplyMat3, createTranslationMatrix, createScaleMatrix, createRotationMatrix, createIdentityMatrix } from './layer-quad.ts';
import { renderLayerToTexture } from './effects/effect-chain.ts';
import { LutStage } from '../color/lut-stage.ts';
import type { CubeLut } from '../color/cube-lut.ts';

const GL_FALLBACK_ERROR = 'WebGL2 not available — compositor running in CPU fallback mode';

export type { CompositorLayer, RenderOptions, NodeType } from './types';

export class Compositor {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private quadVAO: WebGLVertexArrayObject | null = null;
  private layers: Map<string, CompositorLayer> = new Map();
  private renderableTextures: Map<string, { texture: WebGLTexture; width: number; height: number }> = new Map();
  private shaderPrograms: Map<string, ShaderProgram> = new Map();
  private lutStage: LutStage | null = null;
  private animFrameId: number | null = null;
  private isInitialized = false;
  private fallbackMode = false;
  private onRenderCallback: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  initialize(): boolean {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      console.warn(GL_FALLBACK_ERROR);
      this.fallbackMode = true;
      this.isInitialized = true;
      return false;
    }

    if (gl.getSupportedExtensions().indexOf('EXT_color_buffer_float') === -1 &&
        gl.getParameter(gl.RED_BITS) < 8) {
      // Basic capability check passed
    }

    this.gl = gl;

    // Set viewport to canvas size
    this.resize();

    // Create shared quad geometry
    this.quadVAO = createQuadGeometry(gl);

    // Pre-compile shader programs for each effect type
    // Base shader
    {
      const vs = `#version 300 es
           in vec2 a_position;
           in vec2 a_texCoord;
           uniform mat3 u_matrix;
           out vec2 v_texCoord;
           void main() {
             vec3 pos = u_matrix * vec3(a_position, 1.0);
             gl_Position = vec4(pos, 1.0);
             v_texCoord = a_texCoord;
           }`;
      const fs = `#version 300 es
           precision highp float;
           in vec2 v_texCoord;
           uniform vec4 u_color;
           uniform float u_opacity;
           out vec4 outColor;
           void main() {
             outColor = vec4(u_color.rgb, u_color.a * u_opacity);
           }`;
      const glProgram = createProgram(this.gl!, vs, fs);
      if (glProgram) {
        const u_matrix = this.gl!.getUniformLocation(glProgram, 'u_matrix');
        const u_color = this.gl!.getUniformLocation(glProgram, 'u_color');
        const u_opacity = this.gl!.getUniformLocation(glProgram, 'u_opacity');
        const a_position = this.gl!.getAttribLocation(glProgram, 'a_position');
        const a_texCoord = this.gl!.getAttribLocation(glProgram, 'a_texCoord');
        this.shaderPrograms.set('base', {
          program: glProgram,
          uniformLocations: { 'u_matrix': u_matrix, 'u_color': u_color, 'u_opacity': u_opacity },
          attribLocations: { a_position, a_texCoord },
        });
      }
    }

    // Effect shaders
    const effectNames = ['blur', 'colorGrade', 'glow', 'desaturate', 'sepia', 'invert', 'vignette'];
    effectNames.forEach((effect) => {
      const p = buildShaderProgram(this.gl!, effect);
      if (p) this.shaderPrograms.set(effect, p);
    });

    // Output colour pipeline: .cube/.3dl LUT applied to the composited frame
    this.lutStage = new LutStage(this.gl!);

    this.isInitialized = true;
    return true;
  }

  /** Apply a parsed LUT to the composited output. Pass null to clear. */
  setLut(lut: CubeLut | null): void {
    if (!this.gl || !this.lutStage) return;
    this.lutStage.setLut(lut);
  }

  /** Mix between ungraded and graded output, 0..1. */
  setLutIntensity(intensity: number): void {
    this.lutStage?.setIntensity(intensity);
  }

  get lutEnabled(): boolean {
    return this.lutStage?.hasLut ?? false;
  }

  private resize(): void {
    if (!this.gl) return;
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth * dpr;
    const h = this.canvas.clientHeight * dpr;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }
  }

  registerLayer(layer: CompositorLayer): void {
    this.layers.set(layer.id, layer);
    this.prerenderLayer(layer);
  }

  unregisterLayer(layerId: string): void {
    this.layers.delete(layerId);
    const tex = this.renderableTextures.get(layerId);
    if (tex && this.gl) {
      this.gl.deleteTexture(tex.texture);
    }
    this.renderableTextures.delete(layerId);
  }

  updateLayer(layerId: string, updates: Partial<CompositorLayer>): void {
    const existing = this.layers.get(layerId);
    if (!existing) return;
    const updated = { ...existing, ...updates };
    this.layers.set(layerId, updated);
    this.prerenderLayer(updated);
  }

  private prerenderLayer(layer: CompositorLayer): void {
    if (!this.gl || this.fallbackMode) return;

    const texData = renderLayerToTexture(this.gl, layer, Math.max(1, Math.round(layer.width)), Math.max(1, Math.round(layer.height)));
    if (!texData) return;

    // Delete old texture if present
    const old = this.renderableTextures.get(layer.id);
    if (old) {
      this.gl.deleteTexture(old.texture);
    }

    this.renderableTextures.set(layer.id, texData);
  }

  setRenderCallback(callback: () => void): void {
    this.onRenderCallback = callback;
  }

  startRenderLoop(): void {
    if (this.animFrameId !== null) return;
    const loop = () => {
      this.renderFrame();
      this.animFrameId = requestAnimationFrame(loop);
    };
    this.animFrameId = requestAnimationFrame(loop);
  }

  stopRenderLoop(): void {
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  renderFrame(): void {
    if (!this.gl || this.fallbackMode) {
      if (this.onRenderCallback) this.onRenderCallback();
      return;
    }

    this.resize();

    const w = this.canvas.width;
    const h = this.canvas.height;

    // With a LUT active, layers composite into an offscreen target and the
    // LUT pass reads that texture onto the canvas (one grade per frame).
    let target: WebGLFramebuffer | null = null;
    if (this.lutStage?.hasLut) {
      target = this.lutStage.ensureTarget(w, h);
      if (target) this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, target);
    }

    // Clear to transparent black
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);

    this.drawLayers(w, h);

    if (target && this.lutStage) {
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
      const sourceTexture = this.lutStage.targetTexture;
      if (sourceTexture) this.lutStage.apply(sourceTexture, w, h);
    }
  }

  private drawLayers(w: number, h: number): void {
    if (!this.gl) return;

    // Sort layers by Y position (painter's algorithm — higher Y = further back)
    const sorted = Array.from(this.layers.values()).sort((a, b) => a.y - b.y);

    // View matrix: centers content, applies pan/zoom
    const viewMatrix = createViewMatrix(
      0, 0, 1, w, h
    );

    // We render in content space directly — pan/zoom handled by CSS transform on canvas
    // So viewMatrix is identity for now; the canvas CSS transform handles pan/zoom

    sorted.forEach((layer) => {
      if (!layer.visible || layer.opacity <= 0) return;

      const texData = this.renderableTextures.get(layer.id);
      if (!texData) return;

      const baseProgram = this.shaderPrograms.get('base');
      if (!baseProgram) return;

      const prog = this.shaderPrograms.get('base')!;

      this.gl.useProgram(prog.program);

      // Set uniforms
      const u_matrixLoc = prog.uniformLocations['u_matrix'];
      const u_colorLoc = prog.uniformLocations['u_color'];
      const u_opacityLoc = prog.uniformLocations['u_opacity'];

      // Build model matrix: translate to position, scale, rotate
      let modelMatrix = createIdentityMatrix();
      modelMatrix = multiplyMat3(modelMatrix, createTranslationMatrix(layer.x + layer.width / 2, layer.y + layer.height / 2));
      modelMatrix = multiplyMat3(modelMatrix, createScaleMatrix(layer.width / 2, layer.height / 2));
      if (layer.rotation) {
        modelMatrix = multiplyMat3(modelMatrix, createRotationMatrix(layer.rotation));
      }
      modelMatrix = multiplyMat3(modelMatrix, createScaleMatrix(2, 2)); // Quad is -0.5..0.5, need to scale to full size
      modelMatrix = multiplyMat3(modelMatrix, createTranslationMatrix(-layer.width / 2, -layer.height / 2));

      // Actually simpler: just translate and scale the quad
      modelMatrix = createIdentityMatrix();
      modelMatrix = multiplyMat3(modelMatrix, createTranslationMatrix(layer.x + layer.width / 2, layer.y + layer.height / 2));
      modelMatrix = multiplyMat3(modelMatrix, createScaleMatrix(layer.width / 2, layer.height / 2));

      this.gl.uniformMatrix3fv(u_matrixLoc, false, modelMatrix);

      const color = getNodeColor(layer.type);
      this.gl.uniform4f(u_colorLoc, color[0], color[1], color[2], 1.0);
      this.gl.uniform1f(u_opacityLoc, layer.opacity);

      // Bind texture if available
      if (texData.texture) {
        this.gl.activeTexture(this.gl.TEXTURE0);
        this.gl.bindTexture(this.gl.TEXTURE_2D, texData.texture);
      }

      this.gl.bindVertexArray(this.quadVAO);
      this.gl.drawElements(this.gl.TRIANGLES, 6, this.gl.UNSIGNED_SHORT, 0);
      this.gl.bindVertexArray(null);
    });
  }

  getLayer(id: string): CompositorLayer | undefined {
    return this.layers.get(id);
  }

  destroy(): void {
    this.stopRenderLoop();
    if (this.gl) {
      this.renderableTextures.forEach((tex) => this.gl.deleteTexture(tex.texture));
      this.shaderPrograms.forEach((prog) => this.gl.deleteProgram(prog.program));
      if (this.quadVAO) this.gl.deleteVertexArray(this.quadVAO);
    }
    this.lutStage?.dispose();
    this.lutStage = null;
    this.layers.clear();
    this.renderableTextures.clear();
    this.shaderPrograms.clear();
    this.isInitialized = false;
  }

  get isWebGLAvailable(): boolean {
    return this.gl !== null && !this.fallbackMode;
  }
}

function getEffectFragment(effect: string): string {
  switch (effect) {
    case 'blur':
      return `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform float u_blurSize;
out vec4 outColor;
void main() {
  vec3 col = u_color.rgb;
  float blur = max(u_blurSize, 0.5);
  vec4 accum = vec4(0.0);
  float total = 0.0;
  for (float x = -2.0; x <= 2.0; x += 1.0) {
    for (float y = -2.0; y <= 2.0; y += 1.0) {
      float w = exp(-(x*x + y*y) / (2.0 * blur * blur));
      accum += vec4(col, u_color.a * u_opacity) * w;
      total += w;
    }
  }
  outColor = accum / total;
}`;
    case 'colorGrade':
      return `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform vec3 u_lift;
uniform vec3 u_gamma;
uniform vec3 u_gain;
out vec4 outColor;
void main() {
  vec3 col = u_color.rgb;
  col = (col + u_lift) * u_gain;
  col = pow(max(col, 0.0001), vec3(1.0) / u_gamma);
  col = clamp(col, 0.0, 1.0);
  outColor = vec4(col, u_color.a * u_opacity);
}`;
    case 'glow':
      return `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform float u_glowIntensity;
out vec4 outColor;
void main() {
  vec3 col = u_color.rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float glow = lum * u_glowIntensity;
  vec3 glowColor = col * glow * 0.5;
  outColor = vec4(col + glowColor, u_color.a * u_opacity);
}`;
    case 'desaturate':
      return `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform float u_amount;
out vec4 outColor;
void main() {
  vec3 col = u_color.rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(lum), clamp(u_amount, 0.0, 1.0));
  outColor = vec4(col, u_color.a * u_opacity);
}`;
    case 'sepia':
      return `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
out vec4 outColor;
void main() {
  vec3 col = u_color.rgb;
  float r = dot(col, vec3(0.393, 0.769, 0.189));
  float g = dot(col, vec3(0.349, 0.686, 0.168));
  float b = dot(col, vec3(0.272, 0.534, 0.131));
  outColor = vec4(r, g, b, u_color.a * u_opacity);
}`;
    case 'invert':
      return `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
out vec4 outColor;
void main() {
  outColor = vec4(1.0 - u_color.rgb, u_color.a * u_opacity);
}`;
    case 'vignette':
      return `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
uniform float u_strength;
out vec4 outColor;
void main() {
  vec2 center = v_texCoord - 0.5;
  float dist = length(center) * 1.414;
  float vignette = 1.0 - dist * u_strength * 2.0;
  vignette = clamp(vignette, 0.0, 1.0);
  outColor = vec4(u_color.rgb * vignette, u_color.a * u_opacity);
}`;
    default:
      return `#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform vec4 u_color;
uniform float u_opacity;
out vec4 outColor;
void main() {
  outColor = vec4(u_color.rgb, u_color.a * u_opacity);
}`;
  }
}
