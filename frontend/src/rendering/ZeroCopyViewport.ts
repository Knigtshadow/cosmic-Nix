/**
 * Zero-Copy WebGPU Viewport Presenter (Phase 2)
 *
 * Receives Electron `ImportedSharedTexture` frames (backed by Windows DXGI NT
 * handles / macOS IOSurface / Linux DMA-BUF), wraps them into a `VideoFrame`,
 * imports directly into WebGPU via `device.importExternalTexture()`, draws to
 * the `<canvas>`, and deterministically releases both `VideoFrame` and
 * `ImportedSharedTexture` immediately after GPU command submission.
 *
 * Includes a low-resolution Canvas2D CPU fallback for broken/headless GPU drivers.
 */

export interface ImportedSharedTextureHandle {
  getVideoFrame(): VideoFrame;
  release(): void;
}

export interface ZeroCopyViewportStats {
  mode: 'webgpu-zero-copy' | 'cpu-fallback';
  framesPresented: number;
  lastPresentMs: number;
  releasedCount: number;
}

const FULLSCREEN_WGSL = /* wgsl */ `
struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VSOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -3.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 3.0,  1.0)
  );
  var out: VSOut;
  let p = positions[idx];
  out.pos = vec4<f32>(p, 0.0, 1.0);
  out.uv = vec2<f32>((p.x + 1.0) * 0.5, (1.0 - p.y) * 0.5);
  return out;
}

@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var extTex: texture_external;

@fragment
fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  return textureSampleBaseClampToEdge(extTex, samp, uv);
}
`;

export class ZeroCopyViewport {
  private canvas: HTMLCanvasElement;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private device: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private gpuContext: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private pipeline: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private sampler: any = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private mode: 'webgpu-zero-copy' | 'cpu-fallback' = 'cpu-fallback';
  private framesPresented = 0;
  private releasedCount = 0;
  private lastPresentMs = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  async init(): Promise<'webgpu-zero-copy' | 'cpu-fallback'> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nav = navigator as any;
    if (nav && nav.gpu) {
      try {
        const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (adapter) {
          this.device = await adapter.requestDevice();
          this.gpuContext = this.canvas.getContext('webgpu');
          if (this.gpuContext) {
            const format = nav.gpu.getPreferredCanvasFormat();
            this.gpuContext.configure({
              device: this.device,
              format,
              alphaMode: 'premultiplied',
            });
            const module = this.device.createShaderModule({ code: FULLSCREEN_WGSL });
            this.pipeline = this.device.createRenderPipeline({
              layout: 'auto',
              vertex: { module, entryPoint: 'vs_main' },
              fragment: { module, entryPoint: 'fs_main', targets: [{ format }] },
              primitive: { topology: 'triangle-list' },
            });
            this.sampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
            this.mode = 'webgpu-zero-copy';
            return this.mode;
          }
        }
      } catch {
        // Fall through to deterministic low-res CPU fallback
      }
    }

    this.ctx2d = this.canvas.getContext('2d');
    this.mode = 'cpu-fallback';
    return this.mode;
  }

  /**
   * Presents an Electron ImportedSharedTexture zero-copy into WebGPU.
   * Guarantees deterministic `videoFrame.close()` + `imported.release()`.
   */
  presentSharedTexture(imported: ImportedSharedTextureHandle): boolean {
    const t0 = performance.now();
    let videoFrame: VideoFrame | null = null;
    try {
      if (this.mode !== 'webgpu-zero-copy' || !this.device || !this.gpuContext || !this.pipeline) {
        return false;
      }
      videoFrame = imported.getVideoFrame();
      const externalTexture = this.device.importExternalTexture({ source: videoFrame });
      const bindGroup = this.device.createBindGroup({
        layout: this.pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.sampler },
          { binding: 1, resource: externalTexture },
        ],
      });

      const encoder = this.device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: this.gpuContext.getCurrentTexture().createView(),
            clearValue: { r: 0.02, g: 0.024, b: 0.043, a: 1.0 },
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3, 1, 0, 0);
      pass.end();

      this.device.queue.submit([encoder.finish()]);
      this.framesPresented += 1;
      this.lastPresentMs = performance.now() - t0;
      return true;
    } finally {
      // Deterministic VRAM cleanup: ALWAYS close VideoFrame & release ImportedSharedTexture
      if (videoFrame) {
        try {
          videoFrame.close();
        } catch {
          // already closed
        }
      }
      try {
        imported.release();
        this.releasedCount += 1;
      } catch {
        // already released
      }
    }
  }

  /**
   * Low-res CPU fallback path for environments with broken/missing GPU drivers.
   */
  presentCpuFallback(rgba: Uint8Array, width: number, height: number): boolean {
    const t0 = performance.now();
    if (!this.ctx2d) {
      this.ctx2d = this.canvas.getContext('2d');
    }
    if (!this.ctx2d || !rgba || width <= 0 || height <= 0) return false;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const clamped = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, width * height * 4);
    const img = new ImageData(clamped, width, height);
    this.ctx2d.putImageData(img, 0, 0);
    this.framesPresented += 1;
    this.lastPresentMs = performance.now() - t0;
    return true;
  }

  getStats(): ZeroCopyViewportStats {
    return {
      mode: this.mode,
      framesPresented: this.framesPresented,
      lastPresentMs: Number(this.lastPresentMs.toFixed(3)),
      releasedCount: this.releasedCount,
    };
  }

  dispose(): void {
    try {
      this.device?.destroy?.();
    } catch {
      // ignore
    }
    this.device = null;
    this.gpuContext = null;
    this.pipeline = null;
    this.sampler = null;
  }
}
