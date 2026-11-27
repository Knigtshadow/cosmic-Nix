const {
  app,
  BrowserWindow,
  ipcMain,
  session,
  dialog,
  shell,
  utilityProcess,
  MessageChannelMain,
  sharedTexture,
} = require('electron');
const { NixEngineManager } = require('./nix/nix-engine.cjs');
const { NixFrameStreamer } = require('./nix/frame-stream.cjs');
const { NixExportPipeline } = require('./nix/hw-encoder.cjs');
const { NixWatchFolder } = require('./nix/watch-folder.cjs');
const { relinkProject, collectProject } = require('./nix/project-relinker.cjs');
const { NixMcpManager } = require('./nix/mcp-manager.cjs');
const { checkForUpdates } = require('./nix/updater.cjs');
const { assertTrustedSender, assertSafeCommand } = require('./nix/security.cjs');
const { performance } = require('perf_hooks');
const startupTimer = { start: performance.now() };


// Windows derives the user-data directory (%APPDATA%\<name>) from app.getName(),
// which defaults to the npm package name ("cosmic-nix-frontend"). Pin it so
// projects, uploads, renders and logs live under "Cosmic Nix".
app.setName('Cosmic Nix');

const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const http = require('http');
const net = require('net');
const zlib = require('zlib');
const { promisify } = require('util');
const { spawn, spawnSync, execFile, execFileSync } = require('child_process');

const execFileAsync = promisify(execFile);

const deflateRawAsync = promisify(zlib.deflateRaw);
const inflateRawAsync = promisify(zlib.inflateRaw);

function resolveAppVersion() {
  const reported = app.getVersion();
  // When launched as `electron electron/main.cjs` (dev) Electron reports its
  // own version; prefer the app's package.json version in that case.
  if (reported && reported !== process.versions.electron) return reported;
  try {
    return require('../package.json').version || '1.0.0';
  } catch (_) {
    return '1.0.0';
  }
}

const DEV_SERVER_URL = 'http://localhost:5173';
const AI_DAEMON_HOST = '127.0.0.1';
const AI_DAEMON_PORT = 5555;
const MEDIA_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.wav',
  '.mp3',
  '.ogg',
  '.flac',
  '.aac',
  '.m4a',
  '.aep',
  '.aepx',
  '.cnix',
]);

let aiDaemonProcess = null;
let aiDaemonReady = false;
let aiDaemonLastError = null;

// ---------------------------------------------------------------------------
// 1. Crash-Isolated Utility Process Supervisor (Native Engine + State Spine)
//    Never loads cosmic_engine.node in Main or Renderer so GPU/codec faults
//    cannot kill the Electron shell or UI.
// ---------------------------------------------------------------------------
let engineUtilityProc = null;
let engineUtilityReady = false;
let engineUtilityMeta = {
  pid: null,
  nativeLoaded: false,
  addonPath: null,
  fallbackReason: 'Utility process starting',
  sharedTextureSupported: false,
};
let engineRpcSeq = 1;
const engineRpcPending = new Map();
let engineUtilityReadyResolvers = [];
let engineShuttingDown = false;
const activeWindowsForPort = new Set();

function resolveUtilityScriptPath() {
  const candidates = [
    path.join(__dirname, 'engine-utility.cjs'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked/electron/engine-utility.cjs'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function attachDirectPortToWindow(win) {
  if (!win || win.isDestroyed() || !engineUtilityProc) return;
  try {
    const { port1, port2 } = new MessageChannelMain();
    engineUtilityProc.postMessage({ type: 'attach-renderer-port' }, [port1]);
    win.webContents.postMessage('engine:port', { pid: engineUtilityMeta.pid }, [port2]);
  } catch (err) {
    console.warn('[Cosmic Nix] Failed to attach direct MessagePort to renderer:', err.message);
  }
}

function startEngineUtilityProcess() {
  if (engineUtilityProc) return engineUtilityProc;
  const scriptPath = resolveUtilityScriptPath();
  engineUtilityReady = false;

  const proc = utilityProcess.fork(scriptPath, [], {
    serviceName: 'CosmicNixEngine',
    env: {
      ...process.env,
      COSMIC_RESOURCES_PATH: process.resourcesPath || '',
    },
    stdio: 'pipe',
  });
  engineUtilityProc = proc;

  if (proc.stderr) {
    proc.stderr.on('data', (chunk) => {
      const msg = chunk.toString('utf8').trim();
      if (msg) console.warn(`[EngineUtility stderr] ${msg}`);
    });
  }

  proc.on('message', (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'utility:ready') {
      engineUtilityReady = true;
      engineUtilityMeta = {
        pid: msg.pid || proc.pid || null,
        nativeLoaded: Boolean(msg.nativeLoaded),
        addonPath: msg.addonPath || null,
        fallbackReason: msg.fallbackReason || null,
        sharedTextureSupported: Boolean(msg.sharedTextureSupported),
      };
      const resolvers = engineUtilityReadyResolvers;
      engineUtilityReadyResolvers = [];
      for (const r of resolvers) r(engineUtilityMeta);

      for (const win of activeWindowsForPort) {
        if (!win.isDestroyed()) attachDirectPortToWindow(win);
      }
      return;
    }

    if (msg.type === 'rpc-reply' && msg.id != null) {
      const pending = engineRpcPending.get(msg.id);
      if (pending) {
        engineRpcPending.delete(msg.id);
        clearTimeout(pending.timer);
        if (msg.ok) pending.resolve(msg.result);
        else pending.reject(new Error(msg.error || 'Engine utility RPC error'));
      }
    }
  });

  proc.on('exit', (code) => {
    const wasCurrent = engineUtilityProc === proc;
    if (wasCurrent) {
      engineUtilityProc = null;
      engineUtilityReady = false;
    }
    for (const [id, pending] of engineRpcPending.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(`Engine utility process exited (code ${code})`));
      engineRpcPending.delete(id);
    }
    if (wasCurrent && !engineShuttingDown) {
      console.warn(`[Cosmic Nix] Engine utility exited (code=${code}); auto-restarting...`);
      setTimeout(() => {
        if (!engineShuttingDown) startEngineUtilityProcess();
      }, 250);
    }
  });

  return proc;
}

function waitForEngineUtility(timeoutMs = 10000) {
  if (!engineUtilityProc) startEngineUtilityProcess();
  if (engineUtilityReady) return Promise.resolve(engineUtilityMeta);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Engine utility did not become ready within ${timeoutMs}ms`));
    }, timeoutMs);
    engineUtilityReadyResolvers.push((meta) => {
      clearTimeout(timer);
      resolve(meta);
    });
  });
}

async function callUtilityEngine(cmd, args = {}, timeoutMs = 30000) {
  await waitForEngineUtility();
  if (!engineUtilityProc) {
    throw new Error('Engine utility process is not running');
  }
  const id = engineRpcSeq++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      engineRpcPending.delete(id);
      reject(new Error(`Engine utility RPC '${cmd}' timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    engineRpcPending.set(id, { resolve, reject, timer });
    try {
      engineUtilityProc.postMessage({ type: 'rpc', id, cmd, args });
    } catch (err) {
      clearTimeout(timer);
      engineRpcPending.delete(id);
      reject(err);
    }
  });
}

function stopEngineUtilityProcess() {
  engineShuttingDown = true;
  if (!engineUtilityProc) return;
  const proc = engineUtilityProc;
  engineUtilityProc = null;
  engineUtilityReady = false;
  try {
    proc.postMessage({ type: 'shutdown' });
  } catch (_) {}
  try {
    proc.kill();
  } catch (_) {}
}

// Compatibility metadata proxy for diagnostics / boot probe
const cosmicEngine = {
  get isFallback() {
    return !engineUtilityMeta.nativeLoaded;
  },
  get addonPath() {
    return engineUtilityMeta.addonPath;
  },
  get fallbackReason() {
    return engineUtilityMeta.fallbackReason;
  },
  shutdown() {
    stopEngineUtilityProcess();
    return true;
  },
};

// ---------------------------------------------------------------------------
// 2. Python AI Daemon Process Lifecycle & ZeroMQ (ZMTP 3.0) Bridge
// ---------------------------------------------------------------------------
function resolveDaemonScriptPath() {
  const candidates = [
    path.resolve(__dirname, '../../backend/ai_daemon/cosmic_ai_daemon.py'),
    path.join(process.resourcesPath || '', 'ai_daemon/cosmic_ai_daemon.py'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function canExecutePython(exe, checkScript, timeoutMs = 4000) {
  try {
    execFileSync(exe, ['-c', checkScript], {
      stdio: 'ignore',
      timeout: timeoutMs,
      windowsHide: true,
    });
    return true;
  } catch (_) {
    return false;
  }
}

function canExecutePythonAsync(exe, checkScript, timeoutMs = 5000) {
  return new Promise((resolve) => {
    execFile(
      exe,
      ['-c', checkScript],
      { timeout: timeoutMs, windowsHide: true },
      (err) => resolve(!err)
    );
  });
}

async function resolvePythonExecutableAsync() {
  const candidates = [
    process.env.COSMIC_PYTHON,
    path.resolve(__dirname, '../../backend/ai_daemon/.venv/Scripts/python.exe'),
    path.join(process.resourcesPath || '', 'ai_daemon/.venv/Scripts/python.exe'),
    path.resolve(__dirname, '../../backend/venv/Scripts/python.exe'),
    path.resolve(process.resourcesPath || '', '../../../../backend/venv/Scripts/python.exe'),
    path.resolve(process.resourcesPath || '', '../../backend/venv/Scripts/python.exe'),
    process.platform === 'win32' ? 'python' : 'python3',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (path.isAbsolute(candidate) && !fs.existsSync(candidate)) continue;
    if (await canExecutePythonAsync(candidate, 'import zmq, torch, cv2, numpy')) {
      return candidate;
    }
  }

  for (const candidate of candidates) {
    if (path.isAbsolute(candidate) && !fs.existsSync(candidate)) continue;
    if (await canExecutePythonAsync(candidate, 'import sys')) {
      return candidate;
    }
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

async function startPythonAIDaemon() {
  if (aiDaemonProcess) return;
  const scriptPath = resolveDaemonScriptPath();
  if (!fs.existsSync(scriptPath)) {
    aiDaemonLastError = `AI daemon script not found at ${scriptPath}`;
    console.warn(`[Cosmic Nix] ${aiDaemonLastError}`);
    return;
  }
  const pythonExe = await resolvePythonExecutableAsync();
  if (aiDaemonProcess) return;
  aiDaemonLastError = null;
  let stderrTail = '';
  try {
    aiDaemonProcess = spawn(pythonExe, [scriptPath], {
      cwd: path.dirname(scriptPath),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    aiDaemonProcess.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim();
      if (text.includes('active on') || text.includes('"event": "ready"')) {
        aiDaemonReady = true;
        aiDaemonLastError = null;
      }
    });

    aiDaemonProcess.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-1200);
    });

    aiDaemonProcess.on('error', (err) => {
      aiDaemonReady = false;
      aiDaemonLastError = err.message;
      console.warn(`[Cosmic Nix] AI daemon spawn warning: ${err.message}`);
    });

    aiDaemonProcess.on('exit', (code) => {
      aiDaemonReady = false;
      aiDaemonProcess = null;
      if (code && code !== 0) {
        const trimmed = stderrTail.trim().split(/\r?\n/).slice(-3).join(' | ');
        aiDaemonLastError = trimmed || `AI daemon exited with code ${code}`;
      }
    });
  } catch (err) {
    aiDaemonLastError = err.message;
    console.warn(`[Cosmic Nix] Could not start Python AI daemon: ${err.message}`);
  }
}

function stopPythonAIDaemon() {
  if (!aiDaemonProcess) return;
  const proc = aiDaemonProcess;
  aiDaemonProcess = null;
  aiDaemonReady = false;
  try {
    proc.kill('SIGTERM');
  } catch (_) {
    // Process already exited
  }
}

// ---------------------------------------------------------------------------
// 1b. Backend Sidecar Supervisor (Flask)
// ---------------------------------------------------------------------------
//
// The renderer is served BY the Flask sidecar so every relative `/api/...`
// request is same-origin. That avoids `file://` fetch failures, removes the
// need for CORS, and lets the existing 250+ routes work unchanged.
//
// Lifecycle: start -> poll /api/health -> loadURL(http://127.0.0.1:<port>/)
//            -> kill the whole process tree on quit.

const BACKEND_HOST = '127.0.0.1';
const BACKEND_HEALTH_PATH = '/api/health';
const BACKEND_SERVICE_ID = 'cosmic-nix-backend';
const DEV_BACKEND_PORT = 5000;
const BACKEND_START_TIMEOUT_MS = 45000;

let backendProcess = null;
let backendPort = null;
let backendReady = false;
let backendLastError = null;
let backendStartPromise = null;
let backendStdoutTail = '';
let backendStderrTail = '';

function getBackendLogPath() {
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'backend.log');
  } catch (_) {
    return path.join(os.tmpdir(), 'cosmic-nix-backend.log');
  }
}

function appendBackendLog(stream, text) {
  const line = `[${new Date().toISOString()}] [${stream}] ${text}`;
  console.log(line);
  try {
    fs.appendFileSync(getBackendLogPath(), `${line}\n`, 'utf8');
  } catch (_) {
    // Logging is best-effort.
  }
}

function resolveBackendLaunch() {
  const roots = [
    process.env.COSMIC_BACKEND_ROOT,
    path.resolve(__dirname, '../../backend'),
    path.join(process.resourcesPath || '', 'backend'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'backend'),
  ].filter(Boolean);

  const frozenCandidates = [
    'cosmic_backend.exe',
    path.join('dist', 'cosmic_backend.exe'),
    path.join('dist', 'cosmic_backend', 'cosmic_backend.exe'),
  ];

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;

    for (const rel of frozenCandidates) {
      const frozen = path.join(root, rel);
      if (fs.existsSync(frozen)) {
        return { root, command: frozen, args: [], frozen: true };
      }
    }

    const entry = path.join(root, 'server.py');
    if (!fs.existsSync(entry)) continue;

    const python = resolveBackendPython(root);
    if (python) {
      return { root, command: python, args: [entry], frozen: false };
    }
  }
  return null;
}

function resolveBackendPython(root) {
  const candidates = [
    process.env.COSMIC_BACKEND_PYTHON,
    root && path.join(root, 'venv', 'Scripts', 'python.exe'),
    root && path.join(root, 'venv', 'bin', 'python'),
    path.join(process.resourcesPath || '', 'backend', 'venv', 'Scripts', 'python.exe'),
    process.platform === 'win32' ? 'python' : 'python3',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (path.isAbsolute(candidate) && !fs.existsSync(candidate)) continue;
    if (canExecutePython(candidate, 'import flask, numpy')) return candidate;
  }
  return null;
}

function probePort(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    const done = (free) => {
      try {
        server.close(() => resolve(free));
      } catch (_) {
        resolve(free);
      }
    };
    server.once('error', () => resolve(false));
    server.once('listening', () => done(true));
    try {
      server.listen(port, BACKEND_HOST);
    } catch (_) {
      resolve(false);
    }
  });
}

async function findFreePort(preferred) {
  if (preferred && (await probePort(preferred))) return preferred;
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(0));
    server.once('listening', () => {
      const assigned = server.address().port;
      server.close(() => resolve(assigned));
    });
    server.listen(0, BACKEND_HOST);
  });
}

function requestBackendHealth(port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: BACKEND_HOST, port, path: BACKEND_HEALTH_PATH, timeout: timeoutMs },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) return resolve(null);
          try {
            const parsed = JSON.parse(body);
            resolve(parsed && parsed.service === BACKEND_SERVICE_ID ? parsed : null);
          } catch (_) {
            resolve(null);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

async function startBackendSidecar(options = {}) {
  const { preferPort = 0, strictPort = false, reuseExisting = true } = options;

  if (backendReady && backendPort) return backendPort;
  if (backendStartPromise) return backendStartPromise;

  backendStartPromise = (async () => {
    // Dev workflow: a developer may already have `python server.py` running on
    // port 5000 (Vite proxies to it). Reuse it instead of fighting for the port.
    if (reuseExisting && preferPort) {
      const existing = await requestBackendHealth(preferPort);
      if (existing) {
        backendPort = preferPort;
        backendReady = true;
        backendLastError = null;
        appendBackendLog(
          'supervisor',
          `reusing existing backend on ${BACKEND_HOST}:${preferPort} (pid ${existing.pid})`
        );
        return backendPort;
      }
    }

    const launch = resolveBackendLaunch();
    if (!launch) {
      backendLastError =
        'Backend not found. Expected backend/server.py or a frozen cosmic_backend.exe.';
      appendBackendLog('supervisor', backendLastError);
      return null;
    }

    let port = await findFreePort(preferPort);
    if (!port) {
      backendLastError = 'Could not allocate a loopback port for the backend.';
      appendBackendLog('supervisor', backendLastError);
      return null;
    }
    if (strictPort && preferPort && port !== preferPort) {
      backendLastError = `Port ${preferPort} is in use by another process (dev mode requires it).`;
      appendBackendLog('supervisor', backendLastError);
      return null;
    }

    const env = {
      ...process.env,
      SERVER_HOST: BACKEND_HOST,
      SERVER_PORT: String(port),
      DEBUG: 'false',
      PYTHONUNBUFFERED: '1',
      PYTHONIOENCODING: 'utf-8',
      COSMIC_VERSION: resolveAppVersion(),
      // Frozen/packaged builds must not write into the install directory.
      ...(launch.frozen || app.isPackaged ? { COSMIC_ROOT: app.getPath('userData') } : {}),
    };

    appendBackendLog(
      'supervisor',
      `spawning ${launch.frozen ? 'frozen' : 'python'} backend on ${BACKEND_HOST}:${port} (root: ${launch.root})`
    );

    let child;
    try {
      child = spawn(launch.command, launch.args, {
        cwd: launch.root,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: false,
      });
    } catch (err) {
      backendLastError = `Failed to spawn backend: ${err.message}`;
      appendBackendLog('supervisor', backendLastError);
      return null;
    }

    backendProcess = child;
    backendPort = port;
    backendReady = false;
    backendLastError = null;
    backendStdoutTail = '';
    backendStderrTail = '';

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8').replace(/\s+$/, '');
      if (!text) return;
      backendStdoutTail = `${backendStdoutTail}${text}\n`.slice(-8000);
      appendBackendLog('stdout', text);
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8').replace(/\s+$/, '');
      if (!text) return;
      backendStderrTail = `${backendStderrTail}${text}\n`.slice(-8000);
      appendBackendLog('stderr', text);
    });

    child.on('error', (err) => {
      backendReady = false;
      backendLastError = err.message;
      appendBackendLog('supervisor', `backend process error: ${err.message}`);
    });

    child.on('exit', (code, signal) => {
      const wasReady = backendReady;
      backendReady = false;
      backendProcess = null;
      if (code !== 0 && !wasReady) {
        const tail = backendStderrTail.trim().split(/\r?\n/).slice(-4).join(' | ');
        backendLastError = tail || `Backend exited with code ${code}${signal ? ` (${signal})` : ''}`;
      } else if (code !== 0) {
        backendLastError = `Backend stopped unexpectedly (code ${code}).`;
      }
      appendBackendLog(
        'supervisor',
        `backend exited (code=${code}${signal ? `, signal=${signal}` : ''}); ready was ${wasReady}`
      );
    });

    const deadline = Date.now() + BACKEND_START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (!backendProcess) break;
      const health = await requestBackendHealth(port);
      if (health) {
        backendReady = true;
        backendLastError = null;
        appendBackendLog(
          'supervisor',
          `backend ready on ${BACKEND_HOST}:${port} (version ${health.version}, ffmpeg=${health.ffmpeg}, db=${health.database})`
        );
        return port;
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    backendLastError =
      backendLastError ||
      `Backend did not become healthy within ${Math.round(BACKEND_START_TIMEOUT_MS / 1000)}s.`;
    appendBackendLog('supervisor', backendLastError);
    stopBackendSidecar();
    return null;
  })();

  try {
    return await backendStartPromise;
  } finally {
    backendStartPromise = null;
  }
}

function stopBackendSidecar() {
  if (!backendProcess) return;
  const child = backendProcess;
  const pid = child.pid;
  backendProcess = null;
  backendReady = false;

  appendBackendLog('supervisor', `stopping backend pid ${pid}`);
  try {
    if (process.platform === 'win32') {
      // Kill the whole tree: python may have spawned ffmpeg workers.
      spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } else {
      try {
        process.kill(-pid, 'SIGTERM');
      } catch (_) {
        child.kill('SIGTERM');
      }
    }
  } catch (_) {
    try {
      child.kill();
    } catch (_) {
      // Process already exited.
    }
  }
}

function getBackendStatus() {
  return {
    ready: backendReady,
    port: backendPort,
    baseUrl: backendPort ? `http://${BACKEND_HOST}:${backendPort}` : null,
    error: backendLastError,
    logPath: getBackendLogPath(),
    stderrTail: backendStderrTail.slice(-4000),
    stdoutTail: backendStdoutTail.slice(-2000),
  };
}

async function showBackendFailure(mainWindow) {
  const status = getBackendStatus();

  if (process.env.COSMIC_BOOT_PROBE === '1') {
    console.log(`BOOT_PROBE ${JSON.stringify({ ok: false, ...status })}`);
    app.quit();
    return;
  }

  const detail = [
    status.error || 'The local backend did not start.',
    '',
    `Log: ${status.logPath}`,
    status.stderrTail ? `\nLast output:\n${status.stderrTail}` : '',
  ].join('\n');

  const choice = await dialog.showMessageBox(mainWindow, {
    type: 'error',
    title: 'Cosmic Nix — backend unavailable',
    message: 'Cosmic Nix could not start its local backend.',
    detail,
    buttons: ['Retry', 'Open Log', 'Continue Offline', 'Quit'],
    defaultId: 0,
    cancelId: 3,
    noLink: true,
  });

  if (choice.response === 0) {
    const port = await startBackendSidecar();
    if (port) {
      await mainWindow.loadURL(`http://${BACKEND_HOST}:${port}/`);
      return;
    }
    return showBackendFailure(mainWindow);
  }

  if (choice.response === 1) {
    try {
      await shell.openPath(status.logPath);
    } catch (_) {
      // Ignore: the log may not exist yet.
    }
    return showBackendFailure(mainWindow);
  }

  if (choice.response === 2) {
    await mainWindow.loadFile(resolveProdIndexPath());
    return;
  }

  app.quit();
}

function encodeZmtpFrame(payloadBuffer, more = false) {
  const flags = (more ? 1 : 0) | (payloadBuffer.length > 255 ? 2 : 0);
  if (payloadBuffer.length <= 255) {
    const header = Buffer.from([flags, payloadBuffer.length]);
    return Buffer.concat([header, payloadBuffer]);
  }
  const header = Buffer.alloc(9);
  header[0] = flags;
  header.writeBigUInt64BE(BigInt(payloadBuffer.length), 1);
  return Buffer.concat([header, payloadBuffer]);
}

function encodeZmtpReadyReq() {
  const propName = Buffer.from('Socket-Type', 'utf8');
  const propVal = Buffer.from('REQ', 'utf8');
  const propValLen = Buffer.alloc(4);
  propValLen.writeUInt32BE(propVal.length, 0);
  const body = Buffer.concat([
    Buffer.from([5]),
    Buffer.from('READY', 'utf8'),
    Buffer.from([propName.length]),
    propName,
    propValLen,
    propVal,
  ]);
  return Buffer.concat([Buffer.from([0x04, body.length]), body]);
}

function sendZmqReqMultipartOnce(parts, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: AI_DAEMON_HOST, port: AI_DAEMON_PORT });
    let buffer = Buffer.alloc(0);
    let stage = 'greeting';
    const replyFrames = [];
    let settled = false;

    const finish = (err, res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (err) reject(err);
      else resolve(res);
    };

    const timer = setTimeout(() => {
      finish(new Error(`ZeroMQ request timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    socket.on('error', (err) => finish(err));

    socket.on('connect', () => {
      const greeting = Buffer.alloc(64, 0);
      greeting[0] = 0xff;
      greeting[8] = 0x01;
      greeting[9] = 0x7f;
      greeting[10] = 0x03;
      greeting[11] = 0x00;
      greeting.write('NULL', 12, 'ascii');
      socket.write(greeting);
    });

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);

      if (stage === 'greeting') {
        if (buffer.length < 64) return;
        buffer = buffer.subarray(64);
        stage = 'handshake';
        const outbound = [encodeZmtpReadyReq(), encodeZmtpFrame(Buffer.alloc(0), true)];
        for (let i = 0; i < parts.length; i++) {
          outbound.push(encodeZmtpFrame(parts[i], i < parts.length - 1));
        }
        socket.write(Buffer.concat(outbound));
      }

      while (buffer.length >= 2) {
        const flags = buffer[0];
        const isLong = (flags & 0x02) !== 0;
        const headerLen = isLong ? 9 : 2;
        if (buffer.length < headerLen) return;
        const bodyLen = isLong ? Number(buffer.readBigUInt64BE(1)) : buffer[1];
        if (buffer.length < headerLen + bodyLen) return;

        const body = buffer.subarray(headerLen, headerLen + bodyLen);
        buffer = buffer.subarray(headerLen + bodyLen);

        const isCommand = (flags & 0x04) !== 0;
        const hasMore = (flags & 0x01) !== 0;
        if (isCommand) {
          stage = 'message';
          continue;
        }
        replyFrames.push(body);
        if (!hasMore) {
          const userFrames =
            replyFrames.length > 0 && replyFrames[0].length === 0
              ? replyFrames.slice(1)
              : replyFrames;
          finish(null, userFrames);
          return;
        }
      }
    });
  });
}

async function sendZmqReqMultipart(parts, timeoutMs = 2500) {
  const maxAttempts = aiDaemonProcess ? 3 : 1;
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await sendZmqReqMultipartOnce(parts, timeoutMs);
    } catch (err) {
      lastErr = err;
      const isConnRefused = err && (err.code === 'ECONNREFUSED' || /ECONNREFUSED/.test(err.message || ''));
      if (!isConnRefused || attempt + 1 >= maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// 3. IPC Handlers (Native Render, FrameBufferPool, AI Daemon, Local File Ingest)
// ---------------------------------------------------------------------------
function toNodeBuffer(input, fallbackPixels = 64 * 48) {
  if (Buffer.isBuffer(input)) return Buffer.from(input);
  if (ArrayBuffer.isView(input)) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && input instanceof SharedArrayBuffer)) {
    return Buffer.from(input);
  }
  if (Array.isArray(input)) {
    return Buffer.from(input);
  }
  return Buffer.alloc(fallbackPixels * 4, 128);
}

ipcMain.handle('engine:allocate-shared-frame', async (_event, width = 1280, height = 720) => {
  const res = await callUtilityEngine('engine:allocate-shared-frame', { width, height });
  return res.buffer;
});

ipcMain.handle('engine:render-frame', async (_event, rawBuffer, frameNumber = 0, options = {}) => {
  try {
    return await callUtilityEngine('engine:render-frame', { rawBuffer, frameNumber, options });
  } catch (err) {
    return { status: 'error', message: err.message, nativeLoaded: !cosmicEngine.isFallback };
  }
});

ipcMain.handle('engine:process-effect-graph', async (_event, rawBuffer, width, height, frameNumber = 0, nodes = [], options = {}) => {
  try {
    return await callUtilityEngine('engine:process-effect-graph', {
      rawBuffer,
      width,
      height,
      frameNumber,
      nodes,
      options,
    });
  } catch (err) {
    return { status: 'error', message: err.message };
  }
});

ipcMain.handle('engine:parse-cube-lut', async (_event, cubeTextOrPath) => {
  try {
    return await callUtilityEngine('engine:parse-cube-lut', { cubeTextOrPath });
  } catch (err) {
    return { valid: false, size: 0, error: err.message };
  }
});

ipcMain.handle('dialog:open-cube-lut', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  const res = await dialog.showOpenDialog(win || undefined, {
    title: 'Load 3D LUT (.cube)',
    properties: ['openFile'],
    filters: [{ name: '3D Cube LUT (.cube)', extensions: ['cube'] }],
  });
  if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
    return { status: 'canceled' };
  }
  const filePath = res.filePaths[0];
  try {
    const text = await fs.promises.readFile(filePath, 'utf8');
    const parsed = await callUtilityEngine('engine:parse-cube-lut', { cubeTextOrPath: text });
    return {
      status: 'success',
      filePath,
      fileName: path.basename(filePath),
      valid: Boolean(parsed.valid),
      size: parsed.size || 0,
      title: parsed.title || path.basename(filePath),
      error: parsed.error || '',
      domainMin: parsed.domainMin || [0, 0, 0],
      domainMax: parsed.domainMax || [1, 1, 1],
      data: parsed.data ? new Float32Array(parsed.data) : new Float32Array(0),
    };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
});

ipcMain.handle('engine:compute-video-scopes', async (_event, rawBuffer, width, height, bins = 64) => {
  try {
    return await callUtilityEngine('engine:compute-video-scopes', { rawBuffer, width, height, bins });
  } catch (err) {
    return { status: 'error', message: err.message };
  }
});

// Phase 2: Zero-Copy Shared Texture Present Bridge (UtilityProcess NT Handle -> Electron sharedTexture -> Renderer WebGPU)
ipcMain.handle('engine:shared-texture-present', async (event, opts = {}) => {
  try {
    const rendered = await callUtilityEngine('sharedTexture:render', opts);
    if (
      rendered.mode === 'gpu-zero-copy' &&
      rendered.ntHandle &&
      sharedTexture &&
      typeof sharedTexture.importSharedTexture === 'function' &&
      typeof sharedTexture.sendSharedTexture === 'function'
    ) {
      const ntHandleBuf = Buffer.isBuffer(rendered.ntHandle)
        ? rendered.ntHandle
        : Buffer.from(rendered.ntHandle);

      const imported = sharedTexture.importSharedTexture({
        textureInfo: {
          widgetType: 'frame',
          pixelFormat: rendered.format === 'rgba' ? 'rgba' : 'bgra',
          codedSize: { width: rendered.width, height: rendered.height },
          handle: { ntHandle: ntHandleBuf },
        },
        allReferencesReleased: () => {
          // Swapchain texture is safe for reuse once Chromium + Renderer release all references
        },
      });

      await sharedTexture.sendSharedTexture(
        { frame: event.senderFrame, importedSharedTexture: imported },
        {
          surfaceId: rendered.surfaceId,
          frameIndex: rendered.frameIndex,
          width: rendered.width,
          height: rendered.height,
          elapsedMs: rendered.elapsedMs,
        }
      );
      // Release Main's reference immediately; Renderer holds its own until draw completes
      imported.release();

      return {
        status: 'success',
        mode: 'gpu-zero-copy',
        surfaceId: rendered.surfaceId,
        frameIndex: rendered.frameIndex,
        width: rendered.width,
        height: rendered.height,
        elapsedMs: rendered.elapsedMs,
      };
    }
    // Automatic low-res CPU fallback path for broken/headless GPU drivers
    return rendered;
  } catch (err) {
    return { status: 'error', message: err.message };
  }
});

// ---------------------------------------------------------------------------
// 3B. Standalone FFmpeg / NVENC Render Queue IPC (Zero Adobe Dependency)
// ---------------------------------------------------------------------------
const activeRenderSessions = new Map();

function stopAllRenderSessions() {
  for (const [, session] of activeRenderSessions.entries()) {
    try {
      session.proc.kill('SIGTERM');
    } catch (_) {
      // Ignore cleanup errors
    }
  }
  activeRenderSessions.clear();
}

function resolveFfmpegBin() {
  return process.env.COSMIC_FFMPEG_BIN || 'ffmpeg';
}

function probeFfmpegCapabilities() {
  const bin = resolveFfmpegBin();
  try {
    const versionOut = execFileSync(bin, ['-version'], { encoding: 'utf8', timeout: 3000 });
    const encodersOut = execFileSync(bin, ['-encoders'], { encoding: 'utf8', timeout: 3000 });
    return {
      available: true,
      binary: bin,
      versionLine: (versionOut.split(/\r?\n/)[0] || '').trim(),
      codecs: {
        h264_nvenc: /\bh264_nvenc\b/.test(encodersOut),
        hevc_nvenc: /\bhevc_nvenc\b/.test(encodersOut),
        libx264: /\blibx264\b/.test(encodersOut),
        prores_ks: /\bprores_ks\b/.test(encodersOut),
        png_seq: /\bpng\b/.test(encodersOut),
      },
    };
  } catch (err) {
    return {
      available: false,
      binary: bin,
      error: err.message,
      codecs: { h264_nvenc: false, hevc_nvenc: false, libx264: false, prores_ks: false, png_seq: false },
    };
  }
}

ipcMain.handle('render-queue:capabilities', () => probeFfmpegCapabilities());

ipcMain.handle('render-queue:select-output', async (event, codec = 'libx264', suggestedName = 'CosmicRender') => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  const extMap = {
    h264_nvenc: { ext: 'mp4', label: 'H.264 MP4 (NVIDIA NVENC)' },
    hevc_nvenc: { ext: 'mp4', label: 'HEVC H.265 MP4 (NVIDIA NVENC)' },
    libx264: { ext: 'mp4', label: 'H.264 MP4 (x264)' },
    prores_ks: { ext: 'mov', label: 'Apple ProRes 4444 MOV' },
    png_seq: { ext: 'png', label: 'PNG Image Sequence (%05d.png)' },
  };
  const info = extMap[codec] || extMap.libx264;
  const defaultFile = codec === 'png_seq' ? `${suggestedName}_%05d.png` : `${suggestedName}.${info.ext}`;
  const res = await dialog.showSaveDialog(win || undefined, {
    title: 'Select Render Output Destination',
    defaultPath: defaultFile,
    filters: [{ name: info.label, extensions: [info.ext] }],
  });
  if (res.canceled || !res.filePath) return { status: 'canceled' };
  return { status: 'success', filePath: res.filePath };
});

ipcMain.handle('render-queue:start', (_event, config = {}) => {
  const jobId = String(config.jobId || `job-${Date.now()}`);
  const width = Math.max(2, Math.floor(Number(config.width) || 1920));
  const height = Math.max(2, Math.floor(Number(config.height) || 1080));
  const fps = Math.max(1, Math.min(240, Number(config.fps) || 30));
  const codec = String(config.codec || 'libx264');
  const crf = Math.max(0, Math.min(51, Math.floor(Number(config.crf) || 18)));
  const rawOutPath = String(config.outputPath || '').trim();
  if (!rawOutPath) {
    return { status: 'error', message: 'Missing outputPath for render job' };
  }
  const outputPath = path.resolve(rawOutPath);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const args = [
    '-y',
    '-f', 'rawvideo',
    '-pixel_format', 'rgba',
    '-video_size', `${width}x${height}`,
    '-framerate', String(fps),
    '-i', 'pipe:0',
  ];

  const audioPath = typeof config.audioPath === 'string' && config.audioPath.trim() ? config.audioPath.trim() : '';
  if (audioPath && codec !== 'png_seq' && fs.existsSync(audioPath)) {
    args.push('-i', audioPath, '-c:a', 'aac', '-b:a', '192k', '-shortest');
  }

  if (codec === 'h264_nvenc') {
    args.push('-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', String(crf), '-b:v', '0', '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
  } else if (codec === 'hevc_nvenc') {
    args.push('-c:v', 'hevc_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', String(crf), '-b:v', '0', '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
  } else if (codec === 'prores_ks') {
    args.push('-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le');
  } else if (codec === 'png_seq') {
    args.push('-c:v', 'png', '-pix_fmt', 'rgba');
  } else {
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
  }
  args.push(outputPath);

  const proc = spawn(resolveFfmpegBin(), args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let stderrTail = '';
  proc.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4096);
  });

  const exitPromise = new Promise((resolve) => {
    proc.on('close', (code) => {
      resolve({ code: code ?? -1, stderrTail });
    });
    proc.on('error', (err) => {
      resolve({ code: -1, stderrTail: err.message });
    });
  });

  activeRenderSessions.set(jobId, {
    proc,
    width,
    height,
    expectedFrameBytes: width * height * 4,
    framesWritten: 0,
    outputPath,
    startedAt: performance.now(),
    exitPromise,
  });

  return { status: 'success', jobId, outputPath };
});

ipcMain.handle('render-queue:push-frame', async (_event, jobId, rawRgba) => {
  const session = activeRenderSessions.get(String(jobId));
  if (!session) {
    return { status: 'error', message: `Unknown render session: ${jobId}` };
  }
  const buf = toNodeBuffer(rawRgba, session.width * session.height);
  if (buf.byteLength !== session.expectedFrameBytes) {
    return {
      status: 'error',
      message: `Frame byte length mismatch: expected ${session.expectedFrameBytes}, got ${buf.byteLength}`,
    };
  }
  const canContinue = session.proc.stdin.write(buf);
  if (!canContinue) {
    await new Promise((resolve) => session.proc.stdin.once('drain', resolve));
  }
  session.framesWritten += 1;
  return { status: 'success', framesWritten: session.framesWritten };
});

ipcMain.handle('render-queue:finish', async (_event, jobId) => {
  const key = String(jobId);
  const session = activeRenderSessions.get(key);
  if (!session) {
    return { status: 'error', message: `Unknown render session: ${jobId}` };
  }
  try {
    session.proc.stdin.end();
  } catch (_) {
    // Ignore already closed stdin
  }
  const result = await session.exitPromise;
  activeRenderSessions.delete(key);
  const elapsedMs = Number((performance.now() - session.startedAt).toFixed(1));
  if (result.code === 0) {
    return {
      status: 'success',
      jobId: key,
      outputPath: session.outputPath,
      framesWritten: session.framesWritten,
      elapsedMs,
    };
  }
  return {
    status: 'error',
    jobId: key,
    code: result.code,
    message: result.stderrTail || `ffmpeg exited with code ${result.code}`,
  };
});

ipcMain.handle('render-queue:cancel', (_event, jobId) => {
  const key = String(jobId);
  const session = activeRenderSessions.get(key);
  if (!session) return { status: 'canceled' };
  try {
    session.proc.kill('SIGTERM');
  } catch (_) {
    // Ignore kill error
  }
  activeRenderSessions.delete(key);
  return { status: 'canceled', jobId: key };
});

// ---------------------------------------------------------------------------
// 3C. Tier-2 Compressed NVMe Disk Frame Cache
// ---------------------------------------------------------------------------
function resolveDiskCacheDir() {
  const dir = path.join(app.getPath('userData'), 'cosmic-frame-cache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sanitizeCacheKey(hash) {
  return String(hash || 'invalid').replace(/[^a-zA-Z0-9_-]/g, '_');
}

let diskCacheWritesSincePrune = 0;
let diskCachePruneInFlight = false;

async function pruneDiskCacheIfNeeded(dir, maxEntries = 240) {
  if (diskCachePruneInFlight) return;
  diskCachePruneInFlight = true;
  try {
    const names = (await fs.promises.readdir(dir)).filter((n) => n.endsWith('.cnixc'));
    if (names.length <= maxEntries) return;
    const stats = await Promise.all(
      names.map(async (name) => {
        const full = path.join(dir, name);
        try {
          const st = await fs.promises.stat(full);
          return { full, mtime: st.mtimeMs };
        } catch {
          return { full, mtime: 0 };
        }
      })
    );
    stats.sort((a, b) => a.mtime - b.mtime);
    const excess = stats.length - maxEntries;
    for (let i = 0; i < excess; i++) {
      await fs.promises.unlink(stats[i].full).catch(() => {});
    }
  } catch (_) {
    // Ignore prune errors
  } finally {
    diskCachePruneInFlight = false;
  }
}

ipcMain.handle('cache:get-frame', async (_event, hash) => {
  try {
    const file = path.join(resolveDiskCacheDir(), `${sanitizeCacheKey(hash)}.cnixc`);
    if (!fs.existsSync(file)) return { hit: false };
    const raw = await fs.promises.readFile(file);
    if (raw.byteLength < 12 || raw.subarray(0, 4).toString('ascii') !== 'CNFC') {
      return { hit: false };
    }
    const width = raw.readUInt32LE(4);
    const height = raw.readUInt32LE(8);
    const inflated = await inflateRawAsync(raw.subarray(12));
    if (inflated.byteLength !== width * height * 4) return { hit: false };
    return {
      hit: true,
      width,
      height,
      buffer: new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength),
    };
  } catch (_) {
    return { hit: false };
  }
});

ipcMain.handle('cache:put-frame', async (_event, hash, width, height, rawRgba) => {
  try {
    const dir = resolveDiskCacheDir();
    const w = Math.max(1, Math.floor(Number(width) || 0));
    const h = Math.max(1, Math.floor(Number(height) || 0));
    const bytes = toNodeBuffer(rawRgba, w * h);
    const compressed = await deflateRawAsync(bytes, { level: 1 });
    const header = Buffer.allocUnsafe(12);
    header.write('CNFC', 0, 'ascii');
    header.writeUInt32LE(w, 4);
    header.writeUInt32LE(h, 8);
    const file = path.join(dir, `${sanitizeCacheKey(hash)}.cnixc`);
    await fs.promises.writeFile(file, Buffer.concat([header, compressed]));
    diskCacheWritesSincePrune += 1;
    if (diskCacheWritesSincePrune >= 16) {
      diskCacheWritesSincePrune = 0;
      void pruneDiskCacheIfNeeded(dir);
    }
    return { status: 'success' };
  } catch (_) {
    return { status: 'error' };
  }
});

ipcMain.handle('cache:clear', async () => {
  try {
    const dir = resolveDiskCacheDir();
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith('.cnixc')) {
        await fs.promises.unlink(path.join(dir, name)).catch(() => {});
      }
    }
  } catch (_) {
    // Ignore clear error
  }
  return { status: 'success' };
});

ipcMain.handle('ai:daemon-task', async (_event, payload = {}) => {
  const start = performance.now();
  const task = payload.task || 'super_resolution';
  const width = payload.width || 16;
  const height = payload.height || 16;
  const channels = payload.channels || 4;
  const scale = payload.scale || 2;

  const headerObj = {
    task,
    id: payload.id || `req-${Date.now()}`,
    width,
    height,
    channels,
    scale,
  };
  const optionalKeys = [
    'strength',
    'softness',
    'threshold',
    'media_path',
    'audio_path',
    'output_dir',
    'max_frames',
    'sample_step',
    'rx',
    'ry',
    'language',
  ];
  for (const key of optionalKeys) {
    if (payload[key] !== undefined && payload[key] !== null) {
      headerObj[key] = payload[key];
    }
  }

  const parts = [Buffer.from(JSON.stringify(headerObj), 'utf8')];
  const needsSingleFrame =
    task === 'super_resolution' || task === 'denoise' || task === 'roto_mask' || task === 'depth_map';
  if (payload.frameBuffer || needsSingleFrame) {
    const frameBytes = payload.frameBuffer
      ? toNodeBuffer(payload.frameBuffer, width * height)
      : Buffer.alloc(width * height * channels, 128);
    parts.push(frameBytes);
  }
  if (payload.frame2Buffer) {
    parts.push(toNodeBuffer(payload.frame2Buffer, width * height));
  }

  const rawTimeout = Number(payload.timeoutMs);
  const timeoutMs = Number.isFinite(rawTimeout) ? Math.max(1000, Math.min(120000, Math.floor(rawTimeout))) : 30000;

  try {
    const replyFrames = await sendZmqReqMultipart(parts, timeoutMs);
    const responseHeader = JSON.parse(replyFrames[0].toString('utf8'));
    const totalMs = Number((performance.now() - start).toFixed(3));
    return {
      status: responseHeader.status === 'error' ? 'error' : 'success',
      message: responseHeader.message,
      task: responseHeader.task || task,
      id: responseHeader.id || headerObj.id,
      mode: responseHeader.mode || 'GPU Accelerated',
      method: responseHeader.method || (task === 'super_resolution' ? 'bicubic_2x' : task),
      device: responseHeader.device || 'CUDA/ZeroMQ',
      transport: 'zeromq-tcp:5555',
      daemonPid: aiDaemonProcess ? aiDaemonProcess.pid : null,
      width: responseHeader.width ?? (task === 'super_resolution' ? width * scale : width),
      height: responseHeader.height ?? (task === 'super_resolution' ? height * scale : height),
      channels: responseHeader.channels ?? channels,
      outputBytes: replyFrames[1] ? replyFrames[1].length : 0,
      buffer: replyFrames[1] ? new Uint8Array(replyFrames[1].buffer, replyFrames[1].byteOffset, replyFrames[1].byteLength) : undefined,
      elapsedMs: responseHeader.elapsed_ms ?? totalMs,
      totalIpcMs: totalMs,
      cuts: responseHeader.cuts,
      segments: responseHeader.segments,
      vocalsPath: responseHeader.vocals_path,
      accompanimentPath: responseHeader.accompaniment_path,
      foregroundRatio: responseHeader.foreground_ratio,
      score: responseHeader.score,
      isCut: responseHeader.is_cut,
      meanMagnitude: responseHeader.mean_magnitude,
      maxMagnitude: responseHeader.max_magnitude,
      speechRatio: responseHeader.speech_ratio,
      durationS: responseHeader.duration_s,
    };
  } catch (zmqErr) {
    const totalMs = Number((performance.now() - start).toFixed(3));
    return {
      status: 'error',
      task,
      id: headerObj.id,
      message: aiDaemonLastError
        ? `Daemon offline (${aiDaemonLastError})`
        : `Daemon offline or timed out: ${zmqErr.message}`,
      mode: 'Fallback (Offline)',
      transport: 'local-fallback',
      daemonReady: aiDaemonReady,
      width: task === 'super_resolution' ? width * scale : width,
      height: task === 'super_resolution' ? height * scale : height,
      channels,
      outputBytes: 0,
      buffer: undefined,
      elapsedMs: totalMs,
      totalIpcMs: totalMs,
    };
  }
});

function resolveDefaultMediaDir(dirPath) {
  if (dirPath && typeof dirPath === 'string' && dirPath.trim().length > 0) {
    const cleaned = dirPath.trim();
    if (cleaned === '__VIDEOS__') {
      try {
        return app.getPath('videos');
      } catch (_) {
        return os.homedir();
      }
    }
    const candidate = path.resolve(cleaned);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  const fallbackCandidates = [
    path.resolve(__dirname, '../../backend/uploads'),
    (() => {
      try {
        return app.getPath('videos');
      } catch (_) {
        return '';
      }
    })(),
    os.homedir(),
    process.cwd(),
  ].filter(Boolean);

  for (const candidate of fallbackCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return process.cwd();
}

const AUDIO_READ_EXTENSIONS = new Set(['.wav', '.mp3', '.ogg', '.flac', '.aac', '.m4a', '.mp4', '.mov', '.webm', '.mkv']);

ipcMain.handle('os:read-file', async (_event, rawPath) => {
  try {
    if (typeof rawPath !== 'string' || rawPath.trim() === '') {
      return { status: 'error', message: 'Invalid path' };
    }
    let resolvedPath = rawPath.trim();
    if (/^file:\/\//i.test(resolvedPath)) {
      resolvedPath = require('url').fileURLToPath(resolvedPath);
    }
    resolvedPath = path.resolve(resolvedPath);
    const ext = path.extname(resolvedPath).toLowerCase();
    if (!AUDIO_READ_EXTENSIONS.has(ext)) {
      return { status: 'error', message: `Unsupported audio extension: ${ext}` };
    }
    const data = await fs.promises.readFile(resolvedPath);
    return {
      status: 'success',
      buffer: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    };
  } catch (err) {
    return { status: 'error', message: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('dialog:open-media-or-project', async (event) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
    const res = await dialog.showOpenDialog(win || undefined, {
      title: 'Import Media or Project (.aep / .aepx / .cnix)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Media & Projects',
          extensions: ['mp4', 'mov', 'webm', 'mkv', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'wav', 'mp3', 'ogg', 'flac', 'aac', 'm4a', 'aep', 'aepx', 'cnix'],
        },
        { name: 'Video Footage', extensions: ['mp4', 'mov', 'webm', 'mkv'] },
        { name: 'Audio Stems', extensions: ['wav', 'mp3', 'ogg', 'flac', 'aac', 'm4a'] },
        { name: 'Images & Vectors', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] },
        { name: 'Project Files (.aep, .aepx, .cnix)', extensions: ['aep', 'aepx', 'cnix'] },
      ],
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return { status: 'canceled', files: [] };
    }
    const files = await Promise.all(
      res.filePaths.map(async (filePath) => {
        const stat = await fs.promises.stat(filePath).catch(() => ({ size: 0, mtimeMs: Date.now() }));
        return {
          name: path.basename(filePath),
          path: filePath,
          ext: path.extname(filePath).toLowerCase(),
          sizeBytes: stat.size || 0,
          modifiedAt: stat.mtimeMs || Date.now(),
        };
      })
    );
    return { status: 'success', files };
  } catch (err) {
    return { status: 'error', files: [], message: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('project:parse-aep', async (_event, rawPath) => {
  try {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      return { status: 'error', message: 'Invalid project file path' };
    }
    const resolved = path.resolve(rawPath.trim());
    const ext = path.extname(resolved).toLowerCase();
    if (ext !== '.aep' && ext !== '.aepx' && ext !== '.cnix') {
      return { status: 'error', message: `Unsupported project extension: ${ext}` };
    }
    const raw = await fs.promises.readFile(resolved);
    if (ext === '.aep') {
      return {
        status: 'success',
        format: 'aep',
        name: path.basename(resolved),
        filePath: resolved,
        bytes: new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength),
      };
    }
    return {
      status: 'success',
      format: ext === '.cnix' ? 'cnix' : 'aepx',
      name: path.basename(resolved),
      filePath: resolved,
      text: raw.toString('utf8'),
    };
  } catch (err) {
    return { status: 'error', message: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('project:save-cnix', async (event, serializedJson, suggestedName = 'CosmicNix_Project.cnix') => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
    const res = await dialog.showSaveDialog(win || undefined, {
      title: 'Save Cosmic Nix Project (.cnix)',
      defaultPath: suggestedName,
      filters: [{ name: 'Cosmic Nix Project (.cnix)', extensions: ['cnix'] }],
    });
    if (res.canceled || !res.filePath) {
      return { status: 'canceled' };
    }
    const targetPath = res.filePath.toLowerCase().endsWith('.cnix') ? res.filePath : `${res.filePath}.cnix`;
    await fs.promises.writeFile(targetPath, String(serializedJson || '{}'), 'utf8');
    return { status: 'success', filePath: targetPath };
  } catch (err) {
    return { status: 'error', message: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('os:read-dir', async (_event, dirPath) => {
  const resolvedDir = resolveDefaultMediaDir(dirPath);
  const files = [];

  try {
    const entries = await fs.promises.readdir(resolvedDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!MEDIA_EXTENSIONS.has(ext)) continue;

      const fullPath = path.join(resolvedDir, entry.name);
      let sizeBytes = 0;
      let modifiedAt = Date.now();
      try {
        const stat = await fs.promises.stat(fullPath);
        sizeBytes = stat.size;
        modifiedAt = stat.mtimeMs;
      } catch (_) {
        // Ignore stat permission errors
      }

      files.push({
        name: entry.name,
        path: fullPath,
        ext,
        sizeBytes,
        modifiedAt,
      });
    }
  } catch (err) {
    return {
      status: 'error',
      directory: resolvedDir,
      files: [],
      message: err.message,
    };
  }

  files.sort((a, b) => a.name.localeCompare(b.name));
  return {
    status: 'success',
    directory: resolvedDir,
    files,
  };
});

// ---------------------------------------------------------------------------
// 3D. Native Engine Telemetry, Multi-Layer Composite, Media Probe/Proxy & Autosave
// ---------------------------------------------------------------------------
ipcMain.handle('engine:get-device-info', async () => {
  try {
    return await callUtilityEngine('engine:get-device-info');
  } catch (err) {
    return { status: 'error', nativeLoaded: false, message: err.message };
  }
});

ipcMain.handle('engine:composite-layers', async (_event, dstRaw, width, height, layers = []) => {
  try {
    return await callUtilityEngine('engine:composite-layers', { dstRaw, width, height, layers });
  } catch (err) {
    return { status: 'error', message: err && err.message ? err.message : String(err) };
  }
});

function resolveFfprobeBin() {
  return process.env.COSMIC_FFPROBE_BIN || 'ffprobe';
}

function parseFrameRate(rateStr) {
  if (!rateStr || typeof rateStr !== 'string') return 30;
  const parts = rateStr.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Number((num / den).toFixed(3));
    }
  }
  const val = Number(rateStr);
  return Number.isFinite(val) && val > 0 ? val : 30;
}

function mediaPathHash(filePath) {
  return crypto.createHash('sha1').update(path.resolve(String(filePath))).digest('hex').slice(0, 16);
}

ipcMain.handle('media:probe', async (_event, rawPath) => {
  try {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      return { status: 'error', message: 'Missing media file path' };
    }
    const resolved = path.resolve(rawPath.trim());
    if (!fs.existsSync(resolved)) {
      return { status: 'error', message: `File not found: ${resolved}` };
    }
    const { stdout } = await execFileAsync(
      resolveFfprobeBin(),
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', resolved],
      { timeout: 10000, windowsHide: true }
    );
    const parsed = JSON.parse(stdout || '{}');
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const format = parsed.format || {};
    return {
      status: 'success',
      filePath: resolved,
      formatName: format.format_name || path.extname(resolved).slice(1),
      durationS: Number(format.duration || videoStream?.duration || audioStream?.duration || 0) || 0,
      width: videoStream ? Number(videoStream.width) || 0 : 0,
      height: videoStream ? Number(videoStream.height) || 0 : 0,
      fps: videoStream ? parseFrameRate(videoStream.avg_frame_rate || videoStream.r_frame_rate) : 0,
      videoCodec: videoStream?.codec_name || null,
      audioCodec: audioStream?.codec_name || null,
      sampleRate: audioStream ? Number(audioStream.sample_rate) || 0 : 0,
      audioChannels: audioStream ? Number(audioStream.channels) || 0 : 0,
    };
  } catch (err) {
    return { status: 'error', message: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('media:extract-thumbnail', async (_event, rawPath, timeSeconds = 0.5) => {
  try {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      return { status: 'error', message: 'Missing media file path' };
    }
    const resolved = path.resolve(rawPath.trim());
    if (!fs.existsSync(resolved)) {
      return { status: 'error', message: `File not found: ${resolved}` };
    }
    const thumbDir = path.join(app.getPath('userData'), 'cosmic-thumbnails');
    await fs.promises.mkdir(thumbDir, { recursive: true });
    const outPath = path.join(thumbDir, `${mediaPathHash(resolved)}.png`);
    if (fs.existsSync(outPath)) {
      return { status: 'success', cached: true, thumbnailPath: outPath };
    }
    const seek = Math.max(0, Number(timeSeconds) || 0).toFixed(2);
    await execFileAsync(
      resolveFfmpegBin(),
      ['-y', '-ss', seek, '-i', resolved, '-frames:v', '1', '-vf', 'scale=320:-1', outPath],
      { timeout: 15000, windowsHide: true }
    );
    return { status: 'success', cached: false, thumbnailPath: outPath };
  } catch (err) {
    return { status: 'error', message: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('media:generate-proxy', async (_event, rawPath) => {
  try {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      return { status: 'error', message: 'Missing media file path' };
    }
    const resolved = path.resolve(rawPath.trim());
    if (!fs.existsSync(resolved)) {
      return { status: 'error', message: `File not found: ${resolved}` };
    }
    const proxyDir = path.join(app.getPath('userData'), 'cosmic-proxies');
    await fs.promises.mkdir(proxyDir, { recursive: true });
    const outPath = path.join(proxyDir, `${mediaPathHash(resolved)}_720p.mp4`);
    if (fs.existsSync(outPath)) {
      return { status: 'success', cached: true, proxyPath: outPath };
    }
    await execFileAsync(
      resolveFfmpegBin(),
      [
        '-y', '-i', resolved,
        '-vf', 'scale=-2:720',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-g', '1',
        '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart',
        outPath,
      ],
      { timeout: 120000, windowsHide: true }
    );
    return { status: 'success', cached: false, proxyPath: outPath };
  } catch (err) {
    return { status: 'error', message: err && err.message ? err.message : String(err) };
  }
});

function resolveAutosaveDir() {
  const dir = path.join(app.getPath('userData'), 'cosmic-autosave');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

ipcMain.handle('project:autosave-cnix', async (_event, serializedJson, projectName = 'CosmicNix_Autosave') => {
  try {
    const dir = resolveAutosaveDir();
    const safeName = sanitizeCacheKey(projectName).slice(0, 48) || 'CosmicNix_Autosave';
    const filePath = path.join(dir, `${safeName}_${Date.now()}.autosave.cnix`);
    await fs.promises.writeFile(filePath, String(serializedJson || '{}'), 'utf8');
    // Keep only the 10 most recent autosave files
    const entries = (await fs.promises.readdir(dir))
      .filter((n) => n.endsWith('.autosave.cnix'))
      .sort();
    if (entries.length > 10) {
      for (let i = 0; i < entries.length - 10; i++) {
        await fs.promises.unlink(path.join(dir, entries[i])).catch(() => {});
      }
    }
    return { status: 'success', filePath };
  } catch (err) {
    return { status: 'error', message: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('project:list-autosaves', async () => {
  try {
    const dir = resolveAutosaveDir();
    const names = (await fs.promises.readdir(dir))
      .filter((n) => n.endsWith('.autosave.cnix'))
      .sort()
      .reverse();
    const files = await Promise.all(
      names.map(async (name) => {
        const full = path.join(dir, name);
        const st = await fs.promises.stat(full).catch(() => ({ size: 0, mtimeMs: 0 }));
        return { name, path: full, sizeBytes: st.size, modifiedAt: st.mtimeMs };
      })
    );
    return { status: 'success', files };
  } catch (err) {
    return { status: 'error', files: [], message: err && err.message ? err.message : String(err) };
  }
});

// ---------------------------------------------------------------------------
// 4. BrowserWindow, COOP/COEP Security Headers & App Lifecycle
// ---------------------------------------------------------------------------
function configureSharedArrayBufferHeaders() {
  if (!session || !session.defaultSession) return;
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Cross-Origin-Opener-Policy': ['same-origin'],
        'Cross-Origin-Embedder-Policy': ['credentialless'],
      },
    });
  });
}

function isDevServerReachable(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(800, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function resolveProdIndexPath() {
  const candidates = [
    path.join(__dirname, '../../backend/static/vite/index.html'),
    path.join(__dirname, '../backend/static/vite/index.html'),
    path.join(__dirname, '../dist/index.html'),
    path.join(process.resourcesPath || '', 'vite/index.html'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

async function createWindow() {
  const iconPath = path.join(__dirname, 'icon.ico');
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    backgroundColor: '#05060b',
    frame: true,
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  activeWindowsForPort.add(mainWindow);
  mainWindow.on('closed', () => {
    activeWindowsForPort.delete(mainWindow);
  });
  mainWindow.webContents.on('did-finish-load', () => {
    waitForEngineUtility()
      .then(() => attachDirectPortToWindow(mainWindow))
      .catch((err) => console.warn('[Cosmic Nix] Utility port attach deferred:', err.message));
  });

  const revealWindow = () => {
    if (!mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      startupTimer.readyAtMs = Number((performance.now() - startupTimer.start).toFixed(1));
      mainWindow.show();
    }
  };
  mainWindow.once('ready-to-show', revealWindow);
  setTimeout(revealWindow, 1200);

  await bootRenderer(mainWindow);
  return mainWindow;
}

async function bootRenderer(mainWindow) {
  const isDevEnv = process.env.NODE_ENV === 'development';
  const devReachable = isDevEnv || (!app.isPackaged && (await isDevServerReachable(DEV_SERVER_URL)));

  if (devReachable) {
    // Vite proxies /api to 127.0.0.1:5000, so dev mode needs that exact port.
    const port = await startBackendSidecar({ preferPort: DEV_BACKEND_PORT, strictPort: true });
    if (!port) {
      await showBackendFailure(mainWindow);
      return;
    }
    await mainWindow.loadURL(DEV_SERVER_URL);
    reportBootProbe();
    return;
  }

  // Prefer the standard local backend (localhost:5000). When a full-featured
  // dev/venv backend is already running there, reuse it (CUDA torch + zmq + AI
  // daemon) instead of spawning the stripped frozen sidecar; otherwise start
  // our own on that port.
  const preferredPort = Number(process.env.COSMIC_BACKEND_PORT) || DEV_BACKEND_PORT;
  const port = await startBackendSidecar({ preferPort: preferredPort });
  if (!port) {
    await showBackendFailure(mainWindow);
    return;
  }

  // Serve the renderer FROM the backend so relative /api calls are same-origin.
  await mainWindow.loadURL(`http://${BACKEND_HOST}:${port}/`);
  reportBootProbe();
}

function reportBootProbe() {
  if (process.env.COSMIC_BOOT_PROBE !== '1') return;
  const status = getBackendStatus();
  console.log(
    `BOOT_PROBE ${JSON.stringify({
      ok: true,
      ...status,
      engine: {
        native: cosmicEngine.isFallback !== true,
        addonPath: cosmicEngine.addonPath || null,
        fallbackReason: cosmicEngine.fallbackReason || null,
      },
    })}`
  );
  setTimeout(() => app.quit(), 400);
}

ipcMain.handle('backend:status', () => getBackendStatus());

ipcMain.handle('backend:restart', async () => {
  stopBackendSidecar();
  const port = await startBackendSidecar({ preferPort: Number(process.env.COSMIC_BACKEND_PORT) || 0 });
  return { ...getBackendStatus(), port };
});

ipcMain.handle('app:version', () => resolveAppVersion());

ipcMain.handle('open-devtools', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.toggleDevTools();
  }
  return { status: 'success' };
});

ipcMain.handle('engine:restart', async () => {
  try {
    return await callUtilityEngine('engine:restart');
  } catch (err) {
    return { status: 'error', message: err.message };
  }
});

ipcMain.handle('app:diagnostics', async () => {
  const startupMs = startupTimer.readyAtMs || Number((performance.now() - startupTimer.start).toFixed(1));
  let engineInfo = {};
  try {
    engineInfo = await callUtilityEngine('engine:get-device-info');
  } catch (_) {}
  const backendStatus = getBackendStatus();
  const report = {
    status: 'success',
    timestamp: new Date().toISOString(),
    version: resolveAppVersion(),
    startupMs,
    platform: process.platform,
    versions: process.versions,
    memoryUsage: process.memoryUsage(),
    engine: {
      nativeLoaded: !cosmicEngine.isFallback,
      addonPath: cosmicEngine.addonPath || null,
      fallbackReason: cosmicEngine.fallbackReason || null,
      isolatedUtilityPid: engineUtilityMeta.pid,
      ...engineInfo,
    },
    aiDaemon: {
      ready: aiDaemonReady,
      pid: aiDaemonProcess ? aiDaemonProcess.pid : null,
      error: aiDaemonLastError,
    },
    backend: backendStatus,
  };
  try {
    const diagPath = path.join(app.getPath('userData'), 'diagnostics.json');
    await fs.promises.writeFile(diagPath, JSON.stringify(report, null, 2), 'utf8');
    report.reportPath = diagPath;
  } catch (_) {
    // Best-effort diagnostics write
  }
  return report;
});

ipcMain.handle('shell:open-external', async (_event, url) => {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url.trim())) {
    return { status: 'error', message: 'Only https:// URLs allowed' };
  }
  await shell.openExternal(url.trim());
  return { status: 'success' };
});

async function ensureNousProxyIfInstalled() {
  try {
    const up = await isDevServerReachable('http://127.0.0.1:8645/v1/models');
    if (up) return;
    const hermesPath = path.join(os.homedir(), 'AppData', 'Local', 'hermes', 'bin', 'hermes.exe');
    if (!fs.existsSync(hermesPath)) return;
    const child = spawn(hermesPath, ['proxy', 'start', '--provider', 'nous'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
  } catch {
    /* non-blocking */
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const existing = BrowserWindow.getAllWindows()[0];
    if (existing) {
      if (existing.isMinimized()) existing.restore();
      existing.focus();
    }
  });

  app.setAppUserModelId('com.cosmic.nix');

  app.whenReady().then(() => {
    configureSharedArrayBufferHeaders();
    startEngineUtilityProcess();
    createWindow();
    void startPythonAIDaemon();
    void ensureNousProxyIfInstalled();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on('window-all-closed', () => {
  stopAllRenderSessions();
  stopPythonAIDaemon();
  stopBackendSidecar();
  stopEngineUtilityProcess();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  stopAllRenderSessions();
  stopPythonAIDaemon();
  stopBackendSidecar();
  stopEngineUtilityProcess();
});

// Window control IPCs for custom frameless/titlebar actions
ipcMain.handle('window:minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  if (win && !win.isDestroyed()) win.minimize();
  return { status: 'success' };
});

ipcMain.handle('window:maximize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  if (win && !win.isDestroyed()) {
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  }
  return { status: 'success' };
});

ipcMain.handle('window:close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  if (win && !win.isDestroyed()) win.close();
  return { status: 'success' };
});

// --- Nix Pipeline Extensions (Native Bridge, HW Encoder, Watch Folder, Relinker, MCP, Presets) ---
(function registerNixPipelineExtensions() {
  const NIX_ROOT = path.resolve(__dirname, '..');
  const nixEngine = new NixEngineManager(NIX_ROOT, {
    resourcesPath: process.resourcesPath || '',
    userDataPath: app.getPath('userData'),
  });
  const nixStreamer = new NixFrameStreamer(nixEngine, 240);
  const nixExporter = new NixExportPipeline(nixEngine);
  const nixWatcher = new NixWatchFolder(nixExporter);
  const nixMcp = new NixMcpManager(nixEngine);

  const resolveTextPresetsPath = () => {
    const candidates = [
      path.join(process.resourcesPath || '', 'presets', 'nix_text_animators.json'),
      path.resolve(__dirname, '../presets/nix_text_animators.json'),
    ];
    return candidates.find((p) => p && fs.existsSync(p)) || null;
  };

  const secure = (ch, fn) => ipcMain.handle(ch, (ev, ...args) => {
    assertTrustedSender(ev);
    return fn(ev, ...args);
  });

  secure('nix:status', () => nixEngine.getStatus());
  secure('nix:startEngine', () => nixEngine.start());
  secure('nix:openNativeStudio', () => nixEngine.openNativeStudio());
  secure('nix:exec', async (_ev, cmd, params = {}) => {
    const safe = assertSafeCommand(cmd);
    const r = await nixEngine.client.execute(safe, params);
    nixStreamer.invalidateCache();
    return r;
  });
  secure('nix:renderFrame', (_ev, opts = {}) => nixStreamer.requestFrame(opts));
  secure('nix:detectEncoders', () => nixExporter.detectHardwareEncoders());
  secure('nix:export', (_ev, opts) => nixExporter.exportProject(opts, () => {}));
  secure('nix:stopRender', () => nixExporter.stop());
  secure('nix:watchStart', (_ev, dir) => nixWatcher.start(dir, () => {}));
  secure('nix:watchStop', () => nixWatcher.stop());
  secure('nix:relinkProject', (_ev, payload = {}) => {
    const { projectPath, searchDirs } = payload || {};
    return relinkProject(projectPath, searchDirs || []);
  });
  secure('nix:collectProject', (_ev, payload = {}) => {
    const { projectPath, targetDir } = payload || {};
    return collectProject(projectPath, targetDir);
  });
  secure('nix:getMcpConfig', () => nixMcp.getClientConfig());
  secure('nix:checkUpdates', () => checkForUpdates(resolveAppVersion()));
  secure('nix:listTextPresets', async () => {
    const presetsPath = resolveTextPresetsPath();
    if (!presetsPath) {
      return { format: 'nix.textAnimatorPresets/1', presets: [] };
    }
    try {
      const raw = await fs.promises.readFile(presetsPath, 'utf8');
      return JSON.parse(raw);
    } catch (err) {
      return { format: 'nix.textAnimatorPresets/1', presets: [], error: err.message };
    }
  });

  app.on('before-quit', () => {
    nixWatcher.stop();
    nixExporter.stop();
    nixEngine.shutdown();
  });
})();
