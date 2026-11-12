import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { useStudioStore } from '@/store/useStudioStore';
import { CompositorEngine } from '@/engine/CompositorEngine';
import { DAGScheduler } from '@/engine/DAGScheduler';

export function formatSmpteTimecode(frame: number, fps = 30): string {
  const safeFps = Math.max(1, Math.round(fps));
  const safeFrame = Math.max(0, Math.floor(frame));
  const ff = safeFrame % safeFps;
  const totalSeconds = Math.floor(safeFrame / safeFps);
  const ss = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mm = totalMinutes % 60;
  const hh = Math.floor(totalMinutes / 60);

  return [
    String(hh).padStart(2, '0'),
    String(mm).padStart(2, '0'),
    String(ss).padStart(2, '0'),
    String(ff).padStart(2, '0'),
  ].join(':');
}

export const PreviewCanvas: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const textureRef = useRef<THREE.CanvasTexture | null>(null);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);

  const isEvaluatingRef = useRef(false);
  const pendingEvaluationRef = useRef(false);
  const latestFrameRef = useRef(0);

  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  const isPlaying = usePlayheadStore((s) => s.isPlaying);
  const fps = usePlayheadStore((s) => s.fps);
  const totalFrames = usePlayheadStore((s) => s.totalFrames);
  const togglePlay = usePlayheadStore((s) => s.togglePlay);
  const stepBackward = usePlayheadStore((s) => s.stepBackward);
  const stepForward = usePlayheadStore((s) => s.stepForward);
  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);

  const clips = useStudioStore((s) => s.clips);
  const tracks = useStudioStore((s) => s.tracks);
  const composition = useStudioStore((s) => s.composition);
  const nodeParams = useStudioStore((s) => s.nodeParams);
  const telemetry = useStudioStore((s) => s.telemetry);
  const targetAspectRef = useRef<number>(16 / 9);
  const updateAspectFitRef = useRef<(() => void) | null>(null);

  targetAspectRef.current =
    Math.max(1, composition.width) / Math.max(1, composition.height);

  latestFrameRef.current = currentFrame;

  // Initialize Three.js Orthographic Compositor Plane
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth || 640);
    const height = Math.max(180, container.clientHeight || 360);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090d14);
    sceneRef.current = scene;

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 1;
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    rendererRef.current = renderer;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const placeholderCanvas = document.createElement('canvas');
    placeholderCanvas.width = 640;
    placeholderCanvas.height = 360;
    const texture = new THREE.CanvasTexture(placeholderCanvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    textureRef.current = texture;

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.MeshBasicMaterial({ map: texture });
    const quad = new THREE.Mesh(geometry, material);
    scene.add(quad);

    renderer.render(scene, camera);

    const updateAspectFit = () => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const cw = Math.max(1, container.clientWidth);
      const ch = Math.max(1, container.clientHeight);
      rendererRef.current.setSize(cw, ch);

      const targetAspect = targetAspectRef.current;
      const viewAspect = cw / ch;
      if (viewAspect > targetAspect) {
        const scaleX = viewAspect / targetAspect;
        cameraRef.current.left = -scaleX;
        cameraRef.current.right = scaleX;
        cameraRef.current.top = 1;
        cameraRef.current.bottom = -1;
      } else {
        const scaleY = targetAspect / viewAspect;
        cameraRef.current.left = -1;
        cameraRef.current.right = 1;
        cameraRef.current.top = scaleY;
        cameraRef.current.bottom = -scaleY;
      }
      cameraRef.current.updateProjectionMatrix();
      if (sceneRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };
    updateAspectFitRef.current = updateAspectFit;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    const handleContextRestored = () => {
      if (textureRef.current) {
        textureRef.current.needsUpdate = true;
      }
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    updateAspectFit();
    const resizeObserver = new ResizeObserver(updateAspectFit);
    resizeObserver.observe(container);

    return () => {
      updateAspectFitRef.current = null;
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      if (bitmapRef.current && !DAGScheduler.ownsBitmap(bitmapRef.current)) {
        bitmapRef.current.close();
      }
      bitmapRef.current = null;
      geometry.dispose();
      material.dispose();
      texture.dispose();
      renderer.dispose();
      rendererRef.current = null;
      textureRef.current = null;
    };
  }, []);

  // Single-flight frame evaluation loop bound to CompositorEngine, DAGScheduler & SharedArrayBuffer pool
  useEffect(() => {
    let cancelled = false;

    const pumpCompositor = async () => {
      if (isEvaluatingRef.current) {
        pendingEvaluationRef.current = true;
        return;
      }
      isEvaluatingRef.current = true;

      try {
        do {
          pendingEvaluationRef.current = false;
          const targetFrame = latestFrameRef.current;
          const state = useStudioStore.getState();
          const result = await CompositorEngine.evaluateFrame(
            targetFrame,
            state.clips,
            state.nodeParams,
            state.composition.width,
            state.composition.height
          );

          if (cancelled) {
            if (!DAGScheduler.ownsBitmap(result.bitmap)) {
              result.bitmap.close();
            }
            break;
          }

          if (
            bitmapRef.current &&
            bitmapRef.current !== result.bitmap &&
            !DAGScheduler.ownsBitmap(bitmapRef.current)
          ) {
            bitmapRef.current.close();
          }
          bitmapRef.current = result.bitmap;

          if (textureRef.current && rendererRef.current && sceneRef.current && cameraRef.current) {
            textureRef.current.image = result.bitmap as unknown as HTMLCanvasElement;
            textureRef.current.needsUpdate = true;
            rendererRef.current.render(sceneRef.current, cameraRef.current);
          }
        } while (pendingEvaluationRef.current && !cancelled);
      } finally {
        isEvaluatingRef.current = false;
      }
    };

    void pumpCompositor();

    return () => {
      cancelled = true;
    };
  }, [currentFrame, clips, tracks, composition.width, composition.height, nodeParams]);

  useEffect(() => {
    updateAspectFitRef.current?.();
  }, [composition.width, composition.height]);

  const smpte = formatSmpteTimecode(currentFrame, fps);
  const sabActive = telemetry.sharedMemoryActive ?? (typeof SharedArrayBuffer !== 'undefined');

  return (
    <main className="h-full w-full bg-[#121922] flex flex-col select-none overflow-hidden">
      {/* Top Telemetry Bar (diagnostic HUD) */}
      <div className="min-h-11 px-3 py-1.5 border-b border-[#1f2937] bg-[#0f151d] flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold tracking-wide uppercase text-gray-200 whitespace-nowrap">
            Program Monitor
          </span>
          <span className="text-xs font-mono font-medium px-2.5 py-1 rounded bg-[#182230] text-cyan-300 border border-[#263447] whitespace-nowrap">
            {telemetry.width}×{telemetry.height} @ {fps}fps
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5 font-mono text-xs font-medium">
          {/* AI Status Badge */}
          {telemetry.aiActive && (
            <span
              className={`px-2.5 py-1 rounded border flex items-center gap-1 whitespace-nowrap ${
                telemetry.aiOffline
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              }`}
              title={
                telemetry.aiOffline
                  ? 'AI Engine Offline / Daemon Unreachable'
                  : `AI Engine Active: ${telemetry.aiMode || 'ENABLED'} • Latency ${(telemetry.aiLatencyMs ?? 0).toFixed(1)} ms`
              }
            >
              <span>
                {telemetry.aiOffline
                  ? 'AI: OFFLINE'
                  : `AI: ${telemetry.aiMode || 'ACTIVE'} • ${(telemetry.aiLatencyMs ?? 0).toFixed(1)} ms`}
              </span>
            </span>
          )}

          <span
            className={`px-2.5 py-1 rounded border flex items-center gap-1 whitespace-nowrap ${
              telemetry.cacheHit
                ? 'bg-purple-500/15 border-purple-400/40 text-purple-300'
                : 'bg-[#182230] border-[#263447] text-gray-300'
            }`}
            title="DAG LRU Frame Cache (Max 60 Frames)"
          >
            <span>
              DAG {telemetry.cacheHit ? 'HIT' : 'EVAL'} ({telemetry.cacheSize ?? 0}/60)
            </span>
          </span>

          <span
            className={`px-2.5 py-1 rounded border flex items-center gap-1 whitespace-nowrap ${
              sabActive
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
            title="Zero-Copy SharedArrayBuffer Pipeline Status"
          >
            <span>{sabActive ? '● SAB ZERO-COPY' : '○ ARRAYBUFFER'}</span>
          </span>

          <span className="px-2.5 py-1 rounded bg-[#182230] border border-[#263447] text-cyan-300 flex items-center gap-1 whitespace-nowrap">
            <span>
              {telemetry.backend} • {telemetry.latencyMs.toFixed(1)} ms
            </span>
          </span>
        </div>
      </div>

      {/* Three.js Viewport Surface */}
      <div className="relative flex-1 min-h-0 w-full bg-[#090d14] overflow-hidden">
        <div ref={mountRef} className="w-full h-full" />

        {/* Overlay SMPTE HUD */}
        <div className="pointer-events-none absolute bottom-3 left-8 px-3 py-1.5 rounded bg-black/75 border border-white/10 backdrop-blur-sm flex items-center gap-3">
          <span className="font-mono text-sm font-semibold tracking-wider text-cyan-300 whitespace-nowrap">
            {smpte}
          </span>
          <span className="text-xs font-mono text-gray-300 whitespace-nowrap">
            F {String(currentFrame).padStart(4, '0')} / {totalFrames}
          </span>
        </div>
      </div>

      {/* Transport Bar */}
      <div className="h-14 px-4 border-t border-[#1f2937] bg-[#0f151d] flex items-center justify-between gap-3">
        <div className="font-mono text-xs font-medium text-gray-400 whitespace-nowrap">
          TC <span className="text-cyan-300 font-semibold">{smpte}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCurrentFrame(0)}
            title="Go to In Point (Home)"
            className="py-1.5 px-3 rounded bg-[#182230] hover:bg-[#223042] text-gray-200 border border-[#263447] text-xs font-medium font-mono transition-colors"
          >
            |&lt;
          </button>
          <button
            type="button"
            onClick={() => stepBackward(1)}
            title="Step Backward 1 Frame (Left Arrow)"
            className="py-1.5 px-3 rounded bg-[#182230] hover:bg-[#223042] text-gray-200 border border-[#263447] text-xs font-medium font-mono transition-colors"
          >
            &lt;
          </button>
          <button
            type="button"
            onClick={togglePlay}
            title="Play / Pause (Space)"
            className={`py-1.5 px-4 rounded font-medium text-xs flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
              isPlaying
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                : 'bg-sky-500 hover:bg-sky-400 border-sky-400 text-slate-950 font-semibold'
            }`}
          >
            {isPlaying ? '❚❚ Pause' : '▶ Play'}
          </button>
          <button
            type="button"
            onClick={() => stepForward(1)}
            title="Step Forward 1 Frame (Right Arrow)"
            className="py-1.5 px-3 rounded bg-[#182230] hover:bg-[#223042] text-gray-200 border border-[#263447] text-xs font-medium font-mono transition-colors"
          >
            &gt;
          </button>
        </div>

        <div className="font-mono text-xs font-medium whitespace-nowrap">
          {isPlaying ? (
            <span className="text-emerald-400">● LIVE PLAYBACK</span>
          ) : (
            <span className="text-gray-400">■ PARKED</span>
          )}
        </div>
      </div>
    </main>
  );
};

export default PreviewCanvas;
