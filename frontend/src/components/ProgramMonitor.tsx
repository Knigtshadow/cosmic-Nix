import React, { useRef, useEffect, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useStudioStore, AspectRatioPreset } from '@/store/useStudioStore.ts';
import { DropZoneOverlay } from '@/components/DropZoneOverlay.tsx';
import { evaluateStreamAtFrame } from '@/engines/aeTimelineEngine.ts';

/* ── Program Monitor (Compact Pro Viewport + Live TDB Stream Evaluation) ──
   - Evaluates Layer 3 (3D Title) and Layer 4 (Nebula Torus Ring) keyframes
     in real time via `evaluateStreamAtFrame` (`TDB` engine).
   - Ultra-slim 28px header and 30px bottom transport bar so the composition
     preview has maximum clarity without thick chrome.
   ────────────────────────────────────────────────────────────────────────── */

export function formatSMPTETimecode(totalSeconds: number, fps: number = 30): string {
  const s = Math.max(0, totalSeconds);
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = Math.floor(s % 60);
  const frames = Math.floor((s - Math.floor(s)) * fps);

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
}

export const ProgramMonitor: React.FC = React.memo(() => {
  const {
    currentTime,
    duration,
    setCurrentTime,
    isPlaying,
    setIsPlaying,
  } = useWorkspaceStore();

  const {
    activeAspect,
    setActiveAspect,
    fps,
    playheadFrame,
    setPlayhead,
    splitLayerAtPlayhead,
    selectedLayerId,
    trackKeyframes,
    layers,
    csvRows,
    selectedCsvRowIndex,
  } = useStudioStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const torusRef = useRef<THREE.Mesh | null>(null);

  // Sync currentTime to playheadFrame
  useEffect(() => {
    const frame = Math.round(currentTime * fps);
    if (frame !== playheadFrame) {
      setPlayhead(frame);
    }
  }, [currentTime, fps, playheadFrame, setPlayhead]);

  // Evaluate Live TDB Stream Values for Layer 3 (Title) and Layer 4 (Torus Ring)
  const titleTransform = useMemo(() => {
    const kfs = trackKeyframes[3] || [];
    const posX = evaluateStreamAtFrame(kfs, 'positionX', playheadFrame, fps, 0);
    const posY = evaluateStreamAtFrame(kfs, 'positionY', playheadFrame, fps, 0);
    const scale = evaluateStreamAtFrame(kfs, 'scale', playheadFrame, fps, 100);
    const rot = evaluateStreamAtFrame(kfs, 'rotation', playheadFrame, fps, 0);
    const opacity = evaluateStreamAtFrame(kfs, 'opacity', playheadFrame, fps, 100);
    const titleLayer = layers.find((l) => l.id === 3);
    return {
      posX,
      posY,
      scale: scale / 100,
      rot,
      opacity: (titleLayer?.visible === false ? 0 : opacity) / 100,
    };
  }, [trackKeyframes, playheadFrame, fps, layers]);

  const ringTransform = useMemo(() => {
    const kfs = trackKeyframes[4] || [];
    const rot = evaluateStreamAtFrame(kfs, 'rotation', playheadFrame, fps, 0);
    const scale = evaluateStreamAtFrame(kfs, 'scale', playheadFrame, fps, 100);
    return { rot, scale: scale / 100 };
  }, [trackKeyframes, playheadFrame, fps]);

  // Frame jump controls
  const handleStepToStart = useCallback(() => {
    setCurrentTime(0);
    setPlayhead(0);
  }, [setCurrentTime, setPlayhead]);

  const handleStepToEnd = useCallback(() => {
    setCurrentTime(duration);
    setPlayhead(Math.round(duration * fps));
  }, [duration, fps, setCurrentTime, setPlayhead]);

  const handlePrevFrame = useCallback(() => {
    setPlayhead(Math.max(0, playheadFrame - 1));
  }, [playheadFrame, setPlayhead]);

  const handleNextFrame = useCallback(() => {
    setPlayhead(Math.min(Math.round(duration * fps), playheadFrame + 1));
  }, [duration, fps, playheadFrame, setPlayhead]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying(!isPlaying);
  }, [isPlaying, setIsPlaying]);

  const handleRazorCut = useCallback(() => {
    splitLayerAtPlayhead(selectedLayerId);
  }, [splitLayerAtPlayhead, selectedLayerId]);

  // Initialize Three.js Scene Once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let animId = 0;

    try {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
      camera.position.z = 240;

      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      const parent = canvas.parentElement;
      const w = parent?.clientWidth || 640;
      const h = parent?.clientHeight || 360;
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

      const torusGeo = new THREE.TorusGeometry(82, 3.2, 16, 100);
      const torusMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x1e3a8a,
        roughness: 0.25,
        metalness: 0.85,
      });
      const torus = new THREE.Mesh(torusGeo, torusMat);
      torusRef.current = torus;
      scene.add(torus);

      const starGeo = new THREE.BufferGeometry();
      const count = 500;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count * 3; i++) {
        pos[i] = (Math.random() - 0.5) * 500;
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const starMat = new THREE.PointsMaterial({
        size: 2,
        color: 0x818cf8,
        transparent: true,
        opacity: 0.8,
      });
      const stars = new THREE.Points(starGeo, starMat);
      scene.add(stars);

      scene.add(new THREE.AmbientLight(0xffffff, 0.45));
      const pointLight = new THREE.PointLight(0x38bdf8, 2.5, 600);
      pointLight.position.set(120, 80, 150);
      scene.add(pointLight);

      const render = () => {
        renderer?.render(scene, camera);
        animId = requestAnimationFrame(render);
      };
      render();
    } catch {
      // fallback
    }

    return () => {
      cancelAnimationFrame(animId);
      renderer?.dispose();
    };
  }, []);

  // Update 3D Torus from TDB Stream Evaluation
  useEffect(() => {
    if (!torusRef.current) return;
    const rad = (ringTransform.rot * Math.PI) / 180;
    torusRef.current.rotation.x = currentTime * 0.4 + rad * 0.5;
    torusRef.current.rotation.y = currentTime * 0.65 + rad;
    torusRef.current.scale.setScalar(ringTransform.scale);
  }, [currentTime, ringTransform]);

  const aspects: { id: AspectRatioPreset; label: string }[] = [
    { id: '16:9', label: '16:9' },
    { id: '9:16', label: '9:16' },
    { id: '1:1', label: '1:1' },
  ];

  const activeCsv = csvRows[selectedCsvRowIndex] || csvRows[0];

  return (
    <div
      data-tour="program-monitor"
      className="h-full flex flex-col min-h-0 select-none bg-[#080a0f] relative"
    >
      {/* Compact 28px Monitor Header */}
      <div className="h-7 px-2.5 bg-[#0b0e15] border-b border-[#1e2330] flex items-center justify-between text-[10px] shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-bold text-white tracking-wide">
            Composition Viewer
          </span>
          <span className="text-[9px] font-mono text-sky-400 bg-sky-500/10 px-1.5 py-0 rounded border border-sky-400/25">
            TDB + WebGL 60fps
          </span>
        </div>

        <div className="flex items-center bg-[#06080b] p-0.5 rounded border border-[#1e2330]">
          {aspects.map((asp) => (
            <button
              key={asp.id}
              onClick={() => setActiveAspect(asp.id)}
              className={`px-1.5 py-0 text-[9px] font-mono font-bold rounded transition-all cursor-pointer ${
                activeAspect === asp.id
                  ? 'bg-sky-500/25 text-sky-300 border border-sky-400/50'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {asp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Viewport Area */}
      <DropZoneOverlay className="flex-1 relative flex items-center justify-center p-2 min-h-0 overflow-hidden bg-black/50">
        <div
          className={`relative rounded-lg overflow-hidden border border-white/10 bg-[#000000] shadow-2xl flex items-center justify-center transition-all duration-200 ${
            activeAspect === '9:16'
              ? 'aspect-[9/16] h-full max-h-[480px]'
              : activeAspect === '1:1'
              ? 'aspect-square h-full max-h-[420px]'
              : 'aspect-video w-full max-w-[880px] max-h-full'
          }`}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full object-contain block"
          />

          {/* Live Keyframe-Driven Title Overlay */}
          <div
            style={{
              transform: `translate(${titleTransform.posX}px, ${titleTransform.posY}px) scale(${titleTransform.scale}) rotate(${titleTransform.rot}deg)`,
              opacity: titleTransform.opacity,
            }}
            className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center text-center p-4 transition-transform duration-75"
          >
            <h1 className="text-lg md:text-2xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-indigo-300 to-amber-300 drop-shadow-[0_2px_15px_rgba(0,0,0,0.9)]">
              {activeCsv?.title || 'DEEP SPACE SUITE'}
            </h1>
            <p className="text-[10px] font-mono text-sky-200/80 tracking-wider mt-0.5 drop-shadow">
              {activeCsv?.subtitle || 'COSMIC NIX v5.0 • MULTI-LAYER COMPOSITOR'}
            </p>
          </div>

          {/* Live In-Viewport Timecode HUD */}
          <div className="absolute bottom-1.5 left-2 font-mono text-[9px] font-bold text-sky-400 bg-black/75 px-1.5 py-0.5 rounded border border-white/10 pointer-events-none">
            {formatSMPTETimecode(currentTime, fps)} ({playheadFrame}f)
          </div>
        </div>
      </DropZoneOverlay>

      {/* Compact 30px Studio Transport Bar */}
      <div className="h-[30px] bg-[#0b0e15] border-t border-[#1e2330] px-2.5 flex items-center justify-between shrink-0 select-none text-[10px]">
        <div className="flex items-center gap-1.5 font-mono">
          <span className="text-sky-400 font-bold">
            {formatSMPTETimecode(currentTime, fps)}
          </span>
          <span className="text-slate-500 text-[9px]">| {playheadFrame}f @{fps}fps</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={handleStepToStart}
            aria-label="Step to Start"
            title="First Frame (Home)"
            className="w-6 h-5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-backward-step text-[9px]"></i>
          </button>

          <button
            onClick={handlePrevFrame}
            aria-label="Previous Frame"
            title="Previous Frame (PageUp)"
            className="w-6 h-5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-backward text-[9px]"></i>
          </button>

          <button
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title="Play / Pause (Space)"
            className="w-7 h-5 rounded bg-gradient-to-r from-sky-400 to-indigo-500 text-slate-950 font-black text-[10px] flex items-center justify-center cursor-pointer shadow-sm"
          >
            <i className={`fa-solid ${isPlaying ? 'fa-pause' : 'fa-play'}`}></i>
          </button>

          <button
            onClick={handleNextFrame}
            aria-label="Next Frame"
            title="Next Frame (PageDown)"
            className="w-6 h-5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-forward text-[9px]"></i>
          </button>

          <button
            onClick={handleStepToEnd}
            aria-label="Step to End"
            title="Last Frame (End)"
            className="w-6 h-5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <i className="fa-solid fa-forward-step text-[9px]"></i>
          </button>
        </div>

        <button
          onClick={handleRazorCut}
          title="Split Selected Layer at Playhead (Ctrl+Shift+D)"
          className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-300 hover:bg-amber-500/25 font-semibold text-[9px] flex items-center gap-1 cursor-pointer"
        >
          <i className="fa-solid fa-scissors text-[8px]"></i>
          <span>Split Layer</span>
        </button>
      </div>
    </div>
  );
});

ProgramMonitor.displayName = 'ProgramMonitor';
export default ProgramMonitor;
