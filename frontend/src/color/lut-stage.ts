/**
 * Cosmic Nix — Compositor LUT stage
 *
 * Applies a .cube/.3dl LUT to the compositor's output as a full-screen
 * post-process pass (input transform → grade → output transform is the
 * Resolve colour-pipeline shape from the architecture plan §3.4).
 *
 * The compositor renders its layers into an offscreen framebuffer, then this
 * stage draws that texture through the LUT program onto the canvas. Keeping
 * it as a separate pass (rather than per-layer) means one LUT textures the
 * whole frame and the layer loop stays untouched.
 *
 * VRAM budget (RTX 5050 8 GB): one extra RGBA8 framebuffer at canvas size plus
 * the LUT texture (≤6 MB at 256³). Both are released by `dispose()`.
 */

import { CubeLut } from './cube-lut.ts';
import {
  LutTexture,
  LutProgram,
  uploadLutTexture,
  deleteLutTexture,
  createLutProgram,
} from './lut-pipeline.ts';
import { createIdentityMatrix } from '../rendering/layer-quad.ts';

export interface LutStageOptions {
  /** Mix between ungraded and graded; 1 = full LUT. */
  intensity?: number;
}

export class LutStage {
  private gl: WebGL2RenderingContext;
  private program: LutProgram | null = null;
  private lutTexture: LutTexture | null = null;
  private lut1d: WebGLTexture | null = null;
  private framebuffer: WebGLFramebuffer | null = null;
  private colorTexture: WebGLTexture | null = null;
  private fbWidth = 0;
  private fbHeight = 0;
  private quadVAO: WebGLVertexArrayObject | null = null;
  private lut: CubeLut | null = null;
  private intensity: number;

  constructor(gl: WebGL2RenderingContext, options: LutStageOptions = {}) {
    this.gl = gl;
    this.intensity = options.intensity ?? 1;
    this.program = createLutProgram(gl);
    this.quadVAO = this.createQuad();
  }

  private createQuad(): WebGLVertexArrayObject | null {
    const gl = this.gl;
    const positions = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
    const texCoords = new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]);
    const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);

    const vao = gl.createVertexArray();
    if (!vao) return null;
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const texBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, texBuf);
    gl.bufferData(gl.ARRAY_BUFFER, texCoords, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return vao;
  }

  /** Load (or replace) the active LUT. Pass null to clear. */
  setLut(lut: CubeLut | null): void {
    const gl = this.gl;
    this.releaseLut();

    this.lut = lut;
    if (!lut) return;

    if (lut.kind === '3d') {
      this.lutTexture = uploadLutTexture(gl, lut);
    } else {
      this.lut1d = this.upload1d(lut);
    }
  }

  private upload1d(lut: CubeLut): WebGLTexture | null {
    const gl = this.gl;
    const texture = gl.createTexture();
    if (!texture) return null;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // A 1D ramp lives as an N×1 texture; R/G/B sampled from their own channel.
    // Pack RGB triplets into RGBA texels and pad to a multiple of 4 floats:
    // `gl.texImage2D` reads width*height*4 floats, but `lut.data` only holds
    // N*3. Without padding the call over-reads one float past the end of the
    // array (undefined bytes in the last texel's alpha).
    const packed = new Float32Array(lut.size * 4);
    packed.set(lut.data);
    packed[lut.size * 3] = 1.0;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, lut.size, 1, 0, gl.RGBA, gl.FLOAT, packed);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return texture;
  }

  private releaseLut(): void {
    if (this.lutTexture) deleteLutTexture(this.gl, this.lutTexture);
    this.lutTexture = null;
    if (this.lut1d) this.gl.deleteTexture(this.lut1d);
    this.lut1d = null;
  }

  setIntensity(intensity: number): void {
    this.intensity = Math.min(1, Math.max(0, intensity));
  }

  get activeLut(): CubeLut | null {
    return this.lut;
  }

  get isReady(): boolean {
    return this.program !== null && this.quadVAO !== null;
  }

  get hasLut(): boolean {
    return this.lut !== null && (this.lutTexture !== null || this.lut1d !== null);
  }

  /**
   * Render `sourceTexture` through the LUT onto the current framebuffer
   * (normally the canvas). Returns false when there is nothing to do.
   */
  apply(sourceTexture: WebGLTexture, width: number, height: number): boolean {
    const gl = this.gl;
    if (!this.program || !this.quadVAO || !this.hasLut) return false;

    gl.useProgram(this.program.program);
    gl.bindVertexArray(this.quadVAO);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform1i(this.program.uniforms.u_source, 0);

    if (this.lut?.kind === '3d' && this.lutTexture) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, this.lutTexture.texture);
      gl.uniform1i(this.program.uniforms.u_lut, 1);
      gl.uniform1i(this.program.uniforms.u_lutKind, 0);
    } else if (this.lut1d) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.lut1d);
      gl.uniform1i(this.program.uniforms.u_lut1d, 2);
      gl.uniform1i(this.program.uniforms.u_lutKind, 1);
    }

    gl.uniform1i(this.program.uniforms.u_lutSize, this.lut?.size ?? 2);
    gl.uniform1f(this.program.uniforms.u_intensity, this.intensity);
    gl.uniformMatrix3fv(this.program.uniforms.u_matrix, false, createIdentityMatrix());

    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    gl.enable(gl.BLEND);

    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (this.lutTexture) gl.bindTexture(gl.TEXTURE_3D, null);
    return true;
  }

  /**
   * Allocate (or resize) the offscreen target the compositor draws into
   * before the LUT pass. Returns the framebuffer, or null on failure.
   */
  ensureTarget(width: number, height: number): WebGLFramebuffer | null {
    const gl = this.gl;
    if (this.framebuffer && this.fbWidth === width && this.fbHeight === height) {
      return this.framebuffer;
    }
    this.releaseTarget();

    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) return null;

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
      return null;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.framebuffer = framebuffer;
    this.colorTexture = texture;
    this.fbWidth = width;
    this.fbHeight = height;
    return framebuffer;
  }

  get targetTexture(): WebGLTexture | null {
    return this.colorTexture;
  }

  private releaseTarget(): void {
    if (this.colorTexture) this.gl.deleteTexture(this.colorTexture);
    if (this.framebuffer) this.gl.deleteFramebuffer(this.framebuffer);
    this.colorTexture = null;
    this.framebuffer = null;
    this.fbWidth = 0;
    this.fbHeight = 0;
  }

  dispose(): void {
    this.releaseLut();
    this.releaseTarget();
    if (this.quadVAO) this.gl.deleteVertexArray(this.quadVAO);
    this.quadVAO = null;
    if (this.program) this.gl.deleteProgram(this.program.program);
    this.program = null;
    this.lut = null;
  }
}
