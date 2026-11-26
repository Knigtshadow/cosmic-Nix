import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import type { Clip, Keyframe, KeyframeEasing } from '@/types/core';
import { GraphMode, SelectedKeyframeRef, TRANSFORM_PROPS, TransformPropSpec } from './types';

interface NoirGraphEditorProps {
  clip: Clip | null;
  graphedProps: Record<string, boolean>;
  timelineWidth: number;
  pxPerFrame: number;
  fps: number;
  selectedKeyframe: SelectedKeyframeRef | null;
  onSelectKeyframe: (ref: SelectedKeyframeRef | null) => void;
  onUpdateKeyframe: (clipId: string, propKey: string, kfId: string, patch: Partial<Keyframe<number>>) => void;
  onApplyEasing: (clipId: string, propKey: string, kfId: string | null, easing: KeyframeEasing) => void;
  onInsertKeyframe?: (clipId: string, propKey: string, frame: number) => void;
  onDeleteKeyframe?: (clipId: string, propKey: string, kfId: string) => void;
  onSeek?: (frame: number) => void;
}

interface GraphPoint {
  x: number;
  y: number;
}

interface HitTarget {
  kind: 'kf' | 'handle-in' | 'handle-out';
  clipId: string;
  propKey: string;
  kf: Keyframe<number>;
  wx: number;
  wy: number;
  minVal: number;
  spanVal: number;
  editableValue: boolean;
}

interface SeriesCurveData {
  prop: TransformPropSpec;
  kfs: Keyframe<number>[];
  valuePts: Array<{ frame: number; yVal: number }>;
  speedPts: Array<{ frame: number; yVal: number }>;
  valMin: number;
  valMax: number;
  valSpan: number;
  spdMin: number;
  spdMax: number;
  spdSpan: number;
}

const GRAPH_HEIGHT = 184;
const PAD_Y = 22;
const SPEED_OVERLAY_HEX = '#f5bd09';

/** Build a thick 2D quad ribbon BufferGeometry for crisp curves across WebGL backends. */
function buildRibbonGeometry(points: GraphPoint[], thickness: number, dashed = false): THREE.BufferGeometry | null {
  if (points.length < 2) return null;

  const positions: number[] = [];
  const half = thickness * 0.5;

  const pushQuad = (a: GraphPoint, b: GraphPoint) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return;
    const nx = (-dy / len) * half;
    const ny = (dx / len) * half;

    positions.push(
      a.x + nx, a.y + ny, 0,
      a.x - nx, a.y - ny, 0,
      b.x + nx, b.y + ny, 0,
      a.x - nx, a.y - ny, 0,
      b.x - nx, b.y - ny, 0,
      b.x + nx, b.y + ny, 0
    );
  };

  if (!dashed) {
    for (let i = 0; i < points.length - 1; i++) {
      pushQuad(points[i], points[i + 1]);
    }
  } else {
    // Emit crisp dash segments along polyline
    const dashLen = 7;
    const gapLen = 5;
    let drawMode = true;
    let remaining = dashLen;

    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      let segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      if (segLen < 1e-4) continue;
      let cursor = 0;

      while (cursor < segLen - 1e-4) {
        const step = Math.min(remaining, segLen - cursor);
        const t0 = cursor / segLen;
        const t1 = (cursor + step) / segLen;
        if (drawMode) {
          pushQuad(
            { x: p0.x + (p1.x - p0.x) * t0, y: p0.y + (p1.y - p0.y) * t0 },
            { x: p0.x + (p1.x - p0.x) * t1, y: p0.y + (p1.y - p0.y) * t1 }
          );
        }
        cursor += step;
        remaining -= step;
        if (remaining <= 1e-4) {
          drawMode = !drawMode;
          remaining = drawMode ? dashLen : gapLen;
        }
      }
    }
  }

  if (positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geom;
}

const NoirGraphEditor: React.FC<NoirGraphEditorProps> = ({
  clip,
  graphedProps,
  timelineWidth,
  pxPerFrame,
  fps,
  selectedKeyframe,
  onSelectKeyframe,
  onUpdateKeyframe,
  onApplyEasing,
  onInsertKeyframe,
  onDeleteKeyframe,
  onSeek,
}) => {
  const [graphMode, setGraphMode] = useState<GraphMode>('value');
  const [autoFit, setAutoFit] = useState(true);
  const [activePropOverride, setActivePropOverride] = useState<string | null>(null);
  const [timeZoom, setTimeZoom] = useState(1);
  const [timePanFrames, setTimePanFrames] = useState(0);
  const [valueZoom, setValueZoom] = useState(1);
  const [valuePan, setValuePan] = useState(0);
  const [stageWidth, setStageWidth] = useState(() => Math.max(240, timelineWidth));

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverReadoutRef = useRef<HTMLDivElement | null>(null);
  const insertFrameBadgeRef = useRef<HTMLSpanElement | null>(null);
  const currentFrameRef = useRef<number>(usePlayheadStore.getState().currentFrame);

  // Three.js scene objects
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const graphGroupRef = useRef<THREE.Group | null>(null);
  const playheadBarRef = useRef<THREE.Mesh | null>(null);
  const playheadCapRef = useRef<THREE.Mesh | null>(null);
  const dynamicDisposablesRef = useRef<Array<{ dispose: () => void }>>([]);
  const rafRenderRef = useRef<number | null>(null);

  const hitTargetsRef = useRef<HitTarget[]>([]);
  const dragRef = useRef<{
    kind: 'kf' | 'handle-in' | 'handle-out' | 'pan';
    clipId: string;
    propKey: string;
    kf?: Keyframe<number>;
    originX: number;
    originY: number;
    minVal: number;
    spanVal: number;
    startTimePan: number;
    startValuePan: number;
  } | null>(null);

  const effectivePxPerFrame = Math.max(0.25, pxPerFrame * timeZoom);

  const worldXForFrame = useCallback(
    (frame: number) => (frame - timePanFrames) * effectivePxPerFrame,
    [effectivePxPerFrame, timePanFrames]
  );

  const frameForWorldX = useCallback(
    (wx: number) => wx / Math.max(0.1, effectivePxPerFrame) + timePanFrames,
    [effectivePxPerFrame, timePanFrames]
  );

  const animatedProps = useMemo<TransformPropSpec[]>(() => {
    if (!clip) return [];
    if (activePropOverride) {
      return TRANSFORM_PROPS.filter((p) => p.key === activePropOverride);
    }
    const withKeys = TRANSFORM_PROPS.filter(
      (p) => (clip.keyframes?.[p.key]?.length ?? 0) >= 1 && (graphedProps[`${clip.id}:${p.key}`] ?? true)
    );
    if (withKeys.length > 0) return withKeys;
    const anyKeys = TRANSFORM_PROPS.filter((p) => (clip.keyframes?.[p.key]?.length ?? 0) >= 1);
    if (anyKeys.length > 0) return anyKeys;
    return TRANSFORM_PROPS.filter((p) => p.key === 'opacity');
  }, [activePropOverride, clip, graphedProps]);

  const seriesList = useMemo<SeriesCurveData[]>(() => {
    if (!clip) return [];
    const safeFps = Math.max(1, fps);

    const computeRange = (vals: number[], fallbackMin: number, fallbackMax: number) => {
      const rawMin = vals.length > 0 ? Math.min(...vals) : fallbackMin;
      const rawMax = vals.length > 0 ? Math.max(...vals) : fallbackMax;
      const rawSpan = rawMax - rawMin;
      const baseMin = autoFit
        ? rawSpan < 1e-4
          ? rawMin - 1
          : rawMin - rawSpan * 0.1
        : Math.min(0, rawMin);
      const baseMax = autoFit
        ? rawSpan < 1e-4
          ? rawMax + 1
          : rawMax + rawSpan * 0.1
        : Math.max(1, rawMax);
      const mid = (baseMin + baseMax) * 0.5 + valuePan;
      const halfSpan = Math.max(0.0005, (baseMax - baseMin) * 0.5 / Math.max(0.15, valueZoom));
      return {
        min: mid - halfSpan,
        max: mid + halfSpan,
        span: Math.max(0.001, halfSpan * 2),
      };
    };

    return animatedProps.map((prop) => {
      const kfs = [...(clip.keyframes?.[prop.key] ?? [])].sort((a, b) => a.frame - b.frame);
      const baseVal = prop.getValue(clip.transform);
      const valuePts: Array<{ frame: number; yVal: number }> = [];
      const speedPts: Array<{ frame: number; yVal: number }> = [];

      if (kfs.length >= 2) {
        if (kfs[0].frame > 0) {
          valuePts.push({ frame: 0, yVal: kfs[0].value });
          valuePts.push({ frame: kfs[0].frame, yVal: kfs[0].value });
          speedPts.push({ frame: 0, yVal: 0 });
          speedPts.push({ frame: kfs[0].frame, yVal: 0 });
        }
        for (let i = 0; i < kfs.length - 1; i++) {
          const seg = TimeDatabaseEngine.sampleSegmentCurve(kfs[i], kfs[i + 1], safeFps, 28);
          seg.forEach((pt, idx) => {
            if (i > 0 && idx === 0) return;
            valuePts.push({ frame: pt.frame, yVal: pt.value });
            speedPts.push({ frame: pt.frame, yVal: pt.speed });
          });
        }
        const lastKf = kfs[kfs.length - 1];
        const endF = Math.max(lastKf.frame + 30, clip.startFrame + clip.durationFrames);
        if (lastKf.frame < endF) {
          valuePts.push({ frame: endF, yVal: lastKf.value });
          speedPts.push({ frame: endF, yVal: 0 });
        }
      } else {
        const singleVal = kfs.length === 1 ? kfs[0].value : baseVal;
        const endF = Math.max(90, clip.startFrame + clip.durationFrames);
        valuePts.push({ frame: 0, yVal: singleVal }, { frame: endF, yVal: singleVal });
        speedPts.push({ frame: 0, yVal: 0 }, { frame: endF, yVal: 0 });
      }

      const kfValues = kfs.map((k) => k.value);
      const kfSpeeds = kfs.map((k) => TimeDatabaseEngine.evaluatePropertySpeed(kfs, k.frame, safeFps));

      const valRange = computeRange(
        [...valuePts.map((p) => p.yVal), ...kfValues],
        baseVal - 1,
        baseVal + 1
      );
      const spdRange = computeRange(
        [...speedPts.map((p) => p.yVal), ...kfSpeeds, 0],
        0,
        1
      );

      return {
        prop,
        kfs,
        valuePts,
        speedPts,
        valMin: valRange.min,
        valMax: valRange.max,
        valSpan: valRange.span,
        spdMin: spdRange.min,
        spdMax: spdRange.max,
        spdSpan: spdRange.span,
      };
    });
  }, [animatedProps, autoFit, clip, fps, valuePan, valueZoom]);

  const scheduleRender = useCallback(() => {
    if (rafRenderRef.current !== null) return;
    rafRenderRef.current = requestAnimationFrame(() => {
      rafRenderRef.current = null;
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    });
  }, []);

  // Measure graph stage width smoothly via ResizeObserver
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const nextW = Math.max(240, Math.round(el.clientWidth || timelineWidth));
      setStageWidth((prev) => (prev === nextW ? prev : nextW));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [timelineWidth]);

  // Initialize Three.js WebGLRenderer, OrthographicCamera, Scene & Playhead mesh once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const w = Math.max(240, stageWidth);
    const camera = new THREE.OrthographicCamera(0, w, GRAPH_HEIGHT, 0, -100, 100);
    camera.position.set(0, 0, 10);

    const graphGroup = new THREE.Group();
    scene.add(graphGroup);

    const playheadGeo = new THREE.PlaneGeometry(1.8, GRAPH_HEIGHT);
    const playheadMat = new THREE.MeshBasicMaterial({ color: 0xf0abfc });
    const playheadBar = new THREE.Mesh(playheadGeo, playheadMat);
    playheadBar.position.set(0, GRAPH_HEIGHT * 0.5, 20);
    scene.add(playheadBar);

    const capGeo = new THREE.PlaneGeometry(7, 7);
    const capMat = new THREE.MeshBasicMaterial({ color: 0xf0abfc });
    const playheadCap = new THREE.Mesh(capGeo, capMat);
    playheadCap.rotation.z = Math.PI / 4;
    playheadCap.position.set(0, GRAPH_HEIGHT - 5, 21);
    scene.add(playheadCap);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    graphGroupRef.current = graphGroup;
    playheadBarRef.current = playheadBar;
    playheadCapRef.current = playheadCap;

    return () => {
      if (rafRenderRef.current !== null) {
        cancelAnimationFrame(rafRenderRef.current);
        rafRenderRef.current = null;
      }
      for (const item of dynamicDisposablesRef.current) {
        item.dispose();
      }
      dynamicDisposablesRef.current = [];
      graphGroup.clear();
      playheadGeo.dispose();
      playheadMat.dispose();
      capGeo.dispose();
      capMat.dispose();
      renderer?.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      graphGroupRef.current = null;
      playheadBarRef.current = null;
      playheadCapRef.current = null;
    };
  }, []);

  // Sync WebGL viewport size & HiDPI scaling (clamped for max framebuffer safety)
  useEffect(() => {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    if (!renderer || !camera) return;

    const w = Math.max(240, stageWidth);
    const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
    const safeDpr = Math.min(rawDpr, 4096 / Math.max(1, w));
    renderer.setPixelRatio(Math.max(1, safeDpr));
    renderer.setSize(w, GRAPH_HEIGHT, false);

    camera.left = 0;
    camera.right = w;
    camera.top = GRAPH_HEIGHT;
    camera.bottom = 0;
    camera.updateProjectionMatrix();

    scheduleRender();
  }, [scheduleRender, stageWidth]);

  // Move ONLY the playhead bar mesh on playhead store updates (0 curve rebuilds, 0 React re-renders)
  const syncPlayheadMesh = useCallback(
    (frame: number) => {
      currentFrameRef.current = frame;
      if (insertFrameBadgeRef.current) {
        insertFrameBadgeRef.current.textContent = String(frame);
      }
      const x = worldXForFrame(frame);
      if (playheadBarRef.current) {
        playheadBarRef.current.position.x = x;
      }
      if (playheadCapRef.current) {
        playheadCapRef.current.position.x = x;
      }
      scheduleRender();
    },
    [scheduleRender, worldXForFrame]
  );

  useEffect(() => {
    syncPlayheadMesh(usePlayheadStore.getState().currentFrame);
    const unsub = usePlayheadStore.subscribe((state, prev) => {
      if (state.currentFrame !== prev.currentFrame) {
        syncPlayheadMesh(state.currentFrame);
      }
    });
    return unsub;
  }, [syncPlayheadMesh]);

  // Rebuild gridlines, curves, diamonds, and tangent handles whenever curve data/view changes
  useEffect(() => {
    const group = graphGroupRef.current;
    if (!group) return;

    for (const item of dynamicDisposablesRef.current) {
      item.dispose();
    }
    dynamicDisposablesRef.current = [];
    group.clear();

    const disposables = dynamicDisposablesRef.current;
    const track = <T extends { dispose: () => void }>(obj: T): T => {
      disposables.push(obj);
      return obj;
    };

    const w = Math.max(240, stageWidth);
    const plotH = Math.max(1, GRAPH_HEIGHT - PAD_Y * 2);
    const toWorldY = (val: number, min: number, span: number) =>
      PAD_Y + ((val - min) / Math.max(1e-5, span)) * plotH;

    // 1. Horizontal value gridlines
    const hLineMat = track(
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06 })
    );
    [0.2, 0.5, 0.8].forEach((ratio) => {
      const y = PAD_Y + ratio * plotH;
      const g = buildRibbonGeometry(
        [{ x: 0, y }, { x: w, y }],
        1
      );
      if (g) {
        track(g);
        const m = new THREE.Mesh(g, hLineMat);
        m.position.z = 0;
        group.add(m);
      }
    });

    // Zero baseline if visible in primary series
    const primary = seriesList[0];
    if (primary) {
      const refMin = graphMode === 'speed' ? primary.spdMin : primary.valMin;
      const refMax = graphMode === 'speed' ? primary.spdMax : primary.valMax;
      const refSpan = graphMode === 'speed' ? primary.spdSpan : primary.valSpan;
      if (0 >= refMin && 0 <= refMax) {
        const y0 = toWorldY(0, refMin, refSpan);
        const zeroMat = track(
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.2 })
        );
        const g0 = buildRibbonGeometry([{ x: 0, y: y0 }, { x: w, y: y0 }], 1.2, true);
        if (g0) {
          track(g0);
          const m0 = new THREE.Mesh(g0, zeroMat);
          m0.position.z = 0.5;
          group.add(m0);
        }
      }
    }

    // 2. Vertical time gridlines
    const vStepFrames =
      effectivePxPerFrame >= 16 ? 5 : effectivePxPerFrame >= 6 ? 10 : effectivePxPerFrame >= 2.5 ? 30 : 60;
    const minFrame = Math.max(0, Math.floor(frameForWorldX(0) / vStepFrames) * vStepFrames);
    const maxFrame = Math.ceil(frameForWorldX(w) / vStepFrames) * vStepFrames;
    const vLineMat = track(
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.045 })
    );
    for (let f = minFrame; f <= maxFrame; f += vStepFrames) {
      const x = worldXForFrame(f);
      if (x < 0 || x > w) continue;
      const vg = buildRibbonGeometry([{ x, y: 0 }, { x, y: GRAPH_HEIGHT }], 1);
      if (vg) {
        track(vg);
        const vm = new THREE.Mesh(vg, vLineMat);
        vm.position.z = 0;
        group.add(vm);
      }
    }

    // 3. Curves, Keyframes, Tangent Handles
    const nextTargets: HitTarget[] = [];
    const safeFps = Math.max(1, fps);

    seriesList.forEach((s) => {
      const showValue = graphMode === 'value' || graphMode === 'both';
      const showSpeed = graphMode === 'speed' || graphMode === 'both';

      // Value V(t) curve
      if (showValue) {
        const valWorldPts = s.valuePts.map((pt) => ({
          x: worldXForFrame(pt.frame),
          y: toWorldY(pt.yVal, s.valMin, s.valSpan),
        }));
        const valRibbon = buildRibbonGeometry(valWorldPts, 2.5, s.kfs.length < 2);
        if (valRibbon) {
          track(valRibbon);
          const mat = track(
            new THREE.MeshBasicMaterial({
              color: new THREE.Color(s.prop.color),
              transparent: s.kfs.length < 2,
              opacity: s.kfs.length < 2 ? 0.68 : 0.96,
            })
          );
          const mesh = new THREE.Mesh(valRibbon, mat);
          mesh.position.z = 3;
          group.add(mesh);
        }
      }

      // Speed dV/dt curve
      if (showSpeed) {
        const spdWorldPts = s.speedPts.map((pt) => ({
          x: worldXForFrame(pt.frame),
          y: toWorldY(pt.yVal, s.spdMin, s.spdSpan),
        }));
        const speedColor = graphMode === 'both' ? SPEED_OVERLAY_HEX : s.prop.color;
        const spdRibbon = buildRibbonGeometry(
          spdWorldPts,
          graphMode === 'both' ? 1.9 : 2.5,
          graphMode === 'both' || s.kfs.length < 2
        );
        if (spdRibbon) {
          track(spdRibbon);
          const mat = track(
            new THREE.MeshBasicMaterial({
              color: new THREE.Color(speedColor),
              transparent: true,
              opacity: graphMode === 'both' ? 0.84 : s.kfs.length < 2 ? 0.68 : 0.96,
            })
          );
          const mesh = new THREE.Mesh(spdRibbon, mat);
          mesh.position.z = 2;
          group.add(mesh);
        }
      }

      // Keyframe diamonds & selected Bezier tangent arms
      const primaryIsValue = graphMode !== 'speed';
      const primaryMin = primaryIsValue ? s.valMin : s.spdMin;
      const primarySpan = primaryIsValue ? s.valSpan : s.spdSpan;
      const dtScale = plotH / Math.max(1e-4, primarySpan);

      s.kfs.forEach((kf) => {
        const cx = worldXForFrame(kf.frame);
        const yVal = primaryIsValue
          ? kf.value
          : TimeDatabaseEngine.evaluatePropertySpeed(s.kfs, kf.frame, safeFps);
        const cy = toWorldY(yVal, primaryMin, primarySpan);
        const isSel =
          selectedKeyframe?.clipId === clip?.id &&
          selectedKeyframe?.propKey === s.prop.key &&
          selectedKeyframe?.keyframeId === kf.id;

        if (isSel && primaryIsValue) {
          const outInf = (kf.outTangent?.influence ?? 33.33) / 100;
          const inInf = (kf.inTangent?.influence ?? 33.33) / 100;
          const outVel = kf.outTangent?.velocity ?? 0;
          const inVel = kf.inTangent?.velocity ?? 0;

          const outHandleX = cx + outInf * 52 * timeZoom;
          const outHandleY = Math.max(8, Math.min(GRAPH_HEIGHT - 8, cy + outVel * 0.25 * dtScale));
          const inHandleX = cx - inInf * 52 * timeZoom;
          const inHandleY = Math.max(8, Math.min(GRAPH_HEIGHT - 8, cy - inVel * 0.25 * dtScale));

          const armMat = track(
            new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.9 })
          );
          const inArmGeo = buildRibbonGeometry(
            [{ x: inHandleX, y: inHandleY }, { x: cx, y: cy }],
            1.4,
            true
          );
          if (inArmGeo) {
            track(inArmGeo);
            const m = new THREE.Mesh(inArmGeo, armMat);
            m.position.z = 5;
            group.add(m);
          }
          const outArmGeo = buildRibbonGeometry(
            [{ x: cx, y: cy }, { x: outHandleX, y: outHandleY }],
            1.4,
            true
          );
          if (outArmGeo) {
            track(outArmGeo);
            const m = new THREE.Mesh(outArmGeo, armMat);
            m.position.z = 5;
            group.add(m);
          }

          const handleGeo = track(new THREE.CircleGeometry(4.2, 18));
          const handleMat = track(new THREE.MeshBasicMaterial({ color: 0xfde68a }));
          const inHandleMesh = new THREE.Mesh(handleGeo, handleMat);
          inHandleMesh.position.set(inHandleX, inHandleY, 8);
          group.add(inHandleMesh);

          const outHandleMesh = new THREE.Mesh(handleGeo, handleMat);
          outHandleMesh.position.set(outHandleX, outHandleY, 8);
          group.add(outHandleMesh);

          if (clip) {
            nextTargets.push(
              {
                kind: 'handle-in',
                clipId: clip.id,
                propKey: s.prop.key,
                kf,
                wx: inHandleX,
                wy: inHandleY,
                minVal: s.valMin,
                spanVal: s.valSpan,
                editableValue: true,
              },
              {
                kind: 'handle-out',
                clipId: clip.id,
                propKey: s.prop.key,
                kf,
                wx: outHandleX,
                wy: outHandleY,
                minVal: s.valMin,
                spanVal: s.valSpan,
                editableValue: true,
              }
            );
          }
        }

        // Diamond border + core
        const size = isSel ? 9.5 : 7.5;
        const borderGeo = track(new THREE.PlaneGeometry(size + 2.5, size + 2.5));
        const borderMat = track(
          new THREE.MeshBasicMaterial({ color: isSel ? 0xffffff : 0x090a10 })
        );
        const borderMesh = new THREE.Mesh(borderGeo, borderMat);
        borderMesh.rotation.z = Math.PI / 4;
        borderMesh.position.set(cx, cy, 6);
        group.add(borderMesh);

        const coreGeo = track(new THREE.PlaneGeometry(size, size));
        const coreMat = track(
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(isSel ? '#fbbf24' : s.prop.color),
          })
        );
        const coreMesh = new THREE.Mesh(coreGeo, coreMat);
        coreMesh.rotation.z = Math.PI / 4;
        coreMesh.position.set(cx, cy, 7);
        group.add(coreMesh);

        if (clip) {
          nextTargets.push({
            kind: 'kf',
            clipId: clip.id,
            propKey: s.prop.key,
            kf,
            wx: cx,
            wy: cy,
            minVal: s.valMin,
            spanVal: s.valSpan,
            editableValue: primaryIsValue,
          });
        }
      });
    });

    hitTargetsRef.current = nextTargets;
    scheduleRender();
  }, [
    clip,
    effectivePxPerFrame,
    fps,
    frameForWorldX,
    graphMode,
    scheduleRender,
    selectedKeyframe,
    seriesList,
    stageWidth,
    timeZoom,
    worldXForFrame,
  ]);

  const activePropKey: string =
    activePropOverride ??
    (selectedKeyframe && selectedKeyframe.clipId === clip?.id ? selectedKeyframe.propKey : null) ??
    seriesList[0]?.prop.key ??
    'opacity';
  const activeKfId =
    selectedKeyframe?.clipId === clip?.id ? selectedKeyframe?.keyframeId : null;

  const findHitTarget = (wx: number, wy: number): HitTarget | null => {
    const targets = hitTargetsRef.current;
    // Check handles before keyframes
    for (const pass of ['handle', 'kf'] as const) {
      let best: HitTarget | null = null;
      let bestDist = 12;
      for (const t of targets) {
        const isHandle = t.kind === 'handle-in' || t.kind === 'handle-out';
        if ((pass === 'handle' && !isHandle) || (pass === 'kf' && isHandle)) continue;
        const d = Math.hypot(t.wx - wx, t.wy - wy);
        if (d <= bestDist) {
          bestDist = d;
          best = t;
        }
      }
      if (best) return best;
    }
    return null;
  };

  const updateHoverReadout = (wx: number | null) => {
    const el = hoverReadoutRef.current;
    if (!el) return;
    if (wx === null || !clip || seriesList.length === 0) {
      el.style.opacity = '0';
      return;
    }
    const f = Math.max(0, Math.round(frameForWorldX(wx)));
    const primary = seriesList[0];
    const v =
      primary.kfs.length > 0
        ? TimeDatabaseEngine.evaluateKeyframes(
            primary.kfs,
            f,
            primary.prop.getValue(clip.transform),
            fps
          )
        : primary.prop.getValue(clip.transform);
    const spd = TimeDatabaseEngine.evaluatePropertySpeed(primary.kfs, f, fps);
    el.textContent = `F${f} · ${primary.prop.label}: ${v.toFixed(2)} | ${spd.toFixed(1)}/s`;
    el.style.opacity = '1';
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const wx = e.clientX - rect.left;
    const wy = GRAPH_HEIGHT - (e.clientY - rect.top);

    // Middle button or Alt+drag pans view
    if (e.button === 1 || e.altKey) {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const primary = seriesList[0];
      dragRef.current = {
        kind: 'pan',
        clipId: clip?.id ?? '',
        propKey: activePropKey,
        originX: e.clientX,
        originY: e.clientY,
        minVal: primary?.valMin ?? 0,
        spanVal: primary?.valSpan ?? 1,
        startTimePan: timePanFrames,
        startValuePan: valuePan,
      };
      return;
    }

    const hit = findHitTarget(wx, wy);
    if (hit) {
      e.stopPropagation();
      onSelectKeyframe({ clipId: hit.clipId, propKey: hit.propKey, keyframeId: hit.kf.id });
      if (hit.editableValue) {
        canvas.setPointerCapture(e.pointerId);
        dragRef.current = {
          kind: hit.kind,
          clipId: hit.clipId,
          propKey: hit.propKey,
          kf: hit.kf,
          originX: e.clientX,
          originY: e.clientY,
          minVal: hit.minVal,
          spanVal: hit.spanVal,
          startTimePan: timePanFrames,
          startValuePan: valuePan,
        };
      }
      return;
    }

    // Empty graph click seeks playhead cleanly
    const clickedFrame = Math.max(0, Math.round(frameForWorldX(wx)));
    if (onSeek) onSeek(clickedFrame);
    else usePlayheadStore.getState().setCurrentFrame(clickedFrame);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const wx = e.clientX - rect.left;
    const wy = GRAPH_HEIGHT - (e.clientY - rect.top);

    const drag = dragRef.current;
    if (!drag) {
      const hit = findHitTarget(wx, wy);
      canvas.style.cursor = hit
        ? hit.kind === 'kf'
          ? 'move'
          : 'grab'
        : 'crosshair';
      updateHoverReadout(wx);
      return;
    }

    const dx = e.clientX - drag.originX;
    const dy = e.clientY - drag.originY;

    if (drag.kind === 'pan') {
      const dFrames = -dx / Math.max(0.25, effectivePxPerFrame);
      const plotH = Math.max(1, GRAPH_HEIGHT - PAD_Y * 2);
      const dVal = (dy / plotH) * drag.spanVal;
      setTimePanFrames(Math.max(-120, drag.startTimePan + dFrames));
      setValuePan(drag.startValuePan + dVal);
      return;
    }

    const kf = drag.kf;
    if (!kf) return;
    const valueDelta = (-dy / Math.max(1, GRAPH_HEIGHT - PAD_Y * 2)) * drag.spanVal;

    if (drag.kind === 'kf') {
      const frameDelta = Math.round(dx / Math.max(0.25, effectivePxPerFrame));
      onUpdateKeyframe(drag.clipId, drag.propKey, kf.id, {
        frame: Math.max(0, kf.frame + frameDelta),
        value: Number((kf.value + valueDelta).toFixed(3)),
      });
    } else if (drag.kind === 'handle-out') {
      const influence = Math.max(5, Math.min(100, (kf.outTangent?.influence ?? 33.33) + dx * 0.6));
      const velocity = Number((valueDelta * 4).toFixed(3));
      onUpdateKeyframe(drag.clipId, drag.propKey, kf.id, {
        easing: 'bezier',
        outTangent: { velocity, influence },
      });
    } else if (drag.kind === 'handle-in') {
      const influence = Math.max(5, Math.min(100, (kf.inTangent?.influence ?? 33.33) - dx * 0.6));
      const velocity = Number((-valueDelta * 4).toFixed(3));
      onUpdateKeyframe(drag.clipId, drag.propKey, kf.id, {
        easing: 'bezier',
        inTangent: { velocity, influence },
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      if (e.shiftKey) {
        setValueZoom((z) => Math.max(0.25, Math.min(8, Number((z * factor).toFixed(3)))));
      } else {
        setTimeZoom((z) => Math.max(0.4, Math.min(6, Number((z * factor).toFixed(3)))));
      }
    }
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!selectedKeyframe) return;
    if (e.key === 'F9') {
      e.preventDefault();
      e.stopPropagation();
      onApplyEasing(
        selectedKeyframe.clipId,
        selectedKeyframe.propKey,
        selectedKeyframe.keyframeId,
        'easeInOut'
      );
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && onDeleteKeyframe) {
      e.preventDefault();
      e.stopPropagation();
      onDeleteKeyframe(
        selectedKeyframe.clipId,
        selectedKeyframe.propKey,
        selectedKeyframe.keyframeId
      );
      onSelectKeyframe(null);
    }
  };

  const handleResetView = () => {
    setAutoFit(true);
    setTimeZoom(1);
    setTimePanFrames(0);
    setValueZoom(1);
    setValuePan(0);
  };

  const primarySeries = seriesList[0] ?? null;
  const axisMin = primarySeries
    ? graphMode === 'speed'
      ? primarySeries.spdMin
      : primarySeries.valMin
    : 0;
  const axisMax = primarySeries
    ? graphMode === 'speed'
      ? primarySeries.spdMax
      : primarySeries.valMax
    : 1;
  const axisMid = (axisMin + axisMax) * 0.5;

  return (
    <div
      className="ae-graph-panel"
      style={{ width: timelineWidth }}
      tabIndex={0}
      onKeyDown={handleStageKeyDown}
    >
      <div className="ae-graph-toolbar">
        <div className="ae-graph-tabs">
          <button
            type="button"
            className={graphMode === 'value' ? 'is-active' : ''}
            onClick={() => setGraphMode('value')}
          >
            Value V(t)
          </button>
          <button
            type="button"
            className={graphMode === 'speed' ? 'is-active' : ''}
            onClick={() => setGraphMode('speed')}
          >
            Speed dV/dt
          </button>
          <button
            type="button"
            className={graphMode === 'both' ? 'is-active' : ''}
            onClick={() => setGraphMode('both')}
          >
            Both
          </button>
        </div>

        <select
          aria-label="Graph Property"
          className="ae-graph-select"
          value={activePropOverride ?? 'all'}
          onChange={(e) => {
            const v = e.target.value;
            setActivePropOverride(v === 'all' ? null : v);
          }}
        >
          <option value="all">All Animated</option>
          {TRANSFORM_PROPS.map((tp) => (
            <option key={tp.key} value={tp.key}>
              {tp.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          className={`ae-graph-pill ${autoFit ? 'is-active' : ''}`}
          onClick={() => setAutoFit((v) => !v)}
          title="Auto-Fit Graph Height"
        >
          Fit Y
        </button>

        <button
          type="button"
          className="ae-graph-pill"
          onClick={handleResetView}
          title="Reset Zoom & Pan"
        >
          Reset View
        </button>

        {/* Compact color-coded property pills */}
        <div className="ae-graph-prop-pills">
          {TRANSFORM_PROPS.map((tp) => {
            const count = clip?.keyframes?.[tp.key]?.length ?? 0;
            const isAct = activePropKey === tp.key;
            return (
              <button
                key={tp.key}
                type="button"
                className={`ae-graph-pill ${isAct ? 'is-active' : ''}`}
                style={{ borderColor: count > 0 ? tp.color : undefined }}
                title={`${tp.label} (${count} keyframes)`}
                onClick={() =>
                  setActivePropOverride((prev) => (prev === tp.key ? null : tp.key))
                }
              >
                <span style={{ color: tp.color, marginRight: 3 }}>●</span>
                {tp.label}
                {count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        {clip && onInsertKeyframe && (
          <button
            type="button"
            className="ae-graph-pill is-active"
            title={`Add ${activePropKey} Keyframe at current frame`}
            onClick={() =>
              onInsertKeyframe(
                clip.id,
                activePropKey,
                currentFrameRef.current ?? usePlayheadStore.getState().currentFrame
              )
            }
          >
            +◆ Keyframe @ F
            <span ref={insertFrameBadgeRef}>{currentFrameRef.current}</span>
          </button>
        )}

        <div className="ae-graph-easings">
          {(
            [
              ['linear', 'Linear'],
              ['easeInOut', 'Easy Ease (F9)'],
              ['easeIn', 'Ease In'],
              ['easeOut', 'Ease Out'],
              ['hold', 'Hold'],
            ] as Array<[KeyframeEasing, string]>
          ).map(([easing, label]) => (
            <button
              key={easing}
              type="button"
              disabled={!clip || !activePropKey}
              onClick={() =>
                clip && activePropKey && onApplyEasing(clip.id, activePropKey, activeKfId ?? null, easing)
              }
              className="ae-graph-pill"
              title={label}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div ref={stageRef} className="ae-graph-stage">
        <canvas
          ref={canvasRef}
          className="ae-graph-canvas"
          data-graph-mode={graphMode}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          onPointerLeave={() => updateHoverReadout(null)}
          onWheel={handleWheel}
          onDoubleClick={(e) => {
            if (!clip || !onInsertKeyframe) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const clickedFrame = Math.max(0, Math.round(frameForWorldX(e.clientX - rect.left)));
            onInsertKeyframe(clip.id, activePropKey, clickedFrame);
          }}
        />

        <div className="ae-graph-overlay">
          {primarySeries && (
            <div className="ae-graph-yaxis">
              <span>{axisMax.toFixed(1)}</span>
              <span>{axisMid.toFixed(1)}</span>
              <span>{axisMin.toFixed(1)}</span>
            </div>
          )}

          {primarySeries && graphMode === 'both' && (
            <div className="ae-graph-yaxis is-speed">
              <span>{primarySeries.spdMax.toFixed(0)}/s</span>
              <span>{primarySeries.spdMin.toFixed(0)}/s</span>
            </div>
          )}

          <div ref={hoverReadoutRef} className="ae-graph-readout" style={{ opacity: 0 }} />

          {!clip && (
            <div className="ae-graph-empty">
              Select or add a layer in the Timeline to inspect &amp; sculpt its Value / Speed curves in the Three.js Graph Editor.
            </div>
          )}

          {clip && seriesList.every((s) => s.kfs.length < 2) && (
            <div className="ae-graph-tip">
              Tip: Click &quot;+◆ Keyframe&quot; or double-click the canvas to add keyframes and sculpt Bezier tangents. Alt+Drag pans; Ctrl+Wheel zooms.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default React.memo(NoirGraphEditor);
