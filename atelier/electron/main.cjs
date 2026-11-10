const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');

let mainWindow = null;
let embeddedServer = null;
const embeddedPort = 5181;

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

function checkUrlLive(url, timeoutMs = 800) {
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
        (res) => resolve(res.statusCode >= 200 && res.statusCode < 400)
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

function startEmbeddedServer() {
  return new Promise((resolve) => {
    let distDir = path.join(__dirname, '../dist');
    if (!fs.existsSync(distDir)) {
      distDir = path.join(__dirname, 'dist');
    }

    embeddedServer = http.createServer((req, res) => {
      const parsedUrl = new URL(req.url, `http://127.0.0.1:${embeddedPort}`);
      let reqPath = decodeURIComponent(parsedUrl.pathname);

      // Proxy /api/* to Flask backend (port 5000)
      if (reqPath.startsWith('/api/')) {
        const proxyReq = http.request(
          {
            host: '127.0.0.1',
            port: 5000,
            path: req.url,
            method: req.method,
            headers: { ...req.headers, host: '127.0.0.1:5000' },
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode, proxyRes.headers);
            proxyRes.pipe(res);
          }
        );
        proxyReq.on('error', () => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Flask backend unreachable on :5000' }));
        });
        req.pipe(proxyReq);
        return;
      }

      if (reqPath === '/' || reqPath === '') {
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
          fs.readFile(fallback, (fErr, content) => {
            if (fErr) {
              res.writeHead(404);
              res.end('Not Found');
            } else {
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end(content);
            }
          });
          return;
        }

        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime });
        fs.createReadStream(filePath).pipe(res);
      });
    });

    embeddedServer.listen(embeddedPort, '127.0.0.1', () => {
      console.log(`Atelier Embedded Server listening on http://127.0.0.1:${embeddedPort}`);
      resolve(`http://127.0.0.1:${embeddedPort}`);
    });
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#08090d',
    title: 'Atelier UI Studio — Cosmic Nix Interface Designer',
    frame: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#07090e',
      symbolColor: '#94a3b8',
      height: 38,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: false,
    },
  });

  const devUrl = 'http://localhost:5180';
  const isDev = await checkUrlLive(devUrl);

  if (isDev) {
    console.log('Loading live Vite dev server:', devUrl);
    await mainWindow.loadURL(devUrl);
  } else {
    const serverUrl = await startEmbeddedServer();
    console.log('Loading embedded static server:', serverUrl);
    await mainWindow.loadURL(serverUrl);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (embeddedServer) {
      try {
        embeddedServer.close();
      } catch {}
    }
  });
}

// IPC Handlers
ipcMain.handle('save-layout-config', async (_, config) => {
  try {
    // Try multiple possible paths to locate layoutConfig.json
    const candidates = [
      path.resolve(__dirname, '../../frontend/src/config/layoutConfig.json'),
      path.resolve(process.cwd(), 'frontend/src/config/layoutConfig.json'),
      path.resolve(path.dirname(app.getPath('exe')), '../../frontend/src/config/layoutConfig.json'),
    ];
    let targetPath = candidates[0];
    for (const p of candidates) {
      if (fs.existsSync(path.dirname(p))) {
        targetPath = p;
        break;
      }
    }
    const content = typeof config === 'string' ? config : JSON.stringify(config, null, 2);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content, 'utf8');
    return { success: true, path: targetPath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('read-layout-config', async () => {
  try {
    const targetPath = path.resolve(__dirname, '../../frontend/src/config/layoutConfig.json');
    if (fs.existsSync(targetPath)) {
      const data = fs.readFileSync(targetPath, 'utf8');
      return { success: true, config: JSON.parse(data) };
    }
    return { success: false, error: 'File not found' };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});
ipcMain.on('window-close', () => mainWindow?.close());

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
