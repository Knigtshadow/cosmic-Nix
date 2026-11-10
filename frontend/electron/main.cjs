/**
 * Cosmic Nix — Creative Studio Phoenix v5.0
 * Native Desktop Electron Wrapper (WebGPU + WebCodecs + SharedArrayBuffer Enabled)
 */
const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');

// Enable hardware WebGPU, Vulkan, and SharedArrayBuffer for Zero-Copy Media Pipeline
app.commandLine.appendSwitch('enable-unsafe-webgpu');
app.commandLine.appendSwitch('enable-features', 'Vulkan,SharedArrayBuffer');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

let mainWindow = null;
let embeddedServer = null;
let embeddedServerPort = 5174;
let backendProcess = null;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function checkUrlLive(url, timeoutMs = 1200) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const req = http.request(
        {
          host: parsed.hostname,
          port: parsed.port || 80,
          path: parsed.pathname || '/',
          method: 'HEAD',
          timeout: timeoutMs,
        },
        (res) => {
          resolve(res.statusCode >= 200 && res.statusCode < 400);
        }
      );
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.end();
    } catch {
      resolve(false);
    }
  });
}

function startEmbeddedStaticServer() {
  return new Promise((resolve) => {
    // Find static dist folder
    let distDir = path.join(__dirname, '../dist');
    if (!fs.existsSync(distDir)) {
      distDir = path.join(__dirname, '../../backend/static/vite');
    }

    embeddedServer = http.createServer((req, res) => {
      // Set COOP / COEP headers for SharedArrayBuffer & WebCodecs
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');

      const parsedUrl = new URL(req.url, `http://127.0.0.1:${embeddedServerPort}`);
      let reqPath = decodeURIComponent(parsedUrl.pathname);

      // Handle Proxy to Flask backend for /api/*
      if (reqPath.startsWith('/api/')) {
        const proxyReq = http.request(
          {
            host: '127.0.0.1',
            port: 5000,
            path: req.url,
            method: req.method,
            headers: {
              ...req.headers,
              host: '127.0.0.1:5000',
            },
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode, proxyRes.headers);
            proxyRes.pipe(res);
          }
        );
        proxyReq.on('error', () => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Backend server unavailable on :5000' }));
        });
        req.pipe(proxyReq);
        return;
      }

      // Map /vite/ or / to files in distDir
      if (reqPath.startsWith('/vite/')) {
        reqPath = reqPath.slice('/vite/'.length);
      } else if (reqPath === '/' || reqPath === '') {
        reqPath = 'index.html';
      }

      const filePath = path.normalize(path.join(distDir, reqPath));
      if (!filePath.startsWith(distDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
          // SPA fallback to index.html
          const fallback = path.join(distDir, 'index.html');
          fs.readFile(fallback, (fErr, data) => {
            if (fErr) {
              res.writeHead(404);
              res.end('Not Found');
            } else {
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end(data);
            }
          });
          return;
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType });
        fs.createReadStream(filePath).pipe(res);
      });
    });

    embeddedServer.listen(0, '127.0.0.1', () => {
      embeddedServerPort = embeddedServer.address().port;
      console.log(`[Electron] Embedded Static Server running at http://127.0.0.1:${embeddedServerPort}`);
      resolve(embeddedServerPort);
    });
  });
}

async function ensureBackendRunning() {
  const isFlaskLive = await checkUrlLive('http://127.0.0.1:5000/api/prototypes', 1500);
  if (!isFlaskLive) {
    console.log('[Electron] Flask backend not detected on :5000. Spawning python backend/server.py...');
    try {
      const repoRoot = path.resolve(__dirname, '../..');
      const serverPy = path.join(repoRoot, 'backend', 'server.py');
      if (fs.existsSync(serverPy)) {
        backendProcess = spawn('python', [serverPy], {
          cwd: repoRoot,
          detached: false,
          stdio: 'ignore',
        });
        backendProcess.unref();
      }
    } catch (e) {
      console.warn('[Electron] Could not auto-spawn Python backend:', e.message);
    }
  } else {
    console.log('[Electron] Flask backend is active on http://127.0.0.1:5000');
  }
}

async function createMainWindow() {
  await ensureBackendRunning();
  const staticPort = await startEmbeddedStaticServer();

  // Enforce COOP/COEP headers for SharedArrayBuffer & WebCodecs
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Cross-Origin-Opener-Policy': ['same-origin'],
        'Cross-Origin-Embedder-Policy': ['require-corp'],
      },
    });
  });

  mainWindow = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1200,
    minHeight: 760,
    frame: false,
    transparent: false,
    backgroundColor: '#0b0d13',
    titleBarStyle: 'hidden',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173/vite/';
  const isViteLive = await checkUrlLive(devUrl, 800);

  if (!app.isPackaged && isViteLive) {
    console.log(`[Electron] Loading Vite Dev Server at ${devUrl}`);
    mainWindow.loadURL(devUrl);
  } else {
    const localAppUrl = `http://127.0.0.1:${staticPort}/`;
    console.log(`[Electron] Loading Embedded App at ${localAppUrl}`);
    mainWindow.loadURL(localAppUrl);
  }

  // Graceful show on ready
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });
}

// ── IPC Handlers for Native Titlebar Controls ─────────────────────────────
ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.handle('window-is-maximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.on('window-devtools', () => {
  if (mainWindow) mainWindow.webContents.toggleDevTools();
});

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (embeddedServer) {
    try {
      embeddedServer.close();
    } catch {}
  }
  if (backendProcess) {
    try {
      backendProcess.kill();
    } catch {}
  }
  if (process.platform !== 'darwin') app.quit();
});
