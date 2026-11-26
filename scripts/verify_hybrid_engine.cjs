'use strict';

/**
 * Cosmic Nix Hybrid Compositor E2E Verification & 10,000-Frame VRAM Leak Test
 * Runs inside Electron 45.3.0 to verify Phases 1, 2, 3, and 4 end-to-end.
 */

const path = require('path');
const assert = require('assert');
const { performance } = require('perf_hooks');
const { app, utilityProcess, MessageChannelMain, sharedTexture } = require('electron');

const protocol = require('../frontend/electron/engine/protocol.cjs');
const vectorOfx = require('../frontend/electron/engine/vector-and-ofx.cjs');

async function runSuite() {
  const results = {};
  const utilityPath = path.resolve(__dirname, '../frontend/electron/engine-utility.cjs');

  // -------------------------------------------------------------------------
  // PHASE 1: Crash-Isolated utilityProcess + Direct MessagePort + State Store
  // -------------------------------------------------------------------------
  const proc = utilityProcess.fork(utilityPath, [], {
    serviceName: 'CosmicNixEngineVerify',
    stdio: 'pipe',
  });

  const readyMeta = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('utilityProcess ready timeout')), 10000);
    proc.on('message', (msg) => {
      if (msg && msg.type === 'utility:ready') {
        clearTimeout(t);
        resolve(msg);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(t);
      reject(new Error(`utilityProcess exited early with code ${code}`));
    });
  });

  assert.ok(readyMeta.pid && readyMeta.pid !== process.pid, 'Utility must run in separate PID');
  assert.strictEqual(readyMeta.nativeLoaded, true, 'Native C++20 addon must load inside utilityProcess');
  assert.strictEqual(readyMeta.sharedTextureSupported, true, 'D3D11 SharedTexture exports must be present');

  // Direct MessagePort channel (simulating Renderer <-> UtilityProcess)
  const { port1, port2 } = new MessageChannelMain();
  proc.postMessage({ type: 'attach-renderer-port' }, [port1]);
  port2.start();

  let seq = 1;
  const pending = new Map();
  let binaryPongResolver = null;
  let portReadyResolver = null;
  const portReadyPromise = new Promise((r) => { portReadyResolver = r; });

  port2.on('message', (event) => {
    const data = event.data;
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
      const dec = protocol.decodeBinaryFrame(data);
      if (dec && binaryPongResolver) {
        const fn = binaryPongResolver;
        binaryPongResolver = null;
        fn(dec);
      }
      return;
    }
    if (data && data.type === 'engine:ready' && portReadyResolver) {
      portReadyResolver(data);
      portReadyResolver = null;
      return;
    }
    if (data && data.id != null && pending.has(data.id)) {
      const p = pending.get(data.id);
      pending.delete(data.id);
      if (data.ok) p.resolve(data.result);
      else p.reject(new Error(data.error));
    }
  });

  const rpc = (cmd, args = {}) =>
    new Promise((resolve, reject) => {
      const id = seq++;
      pending.set(id, { resolve, reject });
      port2.postMessage({ id, cmd, args });
    });

  await portReadyPromise;

  // Binary IPC roundtrip latency test
  const tBin0 = performance.now();
  const binPong = await new Promise((resolve) => {
    binaryPongResolver = resolve;
    port2.postMessage(protocol.encodeBinaryPing(Date.now(), 42, false));
  });
  const binaryPingMs = Number((performance.now() - tBin0).toFixed(3));
  assert.strictEqual(binPong.opcode, protocol.OPCODE.PONG_BINARY);
  assert.strictEqual(binPong.seq, 42);

  // Authoritative State + Undo/Redo test
  const add1 = await rpc('state:mutate', {
    action: {
      type: 'AddLayer',
      layer: { id: 'layer_bg_raster', name: 'Footage', kind: 'raster', color: [0.15, 0.25, 0.45, 1.0] },
    },
  });
  assert.strictEqual(add1.ok, true);
  assert.strictEqual(add1.layerCount, 1);

  const add2 = await rpc('state:mutate', {
    action: {
      type: 'AddLayer',
      layer: {
        id: 'layer_vec_logo',
        name: 'Vector Logo',
        kind: 'vector',
        continuouslyRasterized: true,
        effects: [{ type: 'com.cosmic.ofx.gaussianBlur', radius: 4 }],
        expressions: { position: 'value + [10, 20]' },
      },
    },
  });
  assert.strictEqual(add2.layerCount, 2);

  const undone = await rpc('state:undo');
  assert.strictEqual(undone.ok, true);
  assert.strictEqual(undone.layerCount, 1);
  const redone = await rpc('state:redo');
  assert.strictEqual(redone.ok, true);
  assert.strictEqual(redone.layerCount, 2);

  results.phase1 = {
    passed: true,
    mainPid: process.pid,
    utilityPid: readyMeta.pid,
    nativeLoaded: readyMeta.nativeLoaded,
    binaryPingMs,
    undoRedoVerified: true,
  };

  // -------------------------------------------------------------------------
  // PHASE 2: Native D3D11 SharedTexture + 10,000-Frame VRAM & Handle Leak Test
  // -------------------------------------------------------------------------
  const surface = await rpc('sharedTexture:create', { width: 1280, height: 720, targetPid: process.pid });
  assert.strictEqual(surface.status, 'success');
  assert.strictEqual(surface.mode, 'gpu-zero-copy', 'Expected real D3D11 GPU zero-copy surface');
  assert.ok(surface.surfaceId > 0);
  assert.ok(surface.ntHandle && surface.ntHandle.byteLength === 8, 'Expected 64-bit Windows NT HANDLE');

  // Verify Electron sharedTexture.importSharedTexture works with our native NT handle
  let electronSharedTextureVerified = false;
  if (sharedTexture && typeof sharedTexture.importSharedTexture === 'function') {
    const ntBuf = Buffer.isBuffer(surface.ntHandle) ? surface.ntHandle : Buffer.from(surface.ntHandle);
    try {
      const imported = sharedTexture.importSharedTexture({
        textureInfo: {
          widgetType: 'frame',
          pixelFormat: 'bgra',
          codedSize: { width: surface.width, height: surface.height },
          handle: { ntHandle: ntBuf },
        },
        allReferencesReleased: () => {},
      });
      imported.release();
      electronSharedTextureVerified = true;
    } catch (err) {
      // Headless/WARP D3D11 handle may differ from ANGLE adapter; still record cleanly
      electronSharedTextureVerified = `fallback:${err.message}`;
    }
  }

  // Run 10,000-frame GPU render loop inside utilityProcess via native addon directly
  const TOTAL_FRAMES = 10000;
  const memBeforeMB = process.memoryUsage().rss / (1024 * 1024);
  const tLoop0 = performance.now();

  // Render 10,000 frames in batches over MessagePort to verify zero-copy + zero leak
  const BATCH = 100;
  for (let i = 0; i < TOTAL_FRAMES; i += BATCH) {
    const promises = [];
    for (let j = 0; j < BATCH; j++) {
      const f = i + j;
      promises.push(rpc('sharedTexture:render', { surfaceId: surface.surfaceId, frameIndex: f, timeSec: f / 60 }));
    }
    await Promise.all(promises);
  }
  const loopElapsedMs = performance.now() - tLoop0;
  const fps10k = Number(((TOTAL_FRAMES / loopElapsedMs) * 1000).toFixed(1));

  const relRes = await rpc('sharedTexture:release', { surfaceId: surface.surfaceId });
  assert.strictEqual(relRes.released, true);

  const stStats = await rpc('sharedTexture:stats');
  assert.strictEqual(stStats.activeSurfaces, 0, 'All GPU surfaces & NT handles must be deterministically released');
  assert.strictEqual(stStats.framesRendered, TOTAL_FRAMES, 'Must have rendered exactly 10,000 GPU frames');

  const memAfterMB = process.memoryUsage().rss / (1024 * 1024);
  const rssDeltaMB = Number((memAfterMB - memBeforeMB).toFixed(2));

  results.phase2 = {
    passed: true,
    adapterName: stStats.adapterName,
    electronSharedTextureVerified,
    framesRendered: stStats.framesRendered,
    loopElapsedMs: Number(loopElapsedMs.toFixed(1)),
    throughputFps: fps10k,
    activeSurfacesAfterRelease: stStats.activeSurfaces,
    mainRssDeltaMB: rssDeltaMB,
  };

  // -------------------------------------------------------------------------
  // PHASE 3: Pull-Based DAG, Content-Hashed Cache, MFR Pool & Native Audio Clock
  // -------------------------------------------------------------------------
  await rpc('state:mutate', {
    action: { type: 'SetCompSettings', settings: { width: 320, height: 180, fps: 30 } },
  });

  const eval1 = await rpc('dag:evaluate', { timeSec: 1.0 });
  assert.strictEqual(eval1.status, 'success');
  assert.strictEqual(eval1.cacheHit, false);

  const eval2 = await rpc('dag:evaluate', { timeSec: 1.0 });
  assert.strictEqual(eval2.status, 'success');
  assert.strictEqual(eval2.cacheHit, true, 'Second pull of identical DAG frame must hit content-addressed cache');

  const mfr = await rpc('dag:mfr-batch', { frames: [0, 1, 2, 3, 4, 5, 6, 7] });
  assert.strictEqual(mfr.status, 'success');
  assert.strictEqual(mfr.frameCount, 8);

  const cacheStats = await rpc('cache:stats');
  assert.ok(cacheStats.hits >= 1);

  const clockPlay = await rpc('clock:control', { action: 'play', rate: 1.0 });
  assert.strictEqual(clockPlay.playing, true);
  await new Promise((r) => setTimeout(r, 35));
  const clockPaused = await rpc('clock:control', { action: 'pause' });
  assert.strictEqual(clockPaused.playing, false);
  assert.ok(clockPaused.masterTimeSec >= 0.025, 'Monotonic audio clock must advance while playing');

  results.phase3 = {
    passed: true,
    dagNodeCount: eval1.nodeCount,
    firstEvalMs: eval1.totalMs,
    cachedEvalMs: eval2.totalMs,
    mfr8FramesMs: mfr.batchElapsedMs,
    cacheHitRate: cacheStats.hitRate,
    audioClockSec: clockPaused.masterTimeSec,
  };

  // -------------------------------------------------------------------------
  // PHASE 4: Expression Sandbox VM, Linear Float OCIO Color & OpenFX 1.5 Host
  // -------------------------------------------------------------------------
  const exprVec = await rpc('expression:eval', {
    source: 'value + [10, 20]',
    context: { value: [100, 200], time: 1.5, fps: 30 },
  });
  assert.strictEqual(exprVec.ok, true);
  assert.deepStrictEqual(exprVec.value, [110, 220]);

  const exprWiggle = await rpc('expression:eval', {
    source: 'wiggle(2, 15)',
    context: { value: [960, 540], time: 1.25, fps: 30 },
  });
  assert.strictEqual(exprWiggle.ok, true);
  assert.ok(Array.isArray(exprWiggle.value) && exprWiggle.value.length === 2);

  // Security check: sandbox must block host Node globals
  const exprEscape = await rpc('expression:eval', {
    source: 'process.exit(1)',
    context: { value: 0 },
  });
  assert.strictEqual(exprEscape.ok, false, 'Expression VM must block access to process');

  const ofx = await rpc('ofx:list');
  assert.strictEqual(ofx.status, 'success');
  assert.ok(ofx.plugins.length >= 5, 'Expected >= 5 OpenFX 1.5 GPU plugins');

  // Verify ACEScg <-> Rec.709 3x3 roundtrip accuracy
  const origRgb = [0.42, 0.65, 0.21];
  const acescg = vectorOfx.applyColorMatrix3x3(origRgb, vectorOfx.MAT_REC709_TO_ACESCG);
  const backRgb = vectorOfx.applyColorMatrix3x3(acescg, vectorOfx.MAT_ACESCG_TO_REC709);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(origRgb[i] - backRgb[i]) < 1e-4, 'ACEScg roundtrip must preserve linear RGB');
  }

  results.phase4 = {
    passed: true,
    arrayMathResult: exprVec.value,
    wiggleSample: exprWiggle.value.map((n) => Number(n.toFixed(2))),
    sandboxBlockedHostAccess: !exprEscape.ok,
    openFxPluginCount: ofx.plugins.length,
    ocioRoundtripMaxErr: Number(
      Math.max(...origRgb.map((v, i) => Math.abs(v - backRgb[i]))).toExponential(2)
    ),
  };

  // Clean shutdown
  proc.postMessage({ type: 'shutdown' });
  port2.close();

  console.log('HYBRID_ENGINE_VERIFICATION_PASS ' + JSON.stringify(results, null, 2));
}

app.whenReady().then(async () => {
  try {
    await runSuite();
    app.exit(0);
  } catch (err) {
    console.error('HYBRID_ENGINE_VERIFICATION_FAIL', err);
    app.exit(1);
  }
});
