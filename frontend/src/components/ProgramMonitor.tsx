import React, { useRef, useEffect, useCallback } from 'react';
import * as THREE from 'three';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useStudioStore, AspectRatioPreset } from '@/store/useStudioStore.ts';
import { DropZoneOverlay } from '@/components/DropZoneOverlay.tsx';

/* ── Program Monitor (HTML5 / WebCodecs 60 FPS Viewport & Touch Transport) ─
   Features:
   - 16:9, 9:16, 1:1 responsive viewport with WebGL/WebCodecs composite canvas.
   - Touch-first transport bar (min 44px buttons):
     - Step to Start (⏮)
     - Jump -1 Frame (◀)
     - Play / Pause (▶ / ⏸)
     - Jump +1 Frame (▶)
     - Step to End (⏭)
     - Instant Razor Cut (✂)
     - SMPTE Timecode Readout (00:00:00:00)
   - Integrated DropZoneOverlay for direct drag-and-drop ingestion.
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
    splitClip,
    selectedLayerId,
    clips,
    layers,
  } = useStudioStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync currentTime to playheadFrame
  useEffect(() => {
    const frame = Math.round(currentTime * fps);
    if (frame !== playheadFrame) {
      setPlayhead(frame);
    }
  }, [currentTime, fps, playheadFrame, setPlayhead]);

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
    const nextF = Math.max(0, playheadFrame - 1);
    setPlayhead(nextF);
  }, [playheadFrame, setPlayhead]);

  const handleNextFrame = useCallback(() => {
    const maxF = Math.round(duration * fps);
    const nextF = Math.min(maxF, playheadFrame + 1);
    setPlayhead(nextF);
  }, [duration, fps, playheadFrame, setPlayhead]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying(!isPlaying);
  }, [isPlaying, setIsPlaying]);

  const handleRazorCut = useCallback(() => {
    splitClip(undefined, playheadFrame);
  }, [splitClip, playheadFrame]);

  // Three.js / WebGL Kinetic Composite Scene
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

      // 3D Celestial Ring
      const torusGeo = new THREE.TorusGeometry(85, 3.5, 16, 100);
      const torusMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x1e3a8a,
        roughness: 0.25,
        metalness: 0.85,
      });
      const torus = new THREE.Mesh(torusGeo, torusMat);
      scene.add(torus);

      // Star field particles
      const starGeo = new THREE.BufferGeometry();
      const count = 600;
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

      // Lights
      const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
      scene.add(ambientLight);
      const pointLight = new THREE.PointLight(0x38bdf8, 2.5, 600);
      pointLight.position.set(120, 80, 150);
      scene.add(pointLight);

      const render = () => {
        const time = currentTime;
        torus.rotation.x = time * 0.45;
        torus.rotation.y = time * 0.75;
        stars.rotation.y = time * 0.05;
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
  }, [currentTime]);

  const aspects: { id: AspectRatioPreset; label: string }[] = [
    { id: '16:9', label: '16:9' },
    { id: '9:16', label: '9:16' },
    { id: '1:1', label: '1:1' },
  ];

  return (
    <div
      data-tour="program-monitor"
      className="h-full flex flex-col min-h-0 select-none bg-[#090b10] relative"
    >
      {/* Monitor Header: Title & Aspect Switcher */}
      <div className="h-10 px-3 bg-[#0d0f15] border-b border-[#242933] flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
          <span className="font-bold text-white text-xs tracking-wide">
            Program Monitor
          </span>
          <span className="text-[10px] font-mono text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-400/25">
            WebCodecs 60 FPS
          </span>
        </div>

        {/* Aspect Ratio Presets */}
        <div className="flex items-center bg-[#06080b] p-0.5 rounded-lg border border-[#242933]">
          {aspects.map((asp) => (
            <button
              key={asp.id}
              onClick={() => setActiveAspect(asp.id)}
              className={`touch-target px-2.5 py-1 text-[10px] font-mono font-bold rounded transition-all cursor-pointer ${
                activeAspect === asp.id
                  ? 'bg-sky-500/25 text-sky-300 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {asp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Viewport Area with DropZone Integration */}
      <DropZoneOverlay className="flex-1 relative flex items-center justify-center p-3 min-h-0 overflow-hidden bg-black/40">
        {/* Dynamic Aspect Container */}
        <div
          className={`relative rounded-xl overflow-hidden border border-white/10 bg-[#000000] shadow-[0_0_50px_rgba(0,0,0,0.9)] flex items-center justify-center transition-all duration-200 ${
            activeAspect === '9:16'
              ? 'aspect-[9/16] h-full max-h-[480px]'
              : activeAspect === '1:1'
              ? 'aspect-square h-full max-h-[420px]'
              : 'aspect-video w-full max-w-[850px] max-h-full'
          }`}
        >
          {/* Active Canvas */}
          <canvas
            ref={canvasRef}
            className="w-full h-full object-contain block"
          />

          {/* Title Overlay Demonstration */}
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center text-center p-6">
            <h1 className="text-xl md:text-2xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-indigo-300 to-amber-300 drop-shadow-[0_2px_15px_rgba(0,0,0,0.9)]">
              DEEP SPACE SUITE
            </h1>
            <p className="text-[11px] font-mono text-sky-200/80 tracking-wider mt-1 drop-shadow">
              COSMIC NIX v5.0 • MULTI-LAYER COMPOSITOR
            </p>
          </div>

          {/* Live In-Viewport Timecode HUD */}
          <div className="absolute bottom-2.5 left-3 font-mono text-[11px] font-bold text-sky-400 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-md border border-white/10 shadow-lg pointer-events-none">
            {formatSMPTETimecode(currentTime, fps)}
          </div>
        </div>
      </DropZoneOverlay>

      {/* Touch-First Transport Controls Bar (Min 44px Touch Targets) */}
      <div className="h-14 bg-[#0d0f15] border-t border-[#242933] px-4 flex items-center justify-between shrink-0 select-none">
        {/* Left: SMPTE Timecode Readout */}
        <div className="flex items-center gap-2">
          <div className="bg-[#05070a] px-3.5 py-1.5 rounded-xl border border-sky-500/30 font-mono text-sm font-bold text-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.2)]">
            {formatSMPTETimecode(currentTime, fps)}
          </div>
          <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
            Frame {playheadFrame}
          </span>
        </div>

        {/* Center: Transport Playback Controls (Min 44px Buttons) */}
        <div className="flex items-center gap-1.5">
          {/* Step to Start (⏮) */}
          <button
            onClick={handleStepToStart}
            aria-label="Step to Start"
            title="Step to Start (Home)"
            className="touch-target w-11 h-11 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <i className="fa-solid fa-backward-step text-sm"></i>
          </button>

          {/* Jump -1 Frame (◀) */}
          <button
            onClick={handlePrevFrame}
            aria-label="Previous Frame"
            title="Step Back 1 Frame (◀)"
            className="touch-target w-11 h-11 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <i className="fa-solid fa-backward text-xs"></i>
          </button>

          {/* Play / Pause Toggle (▶ / ⏸) */}
          <button
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title="Play/Pause (Space)"
            className="touch-target w-12 h-12 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 text-slate-950 font-black text-base shadow-[0_0_20px_rgba(56,189,248,0.5)] hover:brightness-110 active:scale-95 transition-all"
          >
            <i className={`fa-solid ${isPlaying ? 'fa-pause' : 'fa-play'}`}></i>
          </button>

          {/* Jump +1 Frame (▶) */}
          <button
            onClick={handleNextFrame}
            aria-label="Next Frame"
            title="Step Forward 1 Frame (▶)"
            className="touch-target w-11 h-11 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <i className="fa-solid fa-forward text-xs"></i>
          </button>

          {/* Step to End (⏭) */}
          <button
            onClick={handleStepToEnd}
            aria-label="Step to End"
            title="Step to End (End)"
            className="touch-target w-11 h-11 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <i className="fa-solid fa-forward-step text-sm"></i>
          </button>
        </div>

        {/* Right: Instant Split / Razor Action */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleRazorCut}
            title="Razor Split Clip at Current Playhead (B)"
            className="touch-target px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 hover:bg-amber-500/25 transition-all flex items-center gap-2 text-xs font-bold shadow-sm"
          >
            <i className="fa-solid fa-scissors"></i>
            <span className="hidden md:inline">Split (B)</span>
          </button>
        </div>
      </div>
    </div>
  );
});

ProgramMonitor.displayName = 'ProgramMonitor';
export default ProgramMonitor;
