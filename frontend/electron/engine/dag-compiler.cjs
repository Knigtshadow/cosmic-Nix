'use strict';

/**
 * Pull-Based Scene Graph DAG Compiler & Two-Pass SmartFX Evaluator (Phase 3)
 *
 * Compiles a familiar bottom-to-top After Effects Layer Stack into an immutable
 * pull-based Directed Acyclic Graph (DAG):
 *   - Raster layers:                 Source -> Masks -> Effects -> Transform -> Composite
 *   - Continuously rasterized layers: Source -> Transform -> Masks -> Effects -> Composite
 *
 * Two-pass SmartFX pull contract:
 *   Pass 1 (Bounds & Dependencies): Compute Region of Interest (ROI) + transitive hashes.
 *   Pass 2 (Render):                Execute cache-missed nodes via native C++/CUDA pool.
 */

const { performance } = require('perf_hooks');
const { computeTransitiveHash } = require('./frame-cache.cjs');

function interpolateKeyframes(keyframes, timeSec, fallback) {
  if (!Array.isArray(keyframes) || keyframes.length === 0) return fallback;
  if (timeSec <= keyframes[0].time) return keyframes[0].value;
  if (timeSec >= keyframes[keyframes.length - 1].time) return keyframes[keyframes.length - 1].value;

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (timeSec >= a.time && timeSec <= b.time) {
      const span = Math.max(1e-6, b.time - a.time);
      const t = (timeSec - a.time) / span;
      if (typeof a.value === 'number' && typeof b.value === 'number') {
        return a.value + (b.value - a.value) * t;
      }
      if (Array.isArray(a.value) && Array.isArray(b.value)) {
        return a.value.map((v, idx) => v + ((b.value[idx] ?? v) - v) * t);
      }
      return a.value;
    }
  }
  return fallback;
}

function evaluateLayerPropsAtTime(layer, timeSec, fps, expressionModule) {
  const kf = layer.keyframes || {};
  let opacity = interpolateKeyframes(kf.opacity, timeSec, layer.opacity ?? 1.0);
  let position = interpolateKeyframes(kf.position, timeSec, (layer.transform && layer.transform.position) || [0, 0]);
  let scale = interpolateKeyframes(kf.scale, timeSec, (layer.transform && layer.transform.scale) || [1, 1]);
  let rotation = interpolateKeyframes(kf.rotation, timeSec, (layer.transform && layer.transform.rotation) || 0);

  if (expressionModule && layer.expressions) {
    const baseCtx = { time: timeSec, frame: Math.round(timeSec * fps), fps };
    if (layer.expressions.opacity) {
      const res = expressionModule.evaluateExpression(layer.expressions.opacity, { ...baseCtx, value: opacity });
      if (res.ok && typeof res.value === 'number') opacity = res.value;
    }
    if (layer.expressions.position) {
      const res = expressionModule.evaluateExpression(layer.expressions.position, { ...baseCtx, value: position });
      if (res.ok && Array.isArray(res.value)) position = res.value;
    }
    if (layer.expressions.scale) {
      const res = expressionModule.evaluateExpression(layer.expressions.scale, { ...baseCtx, value: scale });
      if (res.ok && Array.isArray(res.value)) scale = res.value;
    }
    if (layer.expressions.rotation) {
      const res = expressionModule.evaluateExpression(layer.expressions.rotation, { ...baseCtx, value: rotation });
      if (res.ok && typeof res.value === 'number') rotation = res.value;
    }
  }

  return {
    opacity: Math.max(0, Math.min(1, Number(opacity) || 0)),
    transform: {
      position,
      scale,
      rotation: Number(rotation) || 0,
      anchor: (layer.transform && layer.transform.anchor) || [0, 0],
    },
  };
}

/**
 * Compiles a bottom-to-top Composition Layer Stack into an immutable pull-based DAG.
 */
function compileLayerStackToDAG(comp, timeSec, expressionModule = null) {
  const width = comp.width || 1920;
  const height = comp.height || 1080;
  const fps = comp.fps || 30;
  const nodes = new Map();
  let nextId = 1;

  const addNode = (op, params, inputs = [], meta = {}) => {
    const id = `n${nextId++}`;
    const node = Object.freeze({
      id,
      op,
      params: Object.freeze({ ...params }),
      inputs: Object.freeze([...inputs]),
      meta: Object.freeze({ ...meta }),
    });
    nodes.set(id, node);
    return id;
  };

  let currentRoot = addNode('CompBackground', {
    width,
    height,
    color: comp.backgroundColor || [0.02, 0.024, 0.043, 1.0],
  });

  const layers = Array.isArray(comp.layers) ? comp.layers : [];
  for (const layer of layers) {
    if (layer.visible === false) continue;
    if (timeSec < (layer.inPoint ?? 0) || timeSec > (layer.outPoint ?? comp.durationSec ?? 10)) {
      continue;
    }

    const evalProps = evaluateLayerPropsAtTime(layer, timeSec, fps, expressionModule);
    const isContinuouslyRasterized = Boolean(
      layer.continuouslyRasterized || layer.kind === 'vector' || layer.kind === 'text'
    );

    // 1. Source Node
    let chain = addNode(
      isContinuouslyRasterized ? 'VectorSource' : 'RasterSource',
      {
        layerId: layer.id,
        kind: layer.kind || 'raster',
        width,
        height,
        color: layer.color || [0.35, 0.55, 0.95, 1.0],
        mediaPath: layer.mediaPath || null,
        vectorShapes: layer.vectorShapes || [],
        // Continuously rasterized vectors bake transform directly during rasterization
        transform: isContinuouslyRasterized ? evalProps.transform : null,
      },
      [],
      { renderOrder: isContinuouslyRasterized ? 'vector-continuous' : 'raster-standard' }
    );

    const applyMasks = () => {
      if (Array.isArray(layer.masks) && layer.masks.length > 0) {
        chain = addNode('MaskStack', { masks: layer.masks }, [chain]);
      }
    };

    const applyEffects = () => {
      if (Array.isArray(layer.effects) && layer.effects.length > 0) {
        for (const fx of layer.effects) {
          if (fx && fx.enabled === false) continue;
          chain = addNode(
            'Effect',
            {
              effectType: fx.type || fx.op || 'exposureContrastSat',
              params: fx.params || fx,
              expandRadius: Number(fx.radius || fx.blur || 0),
            },
            [chain]
          );
        }
      }
    };

    const applyTransform = () => {
      chain = addNode('Transform2D', { transform: evalProps.transform }, [chain]);
    };

    if (isContinuouslyRasterized) {
      // Continuously rasterized vector order: Transform (in VectorSource) -> Masks -> Effects
      applyMasks();
      applyEffects();
    } else {
      // Standard raster order: Masks -> Effects -> Transform
      applyMasks();
      applyEffects();
      applyTransform();
    }

    currentRoot = addNode(
      'CompositeOver',
      {
        blendMode: layer.blendMode || 'normal',
        opacity: evalProps.opacity,
        width,
        height,
      },
      [currentRoot, chain]
    );
  }

  return Object.freeze({
    rootId: currentRoot,
    nodes,
    width,
    height,
    fps,
    timeSec,
  });
}

/**
 * Pass 1 (SmartFX Bounds & Dependencies):
 * Computes required ROI (expanding by effect kernels) and transitive SHA-256 hashes.
 */
function runPass1BoundsAndDeps(dag, targetRoi) {
  const roi = targetRoi || { x: 0, y: 0, width: dag.width, height: dag.height };
  const plan = new Map(); // nodeId -> { roi, hash }

  function visit(nodeId, requestedRoi) {
    const node = dag.nodes.get(nodeId);
    if (!node) return '';

    let upstreamRoi = requestedRoi;
    if (node.op === 'Effect' && node.params.expandRadius > 0) {
      const pad = Math.ceil(node.params.expandRadius * 2);
      upstreamRoi = {
        x: Math.max(0, requestedRoi.x - pad),
        y: Math.max(0, requestedRoi.y - pad),
        width: Math.min(dag.width, requestedRoi.width + pad * 2),
        height: Math.min(dag.height, requestedRoi.height + pad * 2),
      };
    }

    const upstreamHashes = node.inputs.map((inId) => visit(inId, upstreamRoi));
    const hash = computeTransitiveHash(node.op, node.params, dag.timeSec, upstreamHashes);
    plan.set(nodeId, { roi: requestedRoi, hash, upstreamHashes });
    return hash;
  }

  const rootHash = visit(dag.rootId, roi);
  return { rootHash, plan };
}

/**
 * Pass 2 (Render):
 * Pulls through the DAG, reusing content-hashed RAM/NVMe cache entries and
 * dispatching uncached effects/composites to the native C++/CUDA engine.
 */
async function evaluateCompositionFrame({
  comp,
  timeSec = 0,
  roi = null,
  cache = null,
  nativeEngine = null,
  expressionModule = null,
  vectorOfxModule = null,
}) {
  const tStart = performance.now();
  const dag = compileLayerStackToDAG(comp, timeSec, expressionModule);
  const tPass1Start = performance.now();
  const { rootHash, plan } = runPass1BoundsAndDeps(dag, roi);
  const pass1Ms = performance.now() - tPass1Start;

  const tPass2Start = performance.now();
  const width = Math.max(16, Math.min(1920, (roi && roi.width) || dag.width));
  const height = Math.max(16, Math.min(1080, (roi && roi.height) || dag.height));

  // Fast path: root hash cache hit!
  if (cache) {
    const cached = cache.get(rootHash);
    if (cached) {
      return {
        status: 'success',
        cacheHit: true,
        rootHash,
        nodeCount: dag.nodes.size,
        width: cached.width,
        height: cached.height,
        pass1Ms: Number(pass1Ms.toFixed(3)),
        pass2Ms: 0,
        totalMs: Number((performance.now() - tStart).toFixed(3)),
        buffer: cached.buffer,
      };
    }
  }

  async function renderNode(nodeId) {
    const node = dag.nodes.get(nodeId);
    const meta = plan.get(nodeId);
    if (cache && meta) {
      const hit = cache.get(meta.hash);
      if (hit) return hit.buffer;
    }

    let outBuf = null;
    if (node.op === 'CompBackground') {
      outBuf = new Uint8Array(width * height * 4);
      const [r, g, b, a] = node.params.color || [0.02, 0.024, 0.043, 1.0];
      const R = Math.round(r * 255);
      const G = Math.round(g * 255);
      const B = Math.round(b * 255);
      const A = Math.round(a * 255);
      for (let i = 0; i < outBuf.length; i += 4) {
        outBuf[i] = R;
        outBuf[i + 1] = G;
        outBuf[i + 2] = B;
        outBuf[i + 3] = A;
      }
    } else if (node.op === 'VectorSource' && vectorOfxModule) {
      outBuf = vectorOfxModule.rasterizeVectorLayer(width, height, node.params);
    } else if (node.op === 'RasterSource' || node.op === 'VectorSource') {
      outBuf = new Uint8Array(width * height * 4);
      const [r, g, b, a] = node.params.color || [0.35, 0.55, 0.95, 1.0];
      const R = Math.round(r * 255);
      const G = Math.round(g * 255);
      const B = Math.round(b * 255);
      const A = Math.round(a * 255);
      for (let i = 0; i < outBuf.length; i += 4) {
        outBuf[i] = R;
        outBuf[i + 1] = G;
        outBuf[i + 2] = B;
        outBuf[i + 3] = A;
      }
    } else if (node.op === 'Effect') {
      const src = await renderNode(node.inputs[0]);
      outBuf = new Uint8Array(src);
      const fxNode = vectorOfxModule
        ? vectorOfxModule.compileOpenFXToNativeNode(node.params.effectType, node.params.params)
        : { op: node.params.effectType, ...node.params.params };
      if (nativeEngine && typeof nativeEngine.processEffectGraphAsync === 'function') {
        await nativeEngine.processEffectGraphAsync(
          Buffer.from(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength),
          width,
          height,
          Math.round(timeSec * dag.fps),
          [fxNode],
          { backend: 'auto' }
        );
      }
    } else if (node.op === 'CompositeOver') {
      const [baseBuf, topBuf] = await Promise.all([
        renderNode(node.inputs[0]),
        renderNode(node.inputs[1]),
      ]);
      outBuf = new Uint8Array(baseBuf);
      if (nativeEngine && typeof nativeEngine.compositeLayersAsync === 'function') {
        await nativeEngine.compositeLayersAsync(
          Buffer.from(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength),
          width,
          height,
          [
            {
              buffer: Buffer.from(topBuf.buffer, topBuf.byteOffset, topBuf.byteLength),
              opacity: node.params.opacity,
              blendMode: node.params.blendMode,
            },
          ]
        );
      }
    } else {
      // Pass-through for Transform2D / MaskStack
      outBuf = node.inputs.length > 0 ? await renderNode(node.inputs[0]) : new Uint8Array(width * height * 4);
    }

    if (cache && meta && outBuf) {
      cache.set(meta.hash, outBuf, { width, height, format: 'rgba8' });
    }
    return outBuf;
  }

  const finalBuffer = await renderNode(dag.rootId);
  const pass2Ms = performance.now() - tPass2Start;

  return {
    status: 'success',
    cacheHit: false,
    rootHash,
    nodeCount: dag.nodes.size,
    width,
    height,
    pass1Ms: Number(pass1Ms.toFixed(3)),
    pass2Ms: Number(pass2Ms.toFixed(3)),
    totalMs: Number((performance.now() - tStart).toFixed(3)),
    buffer: finalBuffer,
  };
}

/**
 * Multi-Frame Rendering (MFR) Concurrent Batch Evaluator:
 * Evaluates multiple frames concurrently across the native C++/CUDA async pool.
 */
async function evaluateMultiFrameBatch({
  comp,
  frames = [0, 1, 2, 3],
  cache = null,
  nativeEngine = null,
  expressionModule = null,
  vectorOfxModule = null,
}) {
  const t0 = performance.now();
  const fps = (comp && comp.fps) || 30;
  const results = await Promise.all(
    frames.map((frameNum) =>
      evaluateCompositionFrame({
        comp,
        timeSec: frameNum / fps,
        cache,
        nativeEngine,
        expressionModule,
        vectorOfxModule,
      }).then((r) => ({
        frame: frameNum,
        cacheHit: r.cacheHit,
        rootHash: r.rootHash,
        pass1Ms: r.pass1Ms,
        pass2Ms: r.pass2Ms,
        totalMs: r.totalMs,
      }))
    )
  );
  return {
    status: 'success',
    frameCount: results.length,
    batchElapsedMs: Number((performance.now() - t0).toFixed(3)),
    frames: results,
  };
}

module.exports = {
  compileLayerStackToDAG,
  runPass1BoundsAndDeps,
  evaluateCompositionFrame,
  evaluateMultiFrameBatch,
};
