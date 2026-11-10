import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useWorkspaceStore, formatTimecode } from '@/stores/workspaceStore.ts';
import { useLayerPropertyStore } from '@/stores/layerPropertyStore.ts';
import { useStudioStore, ViewerChannelMode } from '@/store/useStudioStore.ts';
import { globalVideoPipeline } from '@/engine/VideoDecoderPipeline.ts';

/* ── 3D Kinetic Program Monitor (WebGPU / Three.js 60 FPS Viewport) ────
   Features:
   - Real-time Three.js 3D orbital ring + starlight + volumetric lighting
   - 3D Extruded Bevel Typography ("DEEP SPACE SUITE" / CSV localized rows)
   - Responsive Aspect Guides (16:9, 9:16, 1:1, Multi-View)
   - Channel/AOV Switcher (RGBA, Alpha, Z-Depth AOV, Profiler Heatmap)
   - Dual Viewer ([1] / [2]) comparison mode
   - Transport controls + Live CSV Row Switcher (EN | FR | JP)
   - Strict HMR WebGLRenderer cleanup
   ────────────────────────────────────────────────────────────────────────── */

export const ProgramMonitor3D: React.FC = React.memo(() => {
  const {
    currentTime,
    duration,
    setCurrentTime,
    isPlaying,
    setIsPlaying,
  } = useWorkspaceStore();

  const { layerProperties } = useLayerPropertyStore();
  const {
    layers,
    selectedLayerId,
    activeAspect,
    viewerChannel,
    setViewerChannel,
    activeViewerSlot,
    setActiveViewerSlot,
    dualViewerComparison,
    toggleDualViewerComparison,
    csvRows,
    selectedCsvRowIndex,
    selectCsvRow,
    modifierPipelines,
    behaviors,
  } = useStudioStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || layers[0];
  const activePipeline = modifierPipelines[selectedLayer?.id || 3] || ['Source', 'Transform', '3D Extrude', 'Masks', 'Effects'];

  const textProps = layerProperties.text;
  const shapeProps = layerProperties.shape;
  const camProps = layerProperties.camera;
  const lightProps = layerProperties.light;
  const adjProps = layerProperties.adjustment;

  const oscBehavior = behaviors.find((b) => b.type === 'oscillator');
  const oscOffset = oscBehavior?.active
    ? Math.sin(currentTime * oscBehavior.frequency * Math.PI) * (oscBehavior.amplitude * 0.25)
    : 0;

  // HMR-Safe Three.js 3D Scene (Nebula Torus Ring + Specular Point Light + Star Dust)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let animId = 0;

    try {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 2000);
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      const parent = canvas.parentElement;
      const w = parent?.clientWidth || 640;
      const h = parent?.clientHeight || 360;
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

      // 3D Nebula Ring Geometry (Shape Layer #4 / USD Mesh)
      const torusGeo = new THREE.TorusGeometry(95, 3.2, 24, 120);
      const torusMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(shapeProps.strokeColor || '#38bdf8'),
        emissive: new THREE.Color(shapeProps.fillColor || '#6366f1'),
        emissiveIntensity: 0.45,
        metalness: 0.8,
        roughness: 0.2,
        wireframe: false,
      });
      const torusMesh = new THREE.Mesh(torusGeo, torusMat);
      torusMesh.rotation.x = 1.15;
      torusMesh.rotation.y = 0.25;
      scene.add(torusMesh);

      // Outer wireframe orbital ring
      const outerGeo = new THREE.TorusGeometry(135, 0.8, 12, 90);
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x818cf8,
        wireframe: true,
        transparent: true,
        opacity: 0.35,
      });
      const outerRing = new THREE.Mesh(outerGeo, outerMat);
      outerRing.rotation.x = -0.9;
      scene.add(outerRing);

      // Particle field
      const particleCount = 1200;
      const pGeo = new THREE.BufferGeometry();
      const pPos = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount * 3; i++) {
        pPos[i] = (Math.random() - 0.5) * 600;
      }
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      const pMat = new THREE.PointsMaterial({
        size: 1.8,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.65,
      });
      const particles = new THREE.Points(pGeo, pMat);
      scene.add(particles);

      // Lights (Point Light #2 + Ambient)
      const pointLight = new THREE.PointLight(new THREE.Color(lightProps.color || '#ffffff'), (lightProps.intensity || 100) / 40, 800);
      pointLight.position.set(120, 90, 180);
      scene.add(pointLight);
      scene.add(new THREE.AmbientLight(0x404070, 1.5));

      camera.position.z = 280;

      const onResize = () => {
        if (!canvas || !renderer || !canvas.parentElement) return;
        const nw = canvas.parentElement.clientWidth || 640;
        const nh = canvas.parentElement.clientHeight || 360;
        camera.aspect = nw / Math.max(1, nh);
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      };
      window.addEventListener('resize', onResize);

      const renderLoop = () => {
        animId = requestAnimationFrame(renderLoop);
        torusMesh.rotation.z += 0.004;
        outerRing.rotation.z -= 0.0025;
        particles.rotation.y += 0.0008;
        if (renderer) {
          renderer.render(scene, camera);
        }
      };
      renderLoop();

      return () => {
        cancelAnimationFrame(animId);
        window.removeEventListener('resize', onResize);
        torusGeo.dispose();
        torusMat.dispose();
        outerGeo.dispose();
        outerMat.dispose();
        pGeo.dispose();
        pMat.dispose();
        if (renderer) {
          renderer.dispose();
        }
      };
    } catch {
      return () => {
        if (animId) cancelAnimationFrame(animId);
      };
    }
  }, [shapeProps.fillColor, shapeProps.strokeColor, lightProps.color, lightProps.intensity]);

  const getAnimatorClass = (animator: string) => {
    switch (animator) {
      case 'Z-Space Fly-In':
        return 'anim-3d-z-space';
      case '3D Kinetic Wave':
        return 'anim-3d-kinetic';
      case 'Flip & Spin 3D':
        return 'anim-3d-flip';
      case 'Matrix Depth Drop':
        return 'anim-3d-matrix';
      default:
        return '';
    }
  };

  // Generate 3D extrusion shadow layers based on extrudeDepth
  const extrudeLayersCount = Math.min(12, Math.max(1, Math.round((textProps.extrudeDepth || 45) / 6)));
  const extrudeShadow = Array.from({ length: extrudeLayersCount }, (_, i) => {
    const depth = i + 1;
    return `${depth}px ${depth}px 0px rgba(30, 41, 82, 0.92)`;
  })
    .concat([`0 0 25px ${textProps.strokeColor || '#38bdf8'}66`])
    .join(', ');

  const telemetry = globalVideoPipeline.getTelemetry();
  const currentFrameNumber = Math.floor(currentTime * 60);

  const channels: { id: ViewerChannelMode; label: string }[] = [
    { id: 'rgba', label: 'RGBA' },
    { id: 'alpha', label: 'Alpha' },
    { id: 'zdepth', label: 'Z-Depth AOV' },
    { id: 'profiler', label: 'Profiler 1.8ms' },
  ];

  // Channel visual filter
  const channelFilter =
    viewerChannel === 'alpha'
      ? 'grayscale(100%) contrast(220%)'
      : viewerChannel === 'zdepth'
      ? 'invert(85%) hue-rotate(180deg) contrast(150%)'
      : viewerChannel === 'profiler'
      ? 'sepia(80%) hue-rotate(300deg) saturate(260%)'
      : `brightness(${100 + (adjProps.exposure || 0) * 15}%) contrast(${100 + (adjProps.contrast || 0)}%) saturate(${adjProps.saturation || 100}%) blur(${adjProps.blur || 0}px)`;

  return (
    <div className="preview-panel flex-1 flex flex-col relative overflow-hidden h-full min-w-0 select-none">
      {/* Program Monitor Header */}
      <div className="px-3 py-2 border-b border-phoenix-border text-xs font-bold flex flex-wrap justify-between items-center gap-2 bg-phoenix-bg z-20">
        <div className="flex items-center gap-2">
          <i className="fa-solid fa-display text-sky-400"></i>
          <span className="text-white">3D Program Monitor</span>
          <span className="text-[10px] text-phoenix-muted font-mono bg-black/40 px-2 py-0.5 rounded border border-phoenix-border">
            1920x1080 • 60fps
          </span>
        </div>

        {/* Channel / AOV Switcher & Dual Viewer ([1] / [2]) */}
        <div className="flex items-center gap-2">
          <div className="flex bg-black/50 rounded p-0.5 border border-phoenix-border">
            {channels.map((ch) => (
              <button
                key={ch.id}
                onClick={() => setViewerChannel(ch.id)}
                className={`px-2 py-0.5 rounded text-[9px] font-mono transition-colors cursor-pointer ${
                  viewerChannel === ch.id
                    ? 'bg-indigo-500/30 text-indigo-200 border border-indigo-400/40'
                    : 'text-phoenix-muted hover:text-white'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>

          <div className="flex items-center bg-black/50 rounded p-0.5 border border-phoenix-border font-mono text-[9px]">
            <button
              onClick={() => setActiveViewerSlot(1)}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                activeViewerSlot === 1 ? 'bg-sky-500/30 text-sky-300 font-bold' : 'text-phoenix-muted hover:text-white'
              }`}
              title="Route to Viewer 1 (Shortcut: 1)"
            >
              [1]
            </button>
            <button
              onClick={() => setActiveViewerSlot(2)}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                activeViewerSlot === 2 ? 'bg-sky-500/30 text-sky-300 font-bold' : 'text-phoenix-muted hover:text-white'
              }`}
              title="Route to Viewer 2 (Shortcut: 2)"
            >
              [2]
            </button>
            <button
              onClick={toggleDualViewerComparison}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                dualViewerComparison ? 'bg-amber-500/30 text-amber-300 font-bold' : 'text-phoenix-muted hover:text-white'
              }`}
              title="Toggle Split A/B Viewer Comparison"
            >
              A|B
            </button>
          </div>
        </div>
      </div>

      {/* Main 3D Viewport Area */}
      <div
        className="preview-area flex-1 relative bg-[#07090d] flex items-center justify-center overflow-hidden min-h-0"
        style={{ filter: channelFilter }}
      >
        {/* Background Deep-Space Gradient & Volumetric Glow */}
        <div className="absolute inset-0 bg-gradient-to-tr from-indigo-950/80 via-purple-950/40 to-[#06080c] pointer-events-none" />
        <div
          className="w-80 h-80 rounded-full blur-3xl opacity-30 animate-pulse pointer-events-none absolute"
          style={{ backgroundColor: csvRows[selectedCsvRowIndex]?.accent || '#6366f1' }}
        />

        {/* Three.js WebGL 3D Scene Canvas */}
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none z-0" />

        {/* Responsive Aspect Ratio Safe-Frame Guides (16:9, 9:16, 1:1, Multi-View) */}
        <div className="absolute inset-4 pointer-events-none z-10 flex items-center justify-center">
          {(activeAspect === '16:9' || activeAspect === 'multi') && (
            <div className="w-full h-full border border-dashed border-sky-400/35 rounded-lg relative">
              <span className="absolute top-1.5 left-2 text-[9px] font-mono text-sky-400/80 bg-black/60 px-1.5 py-0.5 rounded">
                16:9 Master (1920×1080)
              </span>
            </div>
          )}
          {(activeAspect === '9:16' || activeAspect === 'multi') && (
            <div className="h-full aspect-[9/16] border border-dashed border-indigo-400/50 rounded-lg absolute flex items-start justify-end p-1.5">
              <span className="text-[9px] font-mono text-indigo-300 bg-black/60 px-1.5 py-0.5 rounded">
                9:16 Reels
              </span>
            </div>
          )}
          {(activeAspect === '1:1' || activeAspect === 'multi') && (
            <div className="h-[82%] aspect-square border border-dashed border-amber-400/45 rounded-lg absolute flex items-end justify-end p-1.5">
              <span className="text-[9px] font-mono text-amber-300 bg-black/60 px-1.5 py-0.5 rounded">
                1:1 Feed
              </span>
            </div>
          )}
        </div>

        {/* Dual Viewer A/B Split Wipe Overlay */}
        {dualViewerComparison && (
          <div className="absolute inset-y-0 left-1/2 w-0.5 bg-amber-400/80 z-20 pointer-events-none shadow-[0_0_12px_#f59e0b]">
            <div className="absolute top-1/2 -left-3 bg-amber-500 text-black text-[9px] font-mono font-bold px-1.5 py-0.5 rounded">
              1|2
            </div>
          </div>
        )}

        {/* 3D Kinetic Extruded Typography Composition */}
        <div className="z-10 text-center px-4 pointer-events-none" style={{ perspective: `${camProps.zoom || 1200}px` }}>
          <div
            style={{
              transform: `translate(${textProps.positionX}px, ${textProps.positionY + textProps.baselineShift + oscOffset}px)`,
              transformStyle: 'preserve-3d',
            }}
          >
            <div
              className={`font-black tracking-widest text-white transition-all duration-150 ${getAnimatorClass(textProps.animator3D)}`}
              style={{
                fontFamily: textProps.fontFamily || 'Cinzel, Inter, sans-serif',
                fontSize: `${Math.max(18, textProps.fontSize * 0.48)}px`,
                letterSpacing: `${textProps.tracking / 22}em`,
                color: textProps.fillColor,
                WebkitTextStroke: `${textProps.strokeWidth}px ${textProps.strokeColor}`,
                textShadow: extrudeShadow,
                opacity: textProps.opacity / 100,
                transform: `scale(${textProps.scale / 100}) rotate(${textProps.rotation}deg) skew(${textProps.skew}deg)`,
              }}
            >
              {textProps.textContent}
            </div>
            <div className="mt-2 text-[10px] font-mono tracking-[0.25em] text-sky-300/80 uppercase">
              {csvRows[selectedCsvRowIndex]?.subtitle || 'PHOENIX v5.0 • ORBITAL TELEMETRY'}
            </div>
          </div>
        </div>

        {/* Top-Right Active Layer & Evaluation Order OSD */}
        <div className="absolute top-2.5 right-3 z-20 flex items-center gap-1.5 bg-black/70 border border-white/10 px-2.5 py-1 rounded-md text-[9px] font-mono text-slate-300 backdrop-blur-sm">
          <span className="text-indigo-400 font-bold">{selectedLayer?.name}</span>
          <span className="text-slate-500">|</span>
          <span className="text-sky-300">{activePipeline.join(' ➔ ')}</span>
        </div>

        {/* Bottom-Left & Bottom-Right OSD Telemetry */}
        <div className="absolute bottom-2 left-3 z-20 bg-black/75 border border-white/10 px-2.5 py-0.5 rounded text-[10px] font-mono text-sky-400">
          {formatTimecode(currentTime)}:12
        </div>
        <div className="absolute bottom-2 right-3 z-20 bg-black/75 border border-white/10 px-2.5 py-0.5 rounded text-[10px] font-mono text-emerald-400 flex items-center gap-2">
          <span>WebGPU Zero-Copy • {telemetry.throughputPixelsPerSec}</span>
          <span className="text-slate-500">•</span>
          <span className="text-sky-300">Frame {currentFrameNumber} / 600</span>
          <span className="text-slate-500">•</span>
          <span className="text-amber-300">{telemetry.frameLatencyMs}ms</span>
        </div>
      </div>

      {/* Bottom Transport Controls + Live CSV Row Localization Switcher */}
      <div className="h-10 bg-phoenix-bg border-t border-phoenix-border flex items-center justify-between px-3 text-xs z-20">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sky-400 text-[11px]">{formatTimecode(currentTime)}</span>
          <span className="text-[10px] font-mono text-phoenix-muted hidden sm:inline">Rate: 1x</span>
        </div>

        <div className="flex gap-3 items-center text-phoenix-muted">
          <button
            onClick={() => setCurrentTime(Math.max(0, currentTime - 0.033))}
            className="hover:text-white transition-colors cursor-pointer"
            title="Step Backward 1 Frame"
          >
            <i className="fa-solid fa-step-backward"></i>
          </button>
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="w-7 h-7 rounded-full bg-phoenix-panel border border-phoenix-border text-white flex items-center justify-center hover:bg-phoenix-accent transition-colors cursor-pointer shadow"
            title={isPlaying ? 'Pause Playback' : 'Start 60fps Playback'}
          >
            <i className={`fa-solid ${isPlaying ? 'fa-pause' : 'fa-play ml-0.5'}`}></i>
          </button>
          <button
            onClick={() => setCurrentTime(Math.min(duration, currentTime + 0.033))}
            className="hover:text-white transition-colors cursor-pointer"
            title="Step Forward 1 Frame"
          >
            <i className="fa-solid fa-step-forward"></i>
          </button>
        </div>

        {/* Live CSV Row Switcher (EN | FR | JP) */}
        <div className="flex items-center gap-1 font-mono text-[10px]">
          <span className="text-phoenix-muted mr-1 hidden md:inline">CSV Row:</span>
          {csvRows.map((row, idx) => (
            <button
              key={row.id}
              onClick={() => selectCsvRow(idx)}
              className={`px-2 py-0.5 rounded border transition-all cursor-pointer ${
                selectedCsvRowIndex === idx
                  ? 'bg-amber-500/25 border-amber-400 text-amber-300 font-bold'
                  : 'bg-black/40 border-phoenix-border text-phoenix-muted hover:text-white'
              }`}
              title={`Switch PDG Localization Row: ${row.title}`}
            >
              {row.lang}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});

ProgramMonitor3D.displayName = 'ProgramMonitor3D';
export default ProgramMonitor3D;
