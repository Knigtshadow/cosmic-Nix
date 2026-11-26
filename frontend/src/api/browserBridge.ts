/**
 * Browser Backend Bridge — populates `window.electronAPI` with HTTP-backed
 * handlers targeting Flask (`/api/bridge/*` -> ZeroMQ AI daemon / NVENC pipe / FFprobe / autosave)
 * whenever the UI runs in a standard web browser outside Electron.
 */
import { WebGL2EffectPipeline } from '@/engine/WebGL2EffectPipeline';

function uint8ToBase64(bytes: Uint8Array | Uint8ClampedArray): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json() as Promise<T>;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  return res.json() as Promise<T>;
}

export function installBrowserBackendBridge(): void {
  if (typeof window === 'undefined' || window.electronAPI) return;

  window.electronAPI = {
    platform: 'browser',
    versions: { electron: 'web', chrome: navigator.userAgent, node: 'flask-bridge' },

    async renderFrameNative(buffer, frameNumber = 0, options = {}) {
      return {
        status: 'error',
        nativeLoaded: false,
        backend: 'browser-webgl',
        frameNumber,
        width: options.width,
        height: options.height,
        buffer: buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer),
        message: 'Native C++ addon runs in desktop Electron mode; using browser WebGL compositor',
      };
    },

    async allocateSharedFrame(width = 1280, height = 720) {
      return new ArrayBuffer(Math.max(1, width) * Math.max(1, height) * 4);
    },

    async getEngineDeviceInfo() {
      const glInfo = WebGL2EffectPipeline.getRendererInfo();
      try {
        const res = await getJson<Record<string, any>>('/api/bridge/device-info');
        return {
          status: 'success' as const,
          nativeLoaded: Boolean(res.nativeLoaded),
          ...res,
          webglRenderer: glInfo.available ? glInfo.renderer : 'Unavailable',
        };
      } catch (err) {
        return {
          status: 'error' as const,
          nativeLoaded: false,
          backend: glInfo.available ? 'webgl2-gpu' : 'js-fallback',
          webglRenderer: glInfo.available ? glInfo.renderer : 'Unavailable',
          message: err instanceof Error ? err.message : String(err),
        };
      }
    },

    async readDir(dirPath?: string): Promise<ReadDirResponse> {
      try {
        return await postJson<ReadDirResponse>('/api/bridge/read-dir', { dirPath });
      } catch (err) {
        return {
          status: 'error',
          directory: dirPath || '',
          files: [],
          message: err instanceof Error ? err.message : String(err),
        };
      }
    },

    async readAudioFile(filePath: string) {
      return { status: 'error', message: `Direct disk audio read unavailable in browser (${filePath})` };
    },

    async openMediaOrProject() {
      return { status: 'canceled', files: [] };
    },

    async parseAepProject(filePath: string) {
      return { status: 'error', message: `Use file drop/upload in browser (${filePath})` };
    },

    async saveCnixProject(serializedJson: string, suggestedName = 'CosmicNix_Project.cnix') {
      try {
        const blob = new Blob([serializedJson], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = suggestedName.endsWith('.cnix') ? suggestedName : `${suggestedName}.cnix`;
        a.click();
        URL.revokeObjectURL(url);
        return { status: 'success', filePath: a.download };
      } catch (err) {
        return { status: 'error', message: err instanceof Error ? err.message : String(err) };
      }
    },

    async autosaveCnixProject(serializedJson: string, projectName?: string) {
      try {
        return await postJson('/api/bridge/autosave-cnix', { serializedJson, projectName });
      } catch (err) {
        return { status: 'error', message: err instanceof Error ? err.message : String(err) };
      }
    },

    async listCnixAutosaves() {
      try {
        return await getJson('/api/bridge/autosaves');
      } catch (err) {
        return { status: 'error', files: [], message: err instanceof Error ? err.message : String(err) };
      }
    },

    async probeMedia(filePath: string) {
      try {
        return await postJson('/api/bridge/probe-media', { filePath });
      } catch (err) {
        return { status: 'error', message: err instanceof Error ? err.message : String(err) };
      }
    },

    async getRenderCapabilities() {
      try {
        const raw = await getJson<Record<string, any>>('/api/render/capabilities');
        const nested = (raw.capabilities as Record<string, any>) || {};
        const codecs = raw.codecs || nested.codecs || {
          h264_nvenc: false,
          hevc_nvenc: false,
          av1_nvenc: false,
          libx264: Boolean(raw.available ?? nested.ffmpeg),
          prores_ks: Boolean(raw.available ?? nested.ffmpeg),
          png_seq: Boolean(raw.available ?? nested.ffmpeg),
        };
        return {
          available: Boolean(raw.available ?? nested.available ?? nested.ffmpeg),
          binary: (raw.binary || nested.binary || 'ffmpeg') as string,
          versionLine: (raw.versionLine || nested.versionLine || 'FFmpeg Backend Bridge') as string,
          cpu_threads: (raw.cpu_threads || nested.cpu_threads) as number | undefined,
          gpu: (raw.gpu || nested.gpu) as any,
          ae: raw.ae as any,
          codecs,
        };
      } catch {
        return {
          available: false,
          codecs: {
            h264_nvenc: false,
            hevc_nvenc: false,
            av1_nvenc: false,
            libx264: false,
            prores_ks: false,
            png_seq: false,
          },
        };
      }
    },

    async selectRenderOutput(codec = 'h264_nvenc', suggestedName = 'CosmicRender') {
      const safeStem = (suggestedName || 'CosmicRender').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48) || 'CosmicRender';
      const stamp = new Date().toISOString().replace(/[:.T-]/g, '').slice(0, 14);
      const ext = codec === 'prores_ks' ? 'mov' : codec === 'png_seq' ? 'png' : 'mp4';
      const filePath =
        codec === 'png_seq'
          ? `${safeStem}_${stamp}_%05d.png`
          : `${safeStem}_${stamp}.${ext}`;
      return { status: 'success', filePath };
    },

    async startRenderSession(config) {
      try {
        return await postJson('/api/bridge/render/start', {
          jobId: config.jobId,
          outputPath: config.outputPath,
          width: config.width,
          height: config.height,
          fps: config.fps,
          codec: config.codec,
          crf: config.crf,
          audioPath: config.audioPath,
        });
      } catch (err) {
        return { status: 'error', message: err instanceof Error ? err.message : String(err) };
      }
    },

    async pushRenderFrame(jobId, rawRgba) {
      try {
        const copy = new Uint8Array(rawRgba.byteLength);
        copy.set(new Uint8Array(rawRgba.buffer, rawRgba.byteOffset, rawRgba.byteLength));
        const res = await fetch(`/api/bridge/render/frame/${encodeURIComponent(jobId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: new Blob([copy.buffer]),
        });
        return (await res.json()) as { status: 'success' | 'error'; framesWritten?: number; message?: string };
      } catch (err) {
        return { status: 'error', message: err instanceof Error ? err.message : String(err) };
      }
    },

    async finishRenderSession(jobId) {
      try {
        return await postJson(`/api/bridge/render/finish/${encodeURIComponent(jobId)}`, {});
      } catch (err) {
        return { status: 'error', message: err instanceof Error ? err.message : String(err) };
      }
    },

    async cancelRenderSession(jobId) {
      try {
        await postJson(`/api/bridge/render/cancel/${encodeURIComponent(jobId)}`, {});
      } catch {
        // ignore cancel transport errors
      }
      return { status: 'canceled' };
    },

    async runAIDaemonTask(payload: AIDaemonTaskPayload): Promise<AIDaemonTaskResponse> {
      try {
        const body: Record<string, unknown> = { ...payload };
        if (payload.frameBuffer) {
          body.frameBase64 = uint8ToBase64(payload.frameBuffer);
          delete body.frameBuffer;
        }
        if (payload.frame2Buffer) {
          body.frame2Base64 = uint8ToBase64(payload.frame2Buffer);
          delete body.frame2Buffer;
        }
        const res = await postJson<AIDaemonTaskResponse & { frameBase64?: string }>(
          '/api/bridge/ai-daemon',
          body
        );
        if (res.frameBase64) {
          res.buffer = base64ToUint8(res.frameBase64);
          delete res.frameBase64;
        }
        return res;
      } catch (err) {
        return {
          status: 'error',
          task: payload.task,
          message: err instanceof Error ? err.message : String(err),
          mode: 'Fallback (Offline)',
          transport: 'http-bridge-error',
        };
      }
    },

    async getAppVersion() {
      return '1.0.0';
    },

    async openDevTools() {
      return { status: 'success' };
    },

    async restartEngine() {
      return { status: 'success', nativeLoaded: false, backend: 'webgl2-gpu' };
    },

    async getDiagnosticsReport() {
      const glInfo = WebGL2EffectPipeline.getRendererInfo();
      return {
        status: 'success',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        startupMs: Math.round(performance.now()),
        platform: 'browser',
        engine: {
          nativeLoaded: false,
          backend: glInfo.available ? 'webgl2-gpu' : 'js-fallback',
          webglRenderer: glInfo.available ? glInfo.renderer : 'Unavailable',
        },
      };
    },
  };
}
