import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { useWorkspaceStore, formatTimecode } from '@/stores/workspaceStore.ts';
import { useLayerPropertyStore } from '@/stores/layerPropertyStore.ts';
import { useStudioStore } from '@/store/useStudioStore.ts';
import { PropertiesUI, EffectsModifiersUI, BehaviorsUI, ModifierOrderBar } from '@/components/InspectorPanel.tsx';

/* ── Phoenix v5.0 Cosmos Workspace (3-Tier Semantic Zoom DAG & PDG) ───────
   Features:
   - 15,000-Star Three.js WebGL Particle Field with mouse parallax & camera FOV
   - 3-Tier Semantic Zoom HUD: Macro Plan (<40%), Meso Comp (40-100%), Micro Modifiers (>100%)
   - Toggle between "Full 12-Node PDG+DAG" and "Classic 5-Node View"
   - Interactive Bezier Port Wiring + Drop-on-Wire Auto-Splicing
   - Shift+Spacebar Fuzzy Node Search Palette
   - Top-Left "☰ Layers & PDG Hub (8)" Modal
   - Right-Edge "◀ Astral Inspector" Starry Slide-Over Drawer
   - Bottom-Left Collapsible "🖥 Live 3D Program Preview" PiP Monitor
   ────────────────────────────────────────────────────────────────────────── */

const HEADER_H = 38;
const ROW_H = 34;

export const CosmosWorkspace: React.FC = React.memo(() => {
  const { currentTime, isPlaying, setIsPlaying } = useWorkspaceStore();
  const { layerProperties, setLayerProperties, updateProp } = useLayerPropertyStore();
  const {
    layers,
    selectedLayerId,
    setSelectedLayerId,
    cosmosNodes,
    cosmosEdges,
    updateNodePosition,
    addEdgeConnection,
    removeEdgeConnection,
    spliceNodeOnEdge,
    semanticZoom,
    setSemanticZoom,
    highlightedNodeId,
    setHighlightedNodeId,
    csvRows,
    selectedCsvRowIndex,
    selectCsvRow,
    modifierPipelines,
    reorderLayerModifiers,
    setShowRenderModal,
  } = useStudioStore();

  const [showLayersModal, setShowLayersModal] = useState(false);
  const [showAstralProps, setShowAstralProps] = useState(false);
  const [activeTabPanel, setActiveTabPanel] = useState<'properties' | 'effects' | 'behaviors'>('properties');
  const [showPipMonitor, setShowPipMonitor] = useState(true);
  const [nodeViewFilter, setNodeViewFilter] = useState<'full12' | 'classic5'>('full12');
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Interactive Wiring State
  const [isWiring, setIsWiring] = useState(false);
  const [wiringStart, setWiringStart] = useState<{
    node: string;
    row: number;
    isOutput: boolean;
    portId: string;
  } | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const draggingNode = useRef<string | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const starCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || layers[0];

  // Shift + Spacebar shortcut for Fuzzy Tool / Node Picker
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && e.code === 'Space') {
        e.preventDefault();
        setShowSearchModal((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShowSearchModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // HMR-Safe 15,000-Star Three.js Particle Field (Exact Cosmic_Nix_Alpha.html implementation)
  useEffect(() => {
    const canvas = starCanvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let animId = 0;

    try {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 3000);
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

      const getSharpStarTexture = () => {
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 32;
        const ctx = c.getContext('2d');
        if (ctx) {
          const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
          grad.addColorStop(0, 'rgba(255,255,255,1)');
          grad.addColorStop(0.3, 'rgba(210,230,255,0.9)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 32, 32);
        }
        return new THREE.CanvasTexture(c);
      };

      const starCount = 15000;
      const starGeo = new THREE.BufferGeometry();
      const starPos = new Float32Array(starCount * 3);
      const starColors = new Float32Array(starCount * 3);

      for (let i = 0; i < starCount * 3; i += 3) {
        starPos[i] = (Math.random() - 0.5) * 2200;
        starPos[i + 1] = (Math.random() - 0.5) * 2200;
        starPos[i + 2] = (Math.random() - 0.5) * 2200;
        const r = Math.random();
        if (r > 0.85) {
          starColors[i] = 1.0;
          starColors[i + 1] = 0.85;
          starColors[i + 2] = 0.6;
        } else if (r > 0.65) {
          starColors[i] = 0.6;
          starColors[i + 1] = 0.8;
          starColors[i + 2] = 1.0;
        } else {
          starColors[i] = 0.95;
          starColors[i + 1] = 0.95;
          starColors[i + 2] = 1.0;
        }
      }

      starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
      starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

      const starTex = getSharpStarTexture();
      const starMat = new THREE.PointsMaterial({
        size: 1.6,
        vertexColors: true,
        map: starTex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const starSystem = new THREE.Points(starGeo, starMat);
      scene.add(starSystem);
      camera.position.z = 500;

      let mouseX = 0;
      let mouseY = 0;
      const onMouseMove = (e: MouseEvent) => {
        mouseX = (e.clientX - window.innerWidth / 2) * 0.03;
        mouseY = (e.clientY - window.innerHeight / 2) * 0.03;
      };
      window.addEventListener('mousemove', onMouseMove);

      const onResize = () => {
        if (!starCanvasRef.current || !renderer) return;
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
      };
      window.addEventListener('resize', onResize);

      const animate = () => {
        animId = requestAnimationFrame(animate);
        const focal = useLayerPropertyStore.getState().layerProperties.camera.focalLength || 50;
        camera.position.x += (mouseX - camera.position.x) * (focal / 1000);
        camera.position.y += (-mouseY - camera.position.y) * (focal / 1000);
        camera.fov = Math.max(20, Math.min(120, 75 * (50 / focal)));
        camera.updateProjectionMatrix();
        camera.lookAt(scene.position);
        starSystem.rotation.y += 0.00015;
        starSystem.rotation.x += 0.00008;
        if (renderer) {
          renderer.render(scene, camera);
        }
      };
      animate();

      return () => {
        cancelAnimationFrame(animId);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('resize', onResize);
        starGeo.dispose();
        starMat.dispose();
        starTex.dispose();
        if (renderer) {
          renderer.dispose();
        }
      };
    } catch {
      return () => {
        if (animId) cancelAnimationFrame(animId);
      };
    }
  }, []);

  const getPortCoords = useCallback(
    (nodeId: string, rowIndex: number, isOutput: boolean) => {
      const node = cosmosNodes[nodeId];
      if (!node) return { x: 0, y: 0 };
      const x = isOutput ? node.x + node.width : node.x;
      const y = node.y + HEADER_H + rowIndex * ROW_H + ROW_H / 2;
      return { x, y };
    },
    [cosmosNodes]
  );

  const drawElasticWire = useCallback((pOut: { x: number; y: number }, pIn: { x: number; y: number }) => {
    const dx = Math.abs(pIn.x - pOut.x);
    const tensionX = Math.max(dx * 0.5, 50);
    const droop = dx * 0.12;
    return `M ${pOut.x} ${pOut.y} C ${pOut.x + tensionX} ${pOut.y + droop}, ${pIn.x - tensionX} ${pIn.y + droop}, ${pIn.x} ${pIn.y}`;
  }, []);

  const isPortConnected = useCallback(
    (nodeId: string, portId: string, isOutput: boolean) => {
      return cosmosEdges.some(
        (c) =>
          (isOutput && c.fromNode === nodeId && c.fromPort === portId) ||
          (!isOutput && c.toNode === nodeId && c.toPort === portId)
      );
    },
    [cosmosEdges]
  );

  const getPortStyle = useCallback(
    (nodeId: string, isActive: boolean) => {
      const color = cosmosNodes[nodeId]?.accentColor || '#38bdf8';
      return isActive
        ? { borderColor: color, backgroundColor: color, boxShadow: `0 0 10px ${color}` }
        : { borderColor: color, backgroundColor: '#0d0f12' };
    },
    [cosmosNodes]
  );

  const startWiringFrom = (
    e: React.MouseEvent,
    nodeId: string,
    rowIndex: number,
    isOutput: boolean,
    portId: string
  ) => {
    e.stopPropagation();
    setIsWiring(true);
    setWiringStart({ node: nodeId, row: rowIndex, isOutput, portId });
    const rect = containerRef.current?.getBoundingClientRect();
    setMousePos({
      x: e.clientX - (rect?.left || 0),
      y: e.clientY - (rect?.top || 0),
    });
  };

  const finishWiringTo = (nodeId: string, rowIndex: number, isOutput: boolean, portId: string) => {
    if (isWiring && wiringStart && wiringStart.node !== nodeId) {
      if (wiringStart.isOutput !== isOutput) {
        const newConn = wiringStart.isOutput
          ? {
              fromNode: wiringStart.node,
              fromRow: wiringStart.row,
              fromPort: wiringStart.portId,
              toNode: nodeId,
              toRow: rowIndex,
              toPort: portId,
            }
          : {
              fromNode: nodeId,
              fromRow: rowIndex,
              fromPort: portId,
              toNode: wiringStart.node,
              toRow: wiringStart.row,
              toPort: wiringStart.portId,
            };
        addEdgeConnection(newConn);
      }
    }
    setIsWiring(false);
    setWiringStart(null);
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const relX = e.clientX - (rect?.left || 0);
      const relY = e.clientY - (rect?.top || 0);
      setMousePos({ x: relX, y: relY });

      if (draggingNode.current) {
        const id = draggingNode.current;
        updateNodePosition(
          id,
          Math.max(10, relX - dragOffset.current.x),
          Math.max(50, relY - dragOffset.current.y)
        );
      }
    };

    const onMouseUp = () => {
      if (draggingNode.current && hoveredEdgeId) {
        // Drop-on-Wire Auto-Splicing!
        spliceNodeOnEdge(draggingNode.current, hoveredEdgeId);
        setHoveredEdgeId(null);
      }
      if (isWiring) {
        setIsWiring(false);
        setWiringStart(null);
      }
      draggingNode.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isWiring, hoveredEdgeId, updateNodePosition, spliceNodeOnEdge]);

  const handleNodeMouseDown = (e: React.MouseEvent, id: string) => {
    const target = e.target as HTMLElement;
    if (
      target.classList.contains('property-port') ||
      target.tagName === 'INPUT' ||
      target.tagName === 'SELECT' ||
      target.tagName === 'BUTTON'
    ) {
      return;
    }
    draggingNode.current = id;
    setHighlightedNodeId(id);
    const nodeObj = cosmosNodes[id];
    if (nodeObj?.layerId) {
      setSelectedLayerId(nodeObj.layerId);
    }
    const rect = containerRef.current?.getBoundingClientRect();
    const relX = e.clientX - (rect?.left || 0);
    const relY = e.clientY - (rect?.top || 0);
    dragOffset.current = {
      x: relX - (nodeObj?.x || 0),
      y: relY - (nodeObj?.y || 0),
    };
  };

  const classicNodeIds = new Set(['media', 'audioNode', 'textNode', 'shapeNode', 'cameraNode']);
  const visibleNodeList = Object.values(cosmosNodes).filter((n) =>
    nodeViewFilter === 'classic5' ? classicNodeIds.has(n.id) : true
  );
  const visibleEdges = cosmosEdges.filter((e) =>
    nodeViewFilter === 'classic5'
      ? classicNodeIds.has(e.fromNode) && classicNodeIds.has(e.toNode)
      : true
  );

  const zoomTierLabel =
    semanticZoom < 40
      ? 'Macro PDG Plan (<40%)'
      : semanticZoom <= 100
      ? 'Meso Compositing DAG (85%)'
      : 'Micro Layer Modifiers (>100%)';

  const filteredSearchNodes = Object.values(cosmosNodes).filter(
    (n) =>
      n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      n.subtitle.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div
      ref={containerRef}
      className="relative flex-1 w-full h-full overflow-hidden select-none bg-[#0d0f12]"
    >
      {/* 15,000-Star Three.js WebGL Background */}
      <canvas ref={starCanvasRef} id="cosmos-canvas" />

      {/* Top-Left: Floating Layers & PDG Hub Pill + Modal */}
      <div className="absolute top-3 left-4 z-50">
        <button
          onClick={() => setShowLayersModal(!showLayersModal)}
          className="floating-layers-bubble bg-phoenix-panel border border-purple-500/40 text-purple-300 px-3.5 py-1.5 rounded-full flex items-center gap-2 text-xs font-semibold cursor-pointer"
        >
          <i className="fa-solid fa-layer-group text-sm"></i>
          <span>Layers &amp; PDG Hub ({layers.length})</span>
          <div className="w-2 h-2 rounded-full bg-purple-400 animate-pulse"></div>
        </button>

        {showLayersModal && (
          <div className="absolute top-11 left-0 w-80 phoenix-panel p-4 z-50 shadow-2xl border border-phoenix-border rounded-xl">
            <div className="flex justify-between items-center pb-2.5 border-b border-phoenix-border mb-2.5 text-xs font-bold text-white">
              <span className="flex items-center gap-2">
                <i className="fa-solid fa-layer-group text-purple-400"></i>
                All Composition Layers ({layers.length})
              </span>
              <button
                onClick={() => setShowLayersModal(false)}
                className="text-phoenix-muted hover:text-white cursor-pointer"
              >
                <i className="fa-solid fa-times"></i>
              </button>
            </div>
            <div className="space-y-1.5 max-h-64 overflow-y-auto text-[11px] custom-scrollbar">
              {layers.map((layer) => (
                <div
                  key={layer.id}
                  onClick={() => {
                    setSelectedLayerId(layer.id);
                    setShowLayersModal(false);
                  }}
                  className={`flex items-center justify-between px-3 py-2 rounded border cursor-pointer transition-colors ${
                    selectedLayerId === layer.id
                      ? 'bg-indigo-600/20 border-indigo-500 text-white'
                      : 'bg-phoenix-bg border-phoenix-border text-gray-300 hover:bg-phoenix-hover'
                  }`}
                >
                  <span className="truncate">
                    {layer.id}. {layer.name}
                  </span>
                  <span className="text-[9px] font-mono text-phoenix-muted uppercase bg-black/40 px-2 py-0.5 rounded shrink-0 ml-2">
                    {layer.type}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Top-Center: 3-Tier Semantic Zoom HUD & Topology Mode Switcher */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-[#131722]/90 border border-white/10 px-3 py-1 rounded-full shadow-2xl backdrop-blur-md text-[10px] font-mono">
        <span className="text-sky-400 font-bold hidden xl:inline">{zoomTierLabel}</span>
        <div className="flex items-center gap-1">
          {[
            { label: 'Macro Plan (25%)', z: 30 },
            { label: 'Meso DAG (85%)', z: 85 },
            { label: 'Micro Modifiers (140%)', z: 140 },
          ].map((preset) => (
            <button
              key={preset.label}
              onClick={() => setSemanticZoom(preset.z)}
              className={`px-2 py-0.5 rounded-full transition-all cursor-pointer ${
                Math.abs(semanticZoom - preset.z) < 20
                  ? 'bg-indigo-500 text-white font-bold shadow'
                  : 'bg-black/40 text-slate-400 hover:text-white'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <span className="text-slate-600">|</span>

        <button
          onClick={() => setNodeViewFilter(nodeViewFilter === 'full12' ? 'classic5' : 'full12')}
          className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 hover:bg-amber-500/25 cursor-pointer"
          title="Switch between Full 12-Node PDG+DAG and Classic 5-Node View"
        >
          {nodeViewFilter === 'full12' ? '12-Node PDG+DAG' : 'Classic 5-Node'}
        </button>

        <button
          onClick={() => setShowSearchModal(true)}
          className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
          title="Quick Node Picker (Shift+Spacebar)"
        >
          <i className="fa-solid fa-magnifying-glass mr-1 text-sky-400"></i>
          Shift+Space
        </button>
      </div>

      {/* Right-Edge: Astral Starry Inspector Toggle Handle & Slide-Out Drawer */}
      <div className="absolute right-0 top-1/2 -translate-y-1/2 z-50 flex items-center">
        <button
          onClick={() => setShowAstralProps(!showAstralProps)}
          className="bg-phoenix-panel border-l border-y border-indigo-500/50 text-indigo-300 px-2.5 py-6 rounded-l-xl hover:bg-phoenix-hover transition-all shadow-2xl flex flex-col items-center gap-3 text-xs font-semibold cursor-pointer backdrop-blur"
          title="Toggle Astral Starry Inspector"
        >
          <i
            className={`fa-solid ${
              showAstralProps ? 'fa-chevron-right' : 'fa-chevron-left'
            } text-indigo-400 animate-pulse`}
          ></i>
          <span style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}>
            Astral Inspector
          </span>
        </button>
      </div>

      <div
        className={`absolute top-0 right-0 w-84 h-full astral-starry-drawer z-50 p-4 flex flex-col overflow-y-auto ${
          showAstralProps
            ? 'translate-x-0 opacity-100'
            : 'translate-x-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex justify-between items-center pb-2.5 border-b border-indigo-500/30 mb-3 text-xs font-bold text-white">
          <div className="flex gap-3">
            <button
              onClick={() => setActiveTabPanel('properties')}
              className={`pb-1 transition-colors cursor-pointer ${
                activeTabPanel === 'properties'
                  ? 'text-indigo-400 border-b-2 border-indigo-400 font-bold'
                  : 'text-phoenix-muted hover:text-white'
              }`}
            >
              Properties
            </button>
            <button
              onClick={() => setActiveTabPanel('effects')}
              className={`pb-1 transition-colors cursor-pointer ${
                activeTabPanel === 'effects'
                  ? 'text-indigo-400 border-b-2 border-indigo-400 font-bold'
                  : 'text-phoenix-muted hover:text-white'
              }`}
            >
              Effects Panel
            </button>
            <button
              onClick={() => setActiveTabPanel('behaviors')}
              className={`pb-1 transition-colors cursor-pointer ${
                activeTabPanel === 'behaviors'
                  ? 'text-rose-400 border-b-2 border-rose-400 font-bold'
                  : 'text-phoenix-muted hover:text-white'
              }`}
            >
              Behaviors
            </button>
          </div>
          <button
            onClick={() => setShowAstralProps(false)}
            className="text-phoenix-muted hover:text-white cursor-pointer"
          >
            <i className="fa-solid fa-times"></i>
          </button>
        </div>

        <div className="mb-2">
          <div className="text-[10px] text-indigo-300 uppercase tracking-wider mb-1 font-mono">
            Active Target
          </div>
          <div className="bg-indigo-950/40 border border-indigo-500/30 rounded px-3 py-1.5 text-[11px] font-mono text-indigo-200 shadow-inner truncate">
            {selectedLayer?.name}
          </div>
        </div>

        <ModifierOrderBar />

        <div className="mt-3 flex-1 overflow-y-auto custom-scrollbar">
          {activeTabPanel === 'properties' && <PropertiesUI />}
          {activeTabPanel === 'effects' && <EffectsModifiersUI />}
          {activeTabPanel === 'behaviors' && <BehaviorsUI />}
        </div>
      </div>

      {/* Node Graph Canvas Area (SVG Wires + Draggable Glassmorphic Nodes) */}
      <div className="absolute inset-0 z-10 overflow-auto custom-scrollbar">
        <div
          className="relative min-w-[1440px] min-h-[760px] w-full h-full"
          style={{
            transform:
              semanticZoom < 40
                ? 'scale(0.88)'
                : semanticZoom > 110
                ? 'scale(1.04)'
                : 'scale(1)',
            transformOrigin: 'top left',
            transition: 'transform 0.25s ease',
          }}
        >
          {/* Elastic SVG Cubic Bezier Wires */}
          <svg className="wire-svg">
            <defs>
              {visibleEdges.map((conn) => {
                const pOut = getPortCoords(conn.fromNode, conn.fromRow, true);
                const pIn = getPortCoords(conn.toNode, conn.toRow, false);
                const fromColor = cosmosNodes[conn.fromNode]?.accentColor || '#38bdf8';
                const toColor = cosmosNodes[conn.toNode]?.accentColor || '#818cf8';
                return (
                  <linearGradient
                    key={`grad-${conn.id}`}
                    id={`wire-grad-${conn.id}`}
                    x1={pOut.x}
                    y1={pOut.y}
                    x2={pIn.x}
                    y2={pIn.y}
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor={fromColor} />
                    <stop offset="100%" stopColor={toColor} />
                  </linearGradient>
                );
              })}
              {isWiring && wiringStart && (
                <linearGradient
                  id="wire-grad-active"
                  x1={getPortCoords(wiringStart.node, wiringStart.row, wiringStart.isOutput).x}
                  y1={getPortCoords(wiringStart.node, wiringStart.row, wiringStart.isOutput).y}
                  x2={mousePos.x}
                  y2={mousePos.y}
                  gradientUnits="userSpaceOnUse"
                >
                  <stop
                    offset="0%"
                    stopColor={
                      wiringStart.isOutput
                        ? cosmosNodes[wiringStart.node]?.accentColor || '#38bdf8'
                        : '#ffffff'
                    }
                  />
                  <stop
                    offset="100%"
                    stopColor={
                      wiringStart.isOutput
                        ? '#ffffff'
                        : cosmosNodes[wiringStart.node]?.accentColor || '#38bdf8'
                    }
                  />
                </linearGradient>
              )}
            </defs>

            {visibleEdges.map((conn) => {
              const pOut = getPortCoords(conn.fromNode, conn.fromRow, true);
              const pIn = getPortCoords(conn.toNode, conn.toRow, false);
              const isHovered = hoveredEdgeId === conn.id;
              return (
                <g key={conn.id} className="pointer-events-auto">
                  <path
                    d={drawElasticWire(pOut, pIn)}
                    className="wire-line cursor-pointer"
                    stroke={`url(#wire-grad-${conn.id})`}
                    style={
                      isHovered
                        ? { strokeWidth: '4.5px', filter: 'drop-shadow(0 0 14px #38bdf8)' }
                        : undefined
                    }
                    onMouseEnter={() => setHoveredEdgeId(conn.id)}
                    onMouseLeave={() => setHoveredEdgeId(null)}
                    onDoubleClick={() => removeEdgeConnection(conn.id)}
                  />
                </g>
              );
            })}

            {isWiring &&
              wiringStart &&
              (() => {
                const pStart = getPortCoords(
                  wiringStart.node,
                  wiringStart.row,
                  wiringStart.isOutput
                );
                const pOut = wiringStart.isOutput ? pStart : mousePos;
                const pIn = wiringStart.isOutput ? mousePos : pStart;
                return (
                  <path
                    d={drawElasticWire(pOut, pIn)}
                    stroke="url(#wire-grad-active)"
                    strokeWidth="3"
                    strokeDasharray="6 4"
                    fill="none"
                  />
                );
              })()}
          </svg>

          {/* Render All Visible Nodes */}
          {visibleNodeList.map((node) => {
            const isHighlighted = highlightedNodeId === node.id;
            const layerModifierStages = node.layerId ? modifierPipelines[node.layerId] : null;

            return (
              <div
                key={node.id}
                className={`phoenix-node cosmos-node pointer-events-auto ${
                  isHighlighted ? 'ring-2 ring-sky-400/70' : ''
                }`}
                style={{
                  left: `${node.x}px`,
                  top: `${node.y}px`,
                  width: `${node.width}px`,
                  borderTopColor: node.accentColor,
                }}
                onMouseDown={(e) => handleNodeMouseDown(e, node.id)}
              >
                {/* Node Header */}
                <div className="h-[38px] px-3 border-b border-phoenix-border/60 flex items-center justify-between text-[11px] font-bold node-header bg-black/30 rounded-t-xl">
                  <span className="flex items-center gap-2 text-white truncate">
                    <i className={node.icon} style={{ color: node.accentColor }}></i>
                    <span className="truncate">{node.title}</span>
                  </span>
                  {node.nodeCategory === 'audio' ? (
                    <div className="mini-waveform">
                      <span></span>
                      <span></span>
                      <span></span>
                      <span></span>
                    </div>
                  ) : (
                    <span className="text-[8px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/5 text-slate-400">
                      {node.tier}
                    </span>
                  )}
                </div>

                {/* Node-Specific Interactive Body Rows */}
                {node.id === 'planNode' && (
                  <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px]">
                    <span className="text-phoenix-muted">Shot Plan</span>
                    <span className="font-mono text-amber-300">3 Shots • 9 Tasks</span>
                    <div
                      className="property-port output"
                      style={getPortStyle('planNode', isPortConnected('planNode', 'plan_out', true))}
                      onMouseDown={(e) => startWiringFrom(e, 'planNode', 0, true, 'plan_out')}
                      onMouseUp={() => finishWiringTo('planNode', 0, true, 'plan_out')}
                    />
                  </div>
                )}

                {node.id === 'csvNode' && (
                  <>
                    <div className="relative h-[34px] px-3 border-b border-phoenix-border/30 flex items-center justify-between text-[10px]">
                      <div
                        className="property-port input"
                        style={getPortStyle('csvNode', isPortConnected('csvNode', 'plan_in', false))}
                        onMouseDown={(e) => startWiringFrom(e, 'csvNode', 0, false, 'plan_in')}
                        onMouseUp={() => finishWiringTo('csvNode', 0, false, 'plan_in')}
                      />
                      <span className="text-phoenix-muted">Work Items</span>
                      <div className="flex gap-1">
                        {csvRows.map((row, idx) => (
                          <button
                            key={row.id}
                            onClick={() => selectCsvRow(idx)}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono border cursor-pointer ${
                              selectedCsvRowIndex === idx
                                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300 font-bold'
                                : 'bg-black/40 border-phoenix-border text-slate-400 hover:text-white'
                            }`}
                          >
                            ● {row.lang}
                          </button>
                        ))}
                      </div>
                      <div
                        className="property-port output"
                        style={getPortStyle(
                          'csvNode',
                          isPortConnected('csvNode', 'csv_string_out', true)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'csvNode', 0, true, 'csv_string_out')
                        }
                        onMouseUp={() => finishWiringTo('csvNode', 0, true, 'csv_string_out')}
                      />
                    </div>
                    <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px] font-mono text-amber-300/90">
                      <span className="truncate">{csvRows[selectedCsvRowIndex]?.title}</span>
                      <div
                        className="property-port output"
                        style={getPortStyle(
                          'csvNode',
                          isPortConnected('csvNode', 'csv_accent_out', true)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'csvNode', 1, true, 'csv_accent_out')
                        }
                        onMouseUp={() => finishWiringTo('csvNode', 1, true, 'csv_accent_out')}
                      />
                    </div>
                  </>
                )}

                {node.id === 'media' && (
                  <>
                    <div className="relative h-[34px] px-3 border-b border-phoenix-border/30 flex items-center justify-between text-[10px] group">
                      <span className="text-phoenix-muted group-hover:text-white transition-colors">
                        Out Stream
                      </span>
                      <span className="font-mono text-sky-300/80">1_DeepSpace</span>
                      <div
                        className="property-port output"
                        style={getPortStyle('media', isPortConnected('media', 'out_stream', true))}
                        onMouseDown={(e) => startWiringFrom(e, 'media', 0, true, 'out_stream')}
                        onMouseUp={() => finishWiringTo('media', 0, true, 'out_stream')}
                      />
                    </div>
                    <div className="p-2 bg-black/20 rounded-b-xl flex justify-center">
                      <div
                        style={{
                          resize: 'both',
                          overflow: 'hidden',
                          minWidth: '140px',
                          minHeight: '75px',
                          width: '100%',
                          height: '92px',
                        }}
                        className="border border-sky-500/30 rounded-lg relative flex items-center justify-center bg-[#090b0e] shadow-inner group"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => setIsPlaying(!isPlaying)}
                          className="cursor-pointer"
                        >
                          <i
                            className={`fa-solid ${
                              isPlaying ? 'fa-pause' : 'fa-play'
                            } text-sky-400/50 text-2xl group-hover:text-sky-400 transition-colors drop-shadow-lg`}
                          ></i>
                        </button>
                        <div className="absolute bottom-1.5 right-1.5 bg-black/80 px-1 py-0.5 rounded text-[8px] text-sky-200 font-mono pointer-events-none">
                          1920x1080 • 0-Copy
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {node.id === 'audioNode' && (
                  <>
                    <div className="relative h-[34px] px-3 border-b border-phoenix-border/30 flex items-center justify-between text-[10px] group">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'audioNode',
                          isPortConnected('audioNode', 'audio_gain', false)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'audioNode', 0, false, 'audio_gain')
                        }
                        onMouseUp={() => finishWiringTo('audioNode', 0, false, 'audio_gain')}
                      />
                      <span className="text-phoenix-muted w-12">Gain</span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={layerProperties.audio.gain}
                        onChange={(e) =>
                          setLayerProperties({
                            ...layerProperties,
                            audio: { ...layerProperties.audio, gain: Number(e.target.value) },
                          })
                        }
                        className="w-20 pointer-events-auto"
                      />
                      <span className="text-green-300 font-mono w-6 text-right">
                        {layerProperties.audio.gain}
                      </span>
                      <div
                        className="property-port output"
                        style={getPortStyle(
                          'audioNode',
                          isPortConnected('audioNode', 'audio_amp_out', true)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'audioNode', 0, true, 'audio_amp_out')
                        }
                        onMouseUp={() => finishWiringTo('audioNode', 0, true, 'audio_amp_out')}
                      />
                    </div>
                    <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px] group">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'audioNode',
                          isPortConnected('audioNode', 'audio_eq', false)
                        )}
                        onMouseDown={(e) => startWiringFrom(e, 'audioNode', 1, false, 'audio_eq')}
                        onMouseUp={() => finishWiringTo('audioNode', 1, false, 'audio_eq')}
                      />
                      <span className="text-phoenix-muted w-12">EQ Low</span>
                      <input
                        type="range"
                        min="0"
                        max="10"
                        step="0.1"
                        value={layerProperties.audio.eqLow}
                        onChange={(e) =>
                          setLayerProperties({
                            ...layerProperties,
                            audio: { ...layerProperties.audio, eqLow: Number(e.target.value) },
                          })
                        }
                        className="w-20 pointer-events-auto"
                      />
                      <span className="text-green-300 font-mono w-6 text-right">
                        {layerProperties.audio.eqLow}
                      </span>
                    </div>
                  </>
                )}

                {node.id === 'nullNode' && (
                  <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px]">
                    <span className="text-phoenix-muted">Orbit Scale</span>
                    <input
                      type="range"
                      min="10"
                      max="300"
                      value={layerProperties.nullObj.scale}
                      onChange={(e) => updateProp('nullObj', 'scale', Number(e.target.value))}
                      className="w-20 pointer-events-auto"
                    />
                    <span className="font-mono text-slate-300">
                      {layerProperties.nullObj.scale}%
                    </span>
                    <div
                      className="property-port output"
                      style={getPortStyle(
                        'nullNode',
                        isPortConnected('nullNode', 'parent_mtx_out', true)
                      )}
                      onMouseDown={(e) =>
                        startWiringFrom(e, 'nullNode', 0, true, 'parent_mtx_out')
                      }
                      onMouseUp={() => finishWiringTo('nullNode', 0, true, 'parent_mtx_out')}
                    />
                  </div>
                )}

                {node.id === 'textNode' && (
                  <>
                    <div className="relative h-[34px] px-3 border-b border-phoenix-border/30 flex items-center justify-between text-[10px] group">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'textNode',
                          isPortConnected('textNode', 'text_string', false)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'textNode', 0, false, 'text_string')
                        }
                        onMouseUp={() => finishWiringTo('textNode', 0, false, 'text_string')}
                      />
                      <span className="text-phoenix-muted w-12">String</span>
                      <input
                        type="text"
                        value={layerProperties.text.textContent}
                        onChange={(e) =>
                          setLayerProperties({
                            ...layerProperties,
                            text: { ...layerProperties.text, textContent: e.target.value },
                          })
                        }
                        className="w-28 bg-black/40 border border-phoenix-border rounded px-1.5 py-0.5 text-white pointer-events-auto outline-none focus:border-purple-500 shadow-inner"
                      />
                      <div
                        className="property-port output"
                        style={getPortStyle(
                          'textNode',
                          isPortConnected('textNode', 'text_mesh_out', true)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'textNode', 0, true, 'text_mesh_out')
                        }
                        onMouseUp={() => finishWiringTo('textNode', 0, true, 'text_mesh_out')}
                      />
                    </div>
                    <div className="relative h-[34px] px-3 border-b border-phoenix-border/30 flex items-center justify-between text-[10px] group">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'textNode',
                          isPortConnected('textNode', 'text_size', false)
                        )}
                        onMouseDown={(e) => startWiringFrom(e, 'textNode', 1, false, 'text_size')}
                        onMouseUp={() => finishWiringTo('textNode', 1, false, 'text_size')}
                      />
                      <span className="text-phoenix-muted w-12">Size</span>
                      <input
                        type="range"
                        min="12"
                        max="180"
                        value={layerProperties.text.fontSize}
                        onChange={(e) =>
                          setLayerProperties({
                            ...layerProperties,
                            text: { ...layerProperties.text, fontSize: Number(e.target.value) },
                          })
                        }
                        className="w-20 pointer-events-auto"
                      />
                      <span className="text-purple-300 font-mono w-8 text-right">
                        {layerProperties.text.fontSize}
                      </span>
                    </div>
                    <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px] group">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'textNode',
                          isPortConnected('textNode', 'text_tracking', false)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'textNode', 2, false, 'text_tracking')
                        }
                        onMouseUp={() => finishWiringTo('textNode', 2, false, 'text_tracking')}
                      />
                      <span className="text-phoenix-muted w-12">Tracking</span>
                      <input
                        type="range"
                        min="0"
                        max="500"
                        value={layerProperties.text.tracking}
                        onChange={(e) =>
                          setLayerProperties({
                            ...layerProperties,
                            text: { ...layerProperties.text, tracking: Number(e.target.value) },
                          })
                        }
                        className="w-20 pointer-events-auto"
                      />
                      <span className="text-purple-300 font-mono w-8 text-right">
                        {layerProperties.text.tracking}
                      </span>
                    </div>
                  </>
                )}

                {node.id === 'shapeNode' && (
                  <>
                    <div className="relative h-[34px] px-3 border-b border-phoenix-border/30 flex items-center justify-between text-[10px] group bg-yellow-500/5">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'shapeNode',
                          isPortConnected('shapeNode', 'shape_type', false)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'shapeNode', 0, false, 'shape_type')
                        }
                        onMouseUp={() => finishWiringTo('shapeNode', 0, false, 'shape_type')}
                      />
                      <span className="text-phoenix-muted w-10">Type</span>
                      <div className="flex gap-1 items-center pointer-events-auto">
                        {['Rectangle', 'Ellipse', 'Star'].map((t) => (
                          <button
                            key={t}
                            onClick={() =>
                              setLayerProperties({
                                ...layerProperties,
                                shape: { ...layerProperties.shape, shapeType: t },
                              })
                            }
                            className={`px-1.5 py-0.5 rounded text-[9px] border transition-colors cursor-pointer ${
                              layerProperties.shape.shapeType === t
                                ? 'bg-yellow-500/20 border-yellow-500 text-yellow-300'
                                : 'bg-black/40 border-phoenix-border text-phoenix-muted hover:text-white'
                            }`}
                          >
                            {t.substring(0, 4)}
                          </button>
                        ))}
                      </div>
                      <div
                        className="property-port output"
                        style={getPortStyle(
                          'shapeNode',
                          isPortConnected('shapeNode', 'shape_out', true)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'shapeNode', 0, true, 'shape_out')
                        }
                        onMouseUp={() => finishWiringTo('shapeNode', 0, true, 'shape_out')}
                      />
                    </div>
                    <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px] group">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'shapeNode',
                          isPortConnected('shapeNode', 'shape_scale', false)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'shapeNode', 1, false, 'shape_scale')
                        }
                        onMouseUp={() => finishWiringTo('shapeNode', 1, false, 'shape_scale')}
                      />
                      <span className="text-phoenix-muted w-12">Scale</span>
                      <input
                        type="range"
                        min="0"
                        max="300"
                        value={layerProperties.shape.scale}
                        onChange={(e) =>
                          setLayerProperties({
                            ...layerProperties,
                            shape: { ...layerProperties.shape, scale: Number(e.target.value) },
                          })
                        }
                        className="w-20 pointer-events-auto"
                      />
                      <span className="text-yellow-300 font-mono w-8 text-right">
                        {layerProperties.shape.scale}%
                      </span>
                    </div>
                  </>
                )}

                {node.id === 'lightNode' && (
                  <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px]">
                    <div
                      className="property-port input"
                      style={getPortStyle(
                        'lightNode',
                        isPortConnected('lightNode', 'light_parent_in', false)
                      )}
                      onMouseDown={(e) =>
                        startWiringFrom(e, 'lightNode', 0, false, 'light_parent_in')
                      }
                      onMouseUp={() => finishWiringTo('lightNode', 0, false, 'light_parent_in')}
                    />
                    <span className="text-phoenix-muted">Intensity</span>
                    <input
                      type="range"
                      min="0"
                      max="300"
                      value={layerProperties.light.intensity}
                      onChange={(e) => updateProp('light', 'intensity', Number(e.target.value))}
                      className="w-20 pointer-events-auto"
                    />
                    <span className="text-amber-300 font-mono">
                      {layerProperties.light.intensity}%
                    </span>
                    <div
                      className="property-port output"
                      style={getPortStyle(
                        'lightNode',
                        isPortConnected('lightNode', 'light_out', true)
                      )}
                      onMouseDown={(e) => startWiringFrom(e, 'lightNode', 0, true, 'light_out')}
                      onMouseUp={() => finishWiringTo('lightNode', 0, true, 'light_out')}
                    />
                  </div>
                )}

                {node.id === 'cameraNode' && (
                  <>
                    <div className="relative h-[34px] px-3 border-b border-phoenix-border/30 flex items-center justify-between text-[10px] group">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'cameraNode',
                          isPortConnected('cameraNode', 'cam_focal', false)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'cameraNode', 0, false, 'cam_focal')
                        }
                        onMouseUp={() => finishWiringTo('cameraNode', 0, false, 'cam_focal')}
                      />
                      <span className="text-phoenix-muted w-14">Focal Len</span>
                      <input
                        type="range"
                        min="15"
                        max="200"
                        value={layerProperties.camera.focalLength}
                        onChange={(e) =>
                          setLayerProperties({
                            ...layerProperties,
                            camera: {
                              ...layerProperties.camera,
                              focalLength: Number(e.target.value),
                            },
                          })
                        }
                        className="w-16 pointer-events-auto"
                      />
                      <span className="text-teal-300 font-mono w-9 text-right">
                        {layerProperties.camera.focalLength}mm
                      </span>
                      <div
                        className="property-port output"
                        style={getPortStyle(
                          'cameraNode',
                          isPortConnected('cameraNode', 'cam_out', true)
                        )}
                        onMouseDown={(e) => startWiringFrom(e, 'cameraNode', 0, true, 'cam_out')}
                        onMouseUp={() => finishWiringTo('cameraNode', 0, true, 'cam_out')}
                      />
                    </div>
                    <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px] group">
                      <div
                        className="property-port input"
                        style={getPortStyle(
                          'cameraNode',
                          isPortConnected('cameraNode', 'cam_aperture', false)
                        )}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'cameraNode', 1, false, 'cam_aperture')
                        }
                        onMouseUp={() => finishWiringTo('cameraNode', 1, false, 'cam_aperture')}
                      />
                      <span className="text-phoenix-muted w-14">Aperture</span>
                      <input
                        type="range"
                        min="1.0"
                        max="22.0"
                        step="0.1"
                        value={layerProperties.camera.aperture}
                        onChange={(e) =>
                          setLayerProperties({
                            ...layerProperties,
                            camera: {
                              ...layerProperties.camera,
                              aperture: Number(e.target.value),
                            },
                          })
                        }
                        className="w-16 pointer-events-auto"
                      />
                      <span className="text-teal-300 font-mono w-9 text-right">
                        f/{layerProperties.camera.aperture}
                      </span>
                    </div>
                  </>
                )}

                {node.id === 'scene3dNode' && (
                  <>
                    {['3D Text Mesh', 'Point Light', 'Active Camera'].map((lbl, idx) => (
                      <div
                        key={lbl}
                        className="relative h-[34px] px-3 border-b border-phoenix-border/30 last:border-0 flex items-center justify-between text-[10px]"
                      >
                        <div
                          className="property-port input"
                          style={getPortStyle('scene3dNode', true)}
                          onMouseDown={(e) =>
                            startWiringFrom(
                              e,
                              'scene3dNode',
                              idx,
                              false,
                              node.ports[idx]?.id || 'in'
                            )
                          }
                          onMouseUp={() =>
                            finishWiringTo(
                              'scene3dNode',
                              idx,
                              false,
                              node.ports[idx]?.id || 'in'
                            )
                          }
                        />
                        <span className="text-phoenix-muted">{lbl}</span>
                        {idx === 0 && (
                          <>
                            <span className="font-mono text-sky-300 text-[9px]">Hydra RGBA</span>
                            <div
                              className="property-port output"
                              style={getPortStyle('scene3dNode', true)}
                              onMouseDown={(e) =>
                                startWiringFrom(e, 'scene3dNode', 0, true, 'scene_rgba_out')
                              }
                              onMouseUp={() =>
                                finishWiringTo('scene3dNode', 0, true, 'scene_rgba_out')
                              }
                            />
                          </>
                        )}
                      </div>
                    ))}
                  </>
                )}

                {node.id === 'mergeSpineNode' && (
                  <>
                    {['Bg (Video)', 'Fg1 (Shape)', 'Fg2 (Scene3D)'].map((lbl, idx) => (
                      <div
                        key={lbl}
                        className="relative h-[34px] px-3 border-b border-phoenix-border/30 last:border-0 flex items-center justify-between text-[10px]"
                      >
                        <div
                          className="property-port input"
                          style={getPortStyle('mergeSpineNode', true)}
                          onMouseDown={(e) =>
                            startWiringFrom(
                              e,
                              'mergeSpineNode',
                              idx,
                              false,
                              node.ports[idx]?.id || 'in'
                            )
                          }
                          onMouseUp={() =>
                            finishWiringTo(
                              'mergeSpineNode',
                              idx,
                              false,
                              node.ports[idx]?.id || 'in'
                            )
                          }
                        />
                        <span className="text-phoenix-muted">{lbl}</span>
                        {idx === 0 && (
                          <>
                            <span className="font-mono text-emerald-300 text-[9px]">Comp Out</span>
                            <div
                              className="property-port output"
                              style={getPortStyle('mergeSpineNode', true)}
                              onMouseDown={(e) =>
                                startWiringFrom(e, 'mergeSpineNode', 0, true, 'merge_out')
                              }
                              onMouseUp={() =>
                                finishWiringTo('mergeSpineNode', 0, true, 'merge_out')
                              }
                            />
                          </>
                        )}
                      </div>
                    ))}
                  </>
                )}

                {node.id === 'lutNode' && (
                  <div className="relative h-[34px] px-3 flex items-center justify-between text-[10px]">
                    <div
                      className="property-port input"
                      style={getPortStyle('lutNode', isPortConnected('lutNode', 'lut_in', false))}
                      onMouseDown={(e) => startWiringFrom(e, 'lutNode', 0, false, 'lut_in')}
                      onMouseUp={() => finishWiringTo('lutNode', 0, false, 'lut_in')}
                    />
                    <span className="text-phoenix-muted">Contrast</span>
                    <input
                      type="range"
                      min="-50"
                      max="100"
                      value={layerProperties.adjustment.contrast}
                      onChange={(e) =>
                        updateProp('adjustment', 'contrast', Number(e.target.value))
                      }
                      className="w-18 pointer-events-auto"
                    />
                    <span className="font-mono text-rose-300">
                      +{layerProperties.adjustment.contrast}
                    </span>
                    <div
                      className="property-port output"
                      style={getPortStyle('lutNode', isPortConnected('lutNode', 'lut_out', true))}
                      onMouseDown={(e) => startWiringFrom(e, 'lutNode', 0, true, 'lut_out')}
                      onMouseUp={() => finishWiringTo('lutNode', 0, true, 'lut_out')}
                    />
                  </div>
                )}

                {node.id === 'wedgeOutNode' && (
                  <>
                    <div className="relative h-[34px] px-3 border-b border-phoenix-border/30 flex items-center justify-between text-[10px]">
                      <div
                        className="property-port input"
                        style={getPortStyle('wedgeOutNode', true)}
                        onMouseDown={(e) =>
                          startWiringFrom(e, 'wedgeOutNode', 0, false, 'out_final_in')
                        }
                        onMouseUp={() =>
                          finishWiringTo('wedgeOutNode', 0, false, 'out_final_in')
                        }
                      />
                      <span className="text-phoenix-muted">Outputs</span>
                      <span className="font-mono text-indigo-300 text-[9px]">
                        16:9 • 9:16 • 1:1
                      </span>
                    </div>
                    <div className="p-2 flex justify-center">
                      <button
                        onClick={() => setShowRenderModal(true)}
                        className="w-full py-1 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold hover:bg-indigo-500/35 cursor-pointer"
                      >
                        <i className="fa-solid fa-bolt mr-1 text-sky-400"></i>
                        Wedge Export (9 Files)
                      </button>
                    </div>
                  </>
                )}

                {/* Micro Zoom Tier (>100%): Unfolded Per-Layer Modifier Chips */}
                {semanticZoom > 100 && layerModifierStages && node.layerId && (
                  <div className="px-2.5 py-2 bg-indigo-950/30 border-t border-indigo-500/30 rounded-b-xl space-y-1">
                    <div className="text-[8px] font-mono text-indigo-300 uppercase">
                      Micro LOD: Reorderable Stage Chain
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {layerModifierStages.map((stg, sIdx) => (
                        <button
                          key={stg}
                          onClick={() => {
                            if (sIdx > 1) {
                              reorderLayerModifiers(node.layerId!, sIdx, sIdx - 1);
                            }
                          }}
                          className="px-1.5 py-0.5 rounded bg-black/50 border border-indigo-400/40 text-[8px] font-mono text-white hover:border-sky-400 cursor-pointer"
                          title="Click to shift stage earlier"
                        >
                          {sIdx + 1}.{stg}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom-Left: Collapsible Live 3D Program Preview PiP Monitor */}
      <div className="absolute bottom-3 left-4 z-40">
        {showPipMonitor ? (
          <div className="phoenix-panel w-72 border border-sky-500/40 shadow-2xl overflow-hidden">
            <div className="px-3 py-1.5 bg-phoenix-bg border-b border-phoenix-border flex items-center justify-between text-[10px] font-bold">
              <span className="flex items-center gap-1.5 text-white">
                <i className="fa-solid fa-tv text-sky-400"></i>
                <span>Live 3D Program Preview</span>
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sky-400">{formatTimecode(currentTime)}</span>
                <button
                  onClick={() => setShowPipMonitor(false)}
                  className="text-phoenix-muted hover:text-white cursor-pointer"
                >
                  ─
                </button>
              </div>
            </div>
            <div className="h-36 bg-gradient-to-tr from-indigo-950 via-purple-950 to-black flex flex-col items-center justify-center relative p-3 overflow-hidden">
              <div className="w-32 h-32 bg-purple-500/25 rounded-full blur-2xl absolute animate-pulse" />
              <div
                className="font-black text-center tracking-widest drop-shadow-lg z-10 truncate max-w-full"
                style={{
                  fontFamily: layerProperties.text.fontFamily,
                  fontSize: '18px',
                  color: layerProperties.text.fillColor,
                  WebkitTextStroke: `1px ${layerProperties.text.strokeColor}`,
                }}
              >
                {layerProperties.text.textContent}
              </div>
              <div className="text-[8px] font-mono text-sky-300/80 mt-1 z-10">
                [{csvRows[selectedCsvRowIndex]?.lang}] {csvRows[selectedCsvRowIndex]?.subtitle}
              </div>
              <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[9px] font-mono text-slate-400">
                <button
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  {isPlaying ? '⏸ Pause' : '▶ Play'}
                </button>
                <span className="text-emerald-400">60 FPS • 0-Copy</span>
              </div>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setShowPipMonitor(true)}
            className="phoenix-panel px-3 py-1.5 border border-sky-500/40 text-sky-300 text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <i className="fa-solid fa-tv"></i>
            <span>Show Live 3D PiP Preview</span>
          </button>
        )}
      </div>

      {/* Shift + Spacebar Fuzzy Tool & Node Search Modal */}
      {showSearchModal && (
        <div
          className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm flex items-start justify-center pt-24"
          onClick={() => setShowSearchModal(false)}
        >
          <div
            className="phoenix-panel w-96 p-4 border border-sky-400/50 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-phoenix-border pb-2">
              <i className="fa-solid fa-magnifying-glass text-sky-400"></i>
              <input
                type="text"
                autoFocus
                placeholder="Search DAG & PDG nodes (e.g., CSV, Camera, LUT)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-transparent text-xs text-white outline-none flex-1"
              />
              <span className="text-[9px] font-mono text-slate-500">ESC</span>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1 custom-scrollbar">
              {filteredSearchNodes.map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    setHighlightedNodeId(n.id);
                    if (n.layerId) setSelectedLayerId(n.layerId);
                    setShowSearchModal(false);
                  }}
                  className="px-3 py-2 rounded bg-[#0d0f14] hover:bg-indigo-600/25 border border-white/5 flex items-center justify-between cursor-pointer text-xs"
                >
                  <span className="flex items-center gap-2 text-white font-semibold">
                    <i className={n.icon} style={{ color: n.accentColor }}></i>
                    {n.title}
                  </span>
                  <span className="text-[9px] font-mono text-slate-400 uppercase">{n.tier}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

CosmosWorkspace.displayName = 'CosmosWorkspace';
export default CosmosWorkspace;
