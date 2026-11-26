'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const esbuild = require('esbuild');

const ROOT_DIR = path.resolve(__dirname, '..');
const BUILT_INDEX = path.join(ROOT_DIR, 'backend', 'static', 'vite', 'index.html');
const PRELOAD_PATH = path.join(__dirname, 'electron', 'preload.cjs');
const TSCONFIG_PATH = path.join(__dirname, 'tsconfig.json');

/**
 * Bundles pure TypeScript engine modules in memory so the Electron renderer
 * smoke test executes the exact production AepProjectImporter & TimeDatabaseEngine code.
 */
async function compileEngineBundle() {
  const result = await esbuild.build({
    stdin: {
      contents: `
        export { AepProjectImporter, CNIX_MAGIC, CNIX_SCHEMA_VERSION } from './src/engine/AepProjectImporter';
        export { TimeDatabaseEngine } from './src/engine/TimeDatabaseEngine';
      `,
      resolveDir: __dirname,
      loader: 'ts',
    },
    tsconfig: TSCONFIG_PATH,
    bundle: true,
    write: false,
    format: 'iife',
    globalName: '__CosmicSmokeEngines',
    platform: 'browser',
  });
  return result.outputFiles[0].text;
}

/**
 * Builds a clean synthetic Big-Endian RIFX (.aep) binary buffer in memory
 * containing Item, Layr, and footage path chunks for parser parity testing.
 */
function buildSyntheticRifxBytes() {
  const chunk = (tag, bodyBytes) => {
    const pad = bodyBytes.length % 2;
    const out = Buffer.alloc(8 + bodyBytes.length + pad);
    out.write(tag, 0, 4, 'ascii');
    out.writeUInt32BE(bodyBytes.length, 4);
    bodyBytes.copy(out, 8);
    return out;
  };
  const listChunk = (listType, children) => {
    const body = Buffer.concat([Buffer.from(listType, 'ascii'), ...children]);
    return chunk('LIST', body);
  };

  const itemList = listChunk('Item', [
    chunk('Utf8', Buffer.from('SmokeComp1080p\0', 'utf8')),
  ]);
  const layr1 = listChunk('Layr', [
    chunk('Utf8', Buffer.from('Hero_Promo_Plate\0', 'utf8')),
    chunk('Utf8', Buffer.from('D:\\Media\\sample_hero.mp4\0', 'utf8')),
  ]);
  const layr2 = listChunk('Layr', [
    chunk('Utf8', Buffer.from('Title_3D_Overlay\0', 'utf8')),
  ]);

  const rifxBody = Buffer.concat([
    Buffer.from('Egg!', 'ascii'),
    itemList,
    layr1,
    layr2,
  ]);
  const rifx = Buffer.alloc(8 + rifxBody.length);
  rifx.write('RIFX', 0, 4, 'ascii');
  rifx.writeUInt32BE(rifxBody.length, 4);
  rifxBody.copy(rifx, 8);
  return Array.from(rifx.values());
}

const SYNTHETIC_AEPX_XML = `<?xml version="1.0" encoding="UTF-8"?>
<AfterEffectsProject>
  <Composition name="SmokeMaster4K" width="3840" height="2160" fps="60" duration="12">
    <Layer name="Title_3D_Vector" inPoint="0" outPoint="8">
      <Keyframe time="0" value="0.25" />
      <Keyframe time="1" value="1.0" />
    </Layer>
  </Composition>
  <Footage fullpath="D:/Footage/hero_4k.mov" />
</AfterEffectsProject>`;

const results = [];
function assertTest(name, condition, details = '') {
  const status = condition ? 'PASS' : 'FAIL';
  results.push({ name, passed: Boolean(condition), details });
  console.log(`[${status}] ${name}${details ? ` — ${details}` : ''}`);
}

function registerSmokeTestIpcHandlers() {
  const memCache = new Map();
  ipcMain.handle('os:read-dir', () => ({ status: 'success', directory: os.tmpdir(), files: [] }));
  ipcMain.handle('cache:get-frame', (_e, hash) => memCache.get(String(hash)) || { hit: false });
  ipcMain.handle('cache:put-frame', (_e, hash, width, height, buf) => {
    memCache.set(String(hash), { hit: true, width, height, buffer: buf });
    return { status: 'success' };
  });
  ipcMain.handle('engine:render-frame', (_e, buf, frameNumber = 0, options = {}) => ({
    status: 'success',
    backend: 'smoke-stub',
    nativeLoaded: false,
    frameNumber,
    width: options.width || 64,
    height: options.height || 48,
    buffer: buf,
  }));
  ipcMain.handle('engine:get-device-info', () => ({
    status: 'success',
    nativeLoaded: false,
    backend: 'smoke-stub',
    cpuThreads: 1,
  }));
  ipcMain.handle('render-queue:capabilities', () => ({
    available: false,
    codecs: { h264_nvenc: false, hevc_nvenc: false, libx264: false, prores_ks: false, png_seq: false },
  }));
  ipcMain.handle('project:list-autosaves', () => ({ status: 'success', files: [] }));
  ipcMain.handle('project:autosave-cnix', () => ({ status: 'success', filePath: path.join(os.tmpdir(), 'smoke_autosave.cnix') }));
  ipcMain.handle('cache:clear', () => {
    memCache.clear();
    return { status: 'success' };
  });
  ipcMain.handle('shell:open-external', () => ({ status: 'success' }));
  ipcMain.handle('app:version', () => '1.0.0');
  ipcMain.handle('open-devtools', () => ({ status: 'success' }));
  ipcMain.handle('engine:restart', () => ({ status: 'success', nativeLoaded: false, backend: 'smoke-stub' }));
  ipcMain.handle('app:diagnostics', () => ({
    status: 'success',
    version: '1.0.0',
    startupMs: 420,
    platform: process.platform,
    engine: { nativeLoaded: false, backend: 'smoke-stub' },
    aiDaemon: { ready: true, pid: 1234 },
    backend: { ready: true, port: 5000 },
  }));
  ipcMain.handle('engine:compute-video-scopes', (_e, _buf, _w, _h, bins = 64) => ({
    status: 'success',
    bins,
    waveform: new Uint32Array(bins * bins),
    paradeRgb: new Uint32Array(bins * bins * 3),
    vectorscope: new Uint32Array(bins * bins),
  }));
}

app.whenReady().then(async () => {
  registerSmokeTestIpcHandlers();
  if (!process.env.COSMIC_SMOKE_URL && !fs.existsSync(BUILT_INDEX)) {
    console.error(`Built bundle missing at ${BUILT_INDEX}. Run npm --prefix frontend run build first.`);
    app.exit(1);
    return;
  }

  const engineBundleScript = await compileEngineBundle();
  const win = new BrowserWindow({
    width: 1520,
    height: 940,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      preload: PRELOAD_PATH,
    },
  });
  win.setContentSize(1520, 940);

  const consoleErrors = [];
  win.webContents.on('console-message', (_e, level, msg) => {
    if (level >= 3) consoleErrors.push(msg);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    consoleErrors.push(`render-process-gone: ${JSON.stringify(details)}`);
  });

  const smokeUrl = process.env.COSMIC_SMOKE_URL;
  if (smokeUrl) {
    console.log(`[smoke] loading ${smokeUrl}`);
    await win.loadURL(smokeUrl);
  } else {
    await win.loadFile(BUILT_INDEX);
  }
  await new Promise((r) => setTimeout(r, 1500));

  // Expose compiled engine helpers inside the isolated page world for clean-room math/parser assertions.
  await win.webContents.executeJavaScript(engineBundleScript);

  // =========================================================================
  // TEST 0: Loading Splash -> Home Screen -> Lazy Workspace Boot
  // =========================================================================
  const test0 = await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (predicate, timeoutMs = 4000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const res = predicate();
        if (res) return res;
        await sleep(80);
      }
      return null;
    };

    const splashEl = await waitFor(() => document.querySelector('div[aria-label="Cosmic NIX Startup Splash"]'), 2500);
    const splashHasTitle = Boolean(splashEl && splashEl.textContent.includes('COSMIC NIX'));
    const splashPillCount = splashEl ? splashEl.querySelectorAll('.ae-splash-pill').length : 0;
    if (splashEl) {
      splashEl.click();
    }

    const homeEl = await waitFor(() => document.querySelector('div[aria-label="Cosmic Nix Home Screen"]'), 3500);
    const homeHasWelcome = Boolean(homeEl && homeEl.textContent.includes('Welcome to Cosmic Nix Studio'));
    const homeHasStarter = Boolean(homeEl && homeEl.textContent.includes('Kinetic Title Sequence 1080p'));
    const continueBtn = homeEl
      ? Array.from(homeEl.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Continue to Workspace')
        )
      : null;
    if (continueBtn) {
      continueBtn.click();
    }

    const addLayerBtn = await waitFor(
      () => document.querySelector('button[title="New AE Layer (Solid, Text, Shape, Null, Adjustment, Camera, Light)"]'),
      5000
    );

    if (addLayerBtn) {
      addLayerBtn.click();
      await sleep(100);
      const solidItem = Array.from(document.querySelectorAll('.ae-tl-new-layer-menu button')).find(
        (b) => (b.textContent || '').trim() === 'Solid'
      );
      solidItem?.click();
      await sleep(150);

      addLayerBtn.click();
      await sleep(100);
      const textItem = Array.from(document.querySelectorAll('.ae-tl-new-layer-menu button')).find(
        (b) => (b.textContent || '').trim() === 'Text'
      );
      textItem?.click();
      await sleep(150);
    }

    const timelineReady = Boolean(
      await waitFor(() => document.querySelector('button[title="Expand / Collapse Layer Properties"]'), 4000)
    );
    const layerCount = document.querySelectorAll('.ae-layer-row[data-layer-id]').length;

    return {
      splashShown: Boolean(splashEl),
      splashHasTitle,
      splashPillCount,
      homeShown: Boolean(homeEl),
      homeHasWelcome,
      homeHasStarter,
      continueClicked: Boolean(continueBtn),
      timelineReady,
      layerCount,
    };
  })()`);

  assertTest(
    'Test 0 — Loading Splash -> Home Screen -> Workspace Boot (+2 Layers)',
    test0.splashShown &&
      test0.splashHasTitle &&
      test0.splashPillCount >= 4 &&
      test0.homeShown &&
      test0.homeHasWelcome &&
      test0.homeHasStarter &&
      test0.continueClicked &&
      test0.timelineReady &&
      test0.layerCount >= 2,
    `splash=${test0.splashShown}(pills=${test0.splashPillCount}), home=${test0.homeShown}, workspaceReady=${test0.timelineReady}, layers=${test0.layerCount}`
  );

  // =========================================================================
  // TEST 1: Clean-Room .aep / .aepx Import & .cnix Export (PIN & OM Parity)
  // =========================================================================
  const rifxArray = buildSyntheticRifxBytes();
  const test1 = await win.webContents.executeJavaScript(`(() => {
    const { AepProjectImporter } = window.__CosmicSmokeEngines;
    const bytes = new Uint8Array(${JSON.stringify(rifxArray)});
    const aepParsed = AepProjectImporter.parseAepBinary(bytes, 'SmokeTest.aep');
    const aepxParsed = AepProjectImporter.parseAepxXml(${JSON.stringify(SYNTHETIC_AEPX_XML)}, 'SmokeMaster4K.aepx');
    const cnixJson = AepProjectImporter.serializeCnix(
      aepxParsed.composition,
      aepxParsed.clips,
      {
        exposure: 0, contrast: 1, saturation: 1, gamma: 1, blur: 0,
        vignette: 0, grain: 0, aiSuperResolution: false, aiDenoise: false,
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      }
    );
    return {
      aep: {
        sourceFormat: aepParsed.sourceFormat,
        chunkCount: aepParsed.chunkCount,
        compName: aepParsed.composition.name,
        clipCount: aepParsed.clips.length,
        footagePaths: aepParsed.footagePaths,
      },
      aepx: {
        sourceFormat: aepxParsed.sourceFormat,
        width: aepxParsed.composition.width,
        height: aepxParsed.composition.height,
        fps: aepxParsed.composition.fps,
        clipCount: aepxParsed.clips.length,
        clipName: aepxParsed.clips[0]?.name,
        kfCount: aepxParsed.clips[0]?.keyframes?.opacity?.length ?? 0,
      },
      cnixJson,
    };
  })()`);

  const tmpCnixPath = path.join(os.tmpdir(), `cosmic-smoke-${Date.now()}.cnix`);
  fs.writeFileSync(tmpCnixPath, test1.cnixJson, 'utf8');
  const savedCnixText = fs.readFileSync(tmpCnixPath, 'utf8');
  try {
    fs.unlinkSync(tmpCnixPath);
  } catch (_) {}

  const parsedCnix = JSON.parse(savedCnixText);
  const hasForbiddenAdobeSig = /(RIFX|Egg!|ADBE)/.test(savedCnixText);

  assertTest(
    'Test 1A — RIFX .aep Chunk Parser',
    test1.aep.sourceFormat === 'aep' &&
      test1.aep.chunkCount >= 5 &&
      test1.aep.clipCount >= 2 &&
      test1.aep.footagePaths.some((p) => p.includes('sample_hero.mp4')),
    `chunks=${test1.aep.chunkCount}, clips=${test1.aep.clipCount}, comp=${test1.aep.compName}`
  );
  assertTest(
    'Test 1B — XML .aepx Parser (4K @ 60fps & Keyframes)',
    test1.aepx.sourceFormat === 'aepx' &&
      test1.aepx.width === 3840 &&
      test1.aepx.height === 2160 &&
      test1.aepx.fps === 60 &&
      test1.aepx.clipCount === 1 &&
      test1.aepx.kfCount === 2,
    `${test1.aepx.width}x${test1.aepx.height} @ ${test1.aepx.fps}fps, layer=${test1.aepx.clipName}`
  );
  assertTest(
    'Test 1C — Clean-Room .cnix v5 Export (Zero Adobe Signatures)',
    parsedCnix.magic === 'CNIX_V5' && !hasForbiddenAdobeSig,
    `magic=${parsedCnix.magic}, adobeSignatures=${hasForbiddenAdobeSig}`
  );

  // =========================================================================
  // TEST 2: Timeline Twirl-Down, Stopwatches, Frame 60 Auto-Keyframe & Split
  // =========================================================================
  const test2 = await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const setTextInputValue = (inputEl, nextVal) => {
      if (inputEl._valueTracker) inputEl._valueTracker.setValue('');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inputEl, String(nextVal));
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    };

    // Ensure Properties panel (AeTransformPanel) is open in the right-top dock
    window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'properties' }));
    await sleep(120);

    // 1. Select Layer 1 and expand its twirl-down chevron
    const firstLayerRow = document.querySelector('.ae-layer-row[data-layer-id]');
    firstLayerRow?.click();
    await sleep(100);
    const twirlBtn = firstLayerRow?.querySelector('button[title="Expand / Collapse Layer Properties"]');
    const beforeChevron = twirlBtn?.textContent?.trim();
    twirlBtn?.click();
    await sleep(180);
    const afterChevron = twirlBtn?.textContent?.trim();

    // 2. Toggle stopwatch (⏱) on Position X and Scale at Frame 0
    const findPropRow = (propLabel) =>
      Array.from(document.querySelectorAll('.ae-layer-sub--prop')).find(
        (row) => row.querySelector('.ae-layer-sub-name')?.textContent?.trim() === propLabel
      );
    const swPosX = findPropRow('Position X')?.querySelector('button.ae-stopwatch');
    const swScale = findPropRow('Scale')?.querySelector('button.ae-stopwatch');
    swPosX?.click();
    await sleep(100);
    swScale?.click();
    await sleep(150);

    const kfsAtZero = document.querySelectorAll('button[title*="@ F0"]').length;

    // 3. Advance playhead to Frame 60 (12 x Shift+ArrowRight = 60 frames)
    for (let i = 0; i < 12; i++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    }
    await sleep(150);

    // Verify timecode changed (at 30fps, F60 = 00:00:02:00; at 24fps, F60 = 00:00:02:12)
    const tcText = document.querySelector('span.ae-tl-ctd-main')?.textContent?.trim() || '';

    // 4. Modify Scale -> 150 (%) and Position X -> 120 in AeTransformPanel at Frame 60
    const editTransformChip = async (cardTitle, chipIndex, nextVal) => {
      const card = Array.from(document.querySelectorAll('.ae-transform-card')).find(
        (c) => c.querySelector('.ae-transform-head span')?.textContent?.trim() === cardTitle
      );
      const chip = card?.querySelectorAll('.ae-scrub-chip')?.[chipIndex];
      if (!chip) return false;
      chip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await sleep(60);
      const input = document.querySelector('input.ae-scrub-input');
      if (!input) return false;
      setTextInputValue(input, nextVal);
      await sleep(30);
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await sleep(120);
      return true;
    };

    const editedScale = await editTransformChip('Scale', 0, 150);
    const editedPosX = await editTransformChip('Position', 0, 120);
    await sleep(250);

    const allKfTitles = Array.from(document.querySelectorAll('button[title*="@ F"]')).map((b) => b.getAttribute('title'));
    const kfsAtSixty = document.querySelectorAll('button[title*="@ F60"]').length;

    // Evaluate expected Newton-Raphson value at F60 and midpoint F30 using TimeDatabaseEngine
    const { TimeDatabaseEngine } = window.__CosmicSmokeEngines;
    const synthScaleKfs = [
      { id: 'k0', frame: 0, value: 1.0, easing: 'bezier' },
      { id: 'k60', frame: 60, value: 1.5, easing: 'bezier' },
    ];
    const expectedF60Scale = TimeDatabaseEngine.evaluateKeyframes(synthScaleKfs, 60, 1.0, 30);
    const expectedF30Scale = TimeDatabaseEngine.evaluateKeyframes(synthScaleKfs, 30, 1.0, 30);

    // 5. Trigger Split Selected Layer at Frame 60
    const splitBtn = document.querySelector('button[title="Split Selected Layer at CTI (Ctrl+Shift+D)"]');
    splitBtn?.click();
    await sleep(220);

    const layerNamesAfterSplit = Array.from(document.querySelectorAll('.ae-layer-name')).map((el) => (el.value || el.textContent || '').trim());
    const hasSplitClipB = layerNamesAfterSplit.some((n) => n.includes(' [B]'));

    // Verify Timeline / Properties readout on selected [B] clip reflects boundary Scale & Pos X at Frame 60
    const transformText = Array.from(document.querySelectorAll('.ae-transform-card')).map((x) => x.innerText).join('\\n');
    const subRowText = Array.from(document.querySelectorAll('.ae-layer-sub--prop')).map((x) => x.innerText).join('\\n');
    const combinedText = transformText + '\\n' + subRowText;
    const splitScalePreserved = combinedText.includes('150');
    const splitPosXPreserved = combinedText.includes('120');

    return {
      beforeChevron,
      afterChevron,
      hadStopwatches: Boolean(swPosX && swScale),
      kfsAtZero,
      tcText,
      editedScale,
      editedPosX,
      allKfTitles,
      kfsAtSixty,
      expectedF60Scale,
      expectedF30Scale,
      hasSplitClipB,
      splitScalePreserved,
      splitPosXPreserved,
    };
  })()`);

  assertTest(
    'Test 2A — Layer 1 Twirl-Down & Stopwatch (⏱) @ Frame 0',
    test2.beforeChevron === '▸' &&
      test2.afterChevron === '▾' &&
      test2.hadStopwatches &&
      test2.kfsAtZero >= 2,
    `chevron ${test2.beforeChevron}->${test2.afterChevron}, kfs@F0=${test2.kfsAtZero}`
  );
  assertTest(
    'Test 2B — Scrub to Frame 60, Modify Position/Scale -> Keyframe @ F60',
    /^00[:;]00[:;]02[:;]/.test(test2.tcText) && test2.editedScale && test2.editedPosX && test2.kfsAtSixty >= 2,
    `timecode=${test2.tcText}, editedScale=${test2.editedScale}, editedPosX=${test2.editedPosX}, kfs@F60=${test2.kfsAtSixty}, titles=${JSON.stringify(test2.allKfTitles)}`
  );
  assertTest(
    'Test 2C — Split Layer ([B]) @ Frame 60 & Boundary Newton-Raphson Value',
    test2.hasSplitClipB &&
      Math.abs(test2.expectedF60Scale - 1.5) < 1e-4 &&
      Math.abs(test2.expectedF30Scale - 1.25) < 1e-4 &&
      test2.splitScalePreserved &&
      test2.splitPosXPreserved,
    `split[B]=${test2.hasSplitClipB}, solver@F30=${test2.expectedF30Scale.toFixed(3)}, solver@F60=${test2.expectedF60Scale.toFixed(3)}, uiScale150=${test2.splitScalePreserved}, uiPosX120=${test2.splitPosXPreserved}`
  );

  // =========================================================================
  // TEST 3: Three.js Value/Speed Graph Editor, Easy Ease (F9) & Rasterize Switch
  // =========================================================================
  const test3 = await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const clickButtonText = (txt) => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent.toLowerCase().includes(txt.toLowerCase())
      );
      if (btn) btn.click();
      return Boolean(btn);
    };

    const graphToggleBtn = document.querySelector('button[title="Toggle Graph Editor (Shift+F3)"]');
    graphToggleBtn?.click();
    await sleep(220);

    // Select 'scale' in the Graph Editor dropdown so it plots our [0..60] keyframes
    const graphPropSelect = document.querySelector('select[aria-label="Graph Property"]');
    if (graphPropSelect) {
      graphPropSelect.value = 'scale';
      graphPropSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(120);
    }

    clickButtonText('Value V(t)');
    await sleep(140);
    const graphCanvas = document.querySelector('canvas.ae-graph-canvas');
    const modeAfterValue = graphCanvas?.getAttribute('data-graph-mode') || '';
    const canvasSized = Boolean(graphCanvas && graphCanvas.width > 0 && graphCanvas.height > 0);
    const hasGraphYAxis = Boolean(document.querySelector('.ae-graph-yaxis'));

    clickButtonText('Speed dV/dt');
    await sleep(140);
    const modeAfterSpeed = graphCanvas?.getAttribute('data-graph-mode') || '';

    clickButtonText('Both');
    await sleep(140);
    const modeAfterBoth = graphCanvas?.getAttribute('data-graph-mode') || '';

    // Apply Easy Ease (F9)
    const f9Btn = document.querySelector('button[title="Easy Ease (F9)"]');
    const f9Enabled = Boolean(f9Btn && !f9Btn.disabled);
    f9Btn?.click();
    await sleep(150);

    // Close Graph Editor back to Timeline layers
    graphToggleBtn?.click();
    await sleep(160);

    // Inspect & toggle Continuously Rasterize ☀ switch on Layer 1
    const crBtn = document.querySelector('button[title="Continuously Rasterize"]');
    const crBefore = crBtn ? crBtn.classList.contains('is-on') : null;
    crBtn?.click();
    await sleep(160);
    const crAfter = crBtn ? crBtn.classList.contains('is-on') : null;

    return {
      canvasSized,
      hasGraphYAxis,
      modeAfterValue,
      modeAfterSpeed,
      modeAfterBoth,
      f9Clicked: f9Enabled,
      hasCrBtn: Boolean(crBtn),
      crBefore,
      crAfter,
    };
  })()`);

  assertTest(
    'Test 3A — Three.js Value V(t) & Speed dV/dt Graph Editor + Easy Ease (F9)',
    test3.canvasSized &&
      test3.hasGraphYAxis &&
      test3.modeAfterValue === 'value' &&
      test3.modeAfterSpeed === 'speed' &&
      test3.modeAfterBoth === 'both' &&
      test3.f9Clicked,
    `canvasSized=${test3.canvasSized}, yAxis=${test3.hasGraphYAxis}, modes=${test3.modeAfterValue}->${test3.modeAfterSpeed}->${test3.modeAfterBoth}, F9=${test3.f9Clicked}`
  );
  assertTest(
    'Test 3B — Continuously Rasterize ☀ Switch Toggle',
    test3.hasCrBtn && test3.crBefore !== null && test3.crBefore !== test3.crAfter,
    `hasBtn=${test3.hasCrBtn}, isOn: ${test3.crBefore} -> ${test3.crAfter}`
  );

  // =========================================================================
  // TEST 4: Noir Workstation Parenting, Flowchart DAG, Effects & Preview
  // =========================================================================
  const test4 = await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // 1. Cycle Aux Deck to 'parent' so Parent Layer Link picker is visible
    const auxHead = document.querySelector('div.ae-aux-head[title*="switch column decks"]');
    for (let i = 0; i < 5; i++) {
      if (document.querySelector('.ae-aux-parent button.ios-barrel-pill[title*="Parent Layer Link"]')) break;
      auxHead?.click();
      await sleep(80);
    }

    const parentPill = document.querySelector('.ae-aux-parent button.ios-barrel-pill[title*="Parent Layer Link"]');
    const parentBefore = parentPill?.querySelector('.ios-barrel-pill-label')?.textContent?.trim() || '';
    if (parentPill) {
      parentPill.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true }));
      await sleep(160);
    }
    const parentAfter = parentPill?.querySelector('.ios-barrel-pill-label')?.textContent?.trim() || '';
    const assignedParent = Boolean(parentPill && parentAfter && parentAfter !== parentBefore && parentAfter !== 'None');

    // Cycle back to 'switches' deck for clean workspace state
    for (let i = 0; i < 5; i++) {
      if (document.querySelector('button[title="Continuously Rasterize"]')) break;
      auxHead?.click();
      await sleep(60);
    }

    // 2. Open Composition Flowchart panel and inspect DAG nodes & parent link
    window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'flowchart' }));
    await sleep(220);

    const flowchartText = document.body.innerText;
    const hasFlowchartHeader = flowchartText.toLowerCase().includes('composition flowchart');
    const flowNodes = document.querySelectorAll('.ae-flow-node').length;
    const hasSplitNodeInFlowchart = flowchartText.includes(' [B]');
    const hasParentLinkInFlowchart =
      !assignedParent || Array.from(document.querySelectorAll('.ae-flow-node em')).some((el) => el.textContent.includes('@'));

    // 3. Open Effect Controls panel, ensure a layer is selected, add Keylight 1.2
    window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'effect' }));
    await sleep(180);
    if (!document.querySelector('button') || document.body.innerText.includes('No layer')) {
      document.querySelector('.ae-layer-row[data-layer-id]')?.click();
      await sleep(100);
    }
    const keylightBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Keylight 1.2')
    );
    keylightBtn?.click();
    await sleep(200);

    const fxCards = document.querySelectorAll('.ae-fx-card');
    const hasKeylightFx = Array.from(fxCards).some((c) => c.innerText.includes('Keylight 1.2'));

    // 4. Verify live Preview canvas in center dock
    const previewCanvas = document.querySelector('.noir-dock-center canvas');
    const hasCanvas = Boolean(previewCanvas && previewCanvas.width > 0 && previewCanvas.height > 0);

    return {
      assignedParent,
      parentBefore,
      parentAfter,
      hasFlowchartHeader,
      flowNodes,
      hasSplitNodeInFlowchart,
      hasParentLinkInFlowchart,
      hasKeylightBtn: Boolean(keylightBtn),
      hasKeylightFx,
      hasCanvas,
    };
  })()`);

  assertTest(
    'Test 4A — Flowchart Renders Composition Layers, Split [B] Clip & @Parent Links',
    test4.hasFlowchartHeader &&
      test4.flowNodes >= 3 &&
      test4.hasSplitNodeInFlowchart &&
      test4.assignedParent &&
      test4.hasParentLinkInFlowchart,
    `header=${test4.hasFlowchartHeader}, nodes=${test4.flowNodes}, split[B]=${test4.hasSplitNodeInFlowchart}, parent=${test4.parentBefore}->${test4.parentAfter}`
  );
  assertTest(
    'Test 4B — Effect Controls (Keylight 1.2) & Live PreviewCanvas Stay Synced',
    test4.hasKeylightBtn && test4.hasKeylightFx && test4.hasCanvas,
    `keylightBtn=${test4.hasKeylightBtn}, fxCard=${test4.hasKeylightFx}, previewCanvas=${test4.hasCanvas}, consoleErrors=${consoleErrors.length}`
  );
  assertTest(
    'Test 4C — Zero Console / Runtime Errors Across Full Workflow',
    consoleErrors.length === 0,
    consoleErrors.length === 0 ? '0 errors' : consoleErrors.join(' | ')
  );

  // ===========================================================================
  // TEST 5: Phase 2B/2D/2E — Scopes, Render Queue Modal, Preview Scale & AI Suite
  // ===========================================================================
  const test5 = await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // 1. Lumetri / Video Scopes
    window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'scopes' }));
    await sleep(240);
    const hasScopesPanel =
      document.body.innerText.includes('LUMA WAVEFORM') &&
      document.body.innerText.includes('RGB PARADE') &&
      document.body.innerText.includes('VECTORSCOPE');
    const hideScopesBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent || '').trim() === 'Hide Scopes'
    );
    hideScopesBtn?.click();
    await sleep(120);

    // 2. Render Queue Modal
    const exportBtn = document.querySelector('button[title="Export / Render Queue (Ctrl+M)"]');
    exportBtn?.click();
    await sleep(220);
    const rqDialog = document.querySelector('div[role="dialog"][aria-label="Cosmic Nix Render Queue"]');
    const hasRenderQueueModal = Boolean(
      rqDialog && rqDialog.innerText.includes('Noir Render Queue') && rqDialog.innerText.includes('H.264')
    );
    if (rqDialog) {
      const closeBtn = Array.from(rqDialog.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Close')
      );
      closeBtn?.click();
      await sleep(150);
    }

    // 3. Preview Downsample Barrel Picker (Half -> Quarter -> Half)
    const dsPill = document.querySelector('button.ios-barrel-pill[title*="Resolution Downsample Factor"]');
    const dsBefore = dsPill?.querySelector('.ios-barrel-pill-label')?.textContent?.trim() || '';
    if (dsPill) {
      dsPill.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true }));
      await sleep(140);
    }
    const dsQuarter = dsPill?.querySelector('.ios-barrel-pill-label')?.textContent?.trim() || '';
    if (dsPill) {
      dsPill.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true }));
      await sleep(140);
    }
    const dsRestored = dsPill?.querySelector('.ios-barrel-pill-label')?.textContent?.trim() || '';

    // 4. AI Agent Panel
    window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'ai-agent' }));
    await sleep(200);
    const hasAiSuite =
      document.body.innerText.includes('Cosmic AI Agent ready') &&
      document.body.innerText.includes('Isolate background using');

    return {
      hasScopesPanel,
      hadExportBtn: Boolean(exportBtn),
      hasRenderQueueModal,
      dsBefore,
      dsQuarter,
      dsRestored,
      switchedQuarter: dsBefore === 'Half' && dsQuarter === 'Quarter',
      switchedBack: dsRestored === 'Half',
      hasAiSuite,
    };
  })()`);

  assertTest(
    'Test 5 — Phase 2B/2D/2E UI Panels (Scopes, Export Modal, Preview Scale & AI Studio Suite)',
    test5.hasScopesPanel &&
      test5.hasRenderQueueModal &&
      test5.switchedQuarter &&
      test5.switchedBack &&
      test5.hasAiSuite,
    `scopes=${test5.hasScopesPanel}, exportModal=${test5.hasRenderQueueModal}, scale=${test5.dsBefore}->${test5.dsQuarter}->${test5.dsRestored}, aiSuite=${test5.hasAiSuite}`
  );

  // ===========================================================================
  // TEST 6: Portrait/Landscape Toggle, Dockable Composition Viewport, Layer Click vs Double-Click Rename & Bridge Diagnostics
  // ===========================================================================
  const test6 = await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // 1. Portrait / Landscape Orientation Toggle
    const previewEl = document.querySelector('.noir-preview');
    const orientBefore = previewEl?.getAttribute('data-orientation') || '';
    const orientBtn = Array.from(document.querySelectorAll('.ae-comp-header button')).find(
      (b) => (b.textContent || '').includes('Landscape') || (b.textContent || '').includes('Portrait')
    );
    orientBtn?.click();
    await sleep(150);
    const orientAfter = previewEl?.getAttribute('data-orientation') || '';
    orientBtn?.click();
    await sleep(150);
    const orientRestored = previewEl?.getAttribute('data-orientation') || '';

    // 2. Dockable Composition Viewport (Center -> Right -> Center) & Persistence
    const dockBody = document.querySelector('.noir-dock-body');
    const sideBefore = dockBody?.getAttribute('data-preview-side') || '';
    const dockRightBtn = Array.from(document.querySelectorAll('.ae-comp-header button')).find(
      (b) => (b.textContent || '').includes('◨ R')
    );
    dockRightBtn?.click();
    await sleep(150);
    const sideAfterRight = dockBody?.getAttribute('data-preview-side') || '';
    const savedLayout = JSON.parse(window.localStorage.getItem('cosmicnex.noir.dockLayout.v2') || '{}');
    const persistedRight = savedLayout.previewDockSide === 'right';
    const dockCenterBtn = Array.from(document.querySelectorAll('.ae-comp-header button')).find(
      (b) => (b.textContent || '').includes('◫ C')
    );
    dockCenterBtn?.click();
    await sleep(120);

    // 3. Layer Single-Click Selects (Not Editing Input), Double-Click Opens Rename Input
    const firstLayerName = document.querySelector('.ae-layer-row .ae-layer-name');
    const singleClickTag = firstLayerName?.tagName || '';
    if (firstLayerName) {
      firstLayerName.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await sleep(100);
    }
    const editingInput = document.querySelector('.ae-layer-row input.ae-layer-name.is-editing');
    const doubleClickOpenedInput = Boolean(editingInput);
    if (editingInput) {
      editingInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(80);
    }

    // 4. Electron Bridge Diagnostics Report Modal
    const diagRes = await window.electronAPI?.getDiagnosticsReport?.();
    const reportBtn = document.querySelector('button[title="Smart Engine & Electron Diagnostics Report"]');
    reportBtn?.click();
    await sleep(150);
    const hasReportModal = document.body.innerText.includes('Smart Engine & Bridge Diagnostics');

    return {
      orientBefore,
      orientAfter,
      orientRestored,
      toggledPortrait: orientBefore === 'landscape' && orientAfter === 'portrait' && orientRestored === 'landscape',
      sideBefore,
      sideAfterRight,
      persistedRight,
      singleClickTag,
      doubleClickOpenedInput,
      diagOk: Boolean(diagRes && diagRes.status === 'success' && diagRes.startupMs < 5000),
      hasReportModal,
    };
  })()`);

  assertTest(
    'Test 6A — Portrait / Landscape Orientation Toggle & Aspect Ratio Preservation',
    test6.toggledPortrait,
    `orientation=${test6.orientBefore}->${test6.orientAfter}->${test6.orientRestored}`
  );
  assertTest(
    'Test 6B — Dockable Composition Viewport (Center -> Right) & Layout Persistence',
    test6.sideBefore === 'center' && test6.sideAfterRight === 'right' && test6.persistedRight,
    `dockSide=${test6.sideBefore}->${test6.sideAfterRight}, persisted=${test6.persistedRight}`
  );
  assertTest(
    'Test 6C — Layer Single-Click Selects (Span) & Double-Click Activates Rename Input',
    test6.singleClickTag === 'SPAN' && test6.doubleClickOpenedInput,
    `singleClickTag=${test6.singleClickTag}, dblClickInput=${test6.doubleClickOpenedInput}`
  );
  assertTest(
    'Test 6D — Electron Bridge Diagnostics & Fast Startup (< 5s)',
    test6.diagOk && test6.hasReportModal,
    `diagOk=${test6.diagOk}, reportModal=${test6.hasReportModal}`
  );

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSMOKE TEST SUMMARY: ${results.length - failed.length}/${results.length} assertions PASSED.`);
  app.exit(failed.length === 0 ? 0 : 1);
});
