/**
 * Cosmic Nix — Creative Studio Phoenix v5.0
 * Native Desktop Electron Wrapper (WebGPU + WebCodecs + SharedArrayBuffer Enabled)
 */
const { app, BrowserWindow, session } = require('electron');
const path = require('path');

// Enable hardware WebGPU, Vulkan, and SharedArrayBuffer for Zero-Copy Media Pipeline
app.commandLine.appendSwitch('enable-unsafe-webgpu');
app.commandLine.appendSwitch('enable-features', 'Vulkan,SharedArrayBuffer');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

function createMainWindow() {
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

  const mainWindow = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1200,
    minHeight: 760,
    frame: false,
    transparent: false,
    backgroundColor: '#0d0f12',
    titleBarStyle: 'hidden',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173/vite/';
  if (!app.isPackaged) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../backend/static/vite/index.html'));
  }
}

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
