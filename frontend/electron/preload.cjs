const { contextBridge, ipcRenderer, sharedTexture } = require('electron');

// ---------------------------------------------------------------------------
// Direct MessagePort Spine (Renderer <-> Crash-Isolated Engine UtilityProcess)
// ---------------------------------------------------------------------------
let enginePort = null;
let portReadyInfo = null;
let rpcSeq = 1;
const pendingRpc = new Map();
const binaryListeners = new Set();
const readyListeners = new Set();
const sharedTextureListeners = new Set();

function bindEnginePort(port, meta) {
  if (enginePort) {
    try { enginePort.close(); } catch (_) {}
  }
  enginePort = port;
  enginePort.onmessage = (event) => {
    const data = event.data;
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
      for (const cb of binaryListeners) {
        try { cb(data); } catch (_) {}
      }
      return;
    }
    if (data && typeof data === 'object') {
      if (data.type === 'engine:ready') {
        portReadyInfo = { ...data, ...(meta || {}) };
        for (const cb of readyListeners) {
          try { cb(portReadyInfo); } catch (_) {}
        }
        return;
      }
      if (data.id != null && pendingRpc.has(data.id)) {
        const entry = pendingRpc.get(data.id);
        pendingRpc.delete(data.id);
        clearTimeout(entry.timer);
        if (data.ok) entry.resolve(data.result);
        else entry.reject(new Error(data.error || 'Engine port RPC error'));
      }
    }
  };
  enginePort.start();
}

ipcRenderer.on('engine:port', (event, meta) => {
  if (event.ports && event.ports.length > 0) {
    bindEnginePort(event.ports[0], meta);
  }
});

// Phase 2: Electron Zero-Copy SharedTexture receiver in Renderer preload
if (sharedTexture && typeof sharedTexture.setSharedTextureReceiver === 'function') {
  try {
    sharedTexture.setSharedTextureReceiver(({ importedSharedTexture }, ...args) => {
      const meta = args[0] || {};
      if (sharedTextureListeners.size === 0) {
        // Deterministic cleanup if no viewport listener is currently attached
        if (importedSharedTexture && typeof importedSharedTexture.release === 'function') {
          importedSharedTexture.release();
        }
        return;
      }
      for (const cb of sharedTextureListeners) {
        try {
          cb(importedSharedTexture, meta);
        } catch (_) {
          if (importedSharedTexture && typeof importedSharedTexture.release === 'function') {
            importedSharedTexture.release();
          }
        }
      }
    });
  } catch (_) {
    // Non-fatal on older/headless environments
  }
}

const enginePortBridge = {
  isConnected: () => Boolean(enginePort),
  getReadyInfo: () => portReadyInfo,
  onReady: (cb) => {
    if (typeof cb !== 'function') return () => {};
    readyListeners.add(cb);
    if (portReadyInfo) cb(portReadyInfo);
    return () => readyListeners.delete(cb);
  },
  sendBinary: (buffer) => {
    if (!enginePort) return false;
    if (buffer instanceof ArrayBuffer) {
      enginePort.postMessage(buffer);
      return true;
    }
    if (ArrayBuffer.isView(buffer)) {
      const copy = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
      enginePort.postMessage(copy);
      return true;
    }
    return false;
  },
  onBinary: (cb) => {
    if (typeof cb !== 'function') return () => {};
    binaryListeners.add(cb);
    return () => binaryListeners.delete(cb);
  },
  request: (cmd, args = {}, timeoutMs = 15000) => {
    if (!enginePort) {
      return Promise.reject(new Error('Engine MessagePort not connected yet'));
    }
    const id = rpcSeq++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingRpc.delete(id);
        reject(new Error(`Engine MessagePort RPC '${cmd}' timed out`));
      }, timeoutMs);
      pendingRpc.set(id, { resolve, reject, timer });
      enginePort.postMessage({ id, cmd, args });
    });
  },
  // Authoritative Project State & Undo/Redo helpers
  mutateState: (action) => enginePortBridge.request('state:mutate', { action }),
  undo: () => enginePortBridge.request('state:undo'),
  redo: () => enginePortBridge.request('state:redo'),
  getStateSnapshot: () => enginePortBridge.request('state:snapshot'),
  // Zero-Copy SharedTexture subscription
  onSharedTexture: (cb) => {
    if (typeof cb !== 'function') return () => {};
    sharedTextureListeners.add(cb);
    return () => sharedTextureListeners.delete(cb);
  },
  presentSharedTexture: (options) =>
    ipcRenderer.invoke('engine:shared-texture-present', options),
};

contextBridge.exposeInMainWorld('cosmicEnginePort', enginePortBridge);

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  enginePort: enginePortBridge,
  renderFrameNative: (buffer, frameNum, options) =>
    ipcRenderer.invoke('engine:render-frame', buffer, frameNum, options),
  processEffectGraph: (buffer, width, height, frameNum, nodes, options) =>
    ipcRenderer.invoke('engine:process-effect-graph', buffer, width, height, frameNum, nodes, options),
  parseCubeLut: (textOrPath) =>
    ipcRenderer.invoke('engine:parse-cube-lut', textOrPath),
  openCubeLutDialog: () =>
    ipcRenderer.invoke('dialog:open-cube-lut'),
  computeVideoScopes: (buffer, width, height, bins) =>
    ipcRenderer.invoke('engine:compute-video-scopes', buffer, width, height, bins),
  allocateSharedFrame: (width, height) =>
    ipcRenderer.invoke('engine:allocate-shared-frame', width, height),
  getRenderCapabilities: () =>
    ipcRenderer.invoke('render-queue:capabilities'),
  selectRenderOutput: (codec, suggestedName) =>
    ipcRenderer.invoke('render-queue:select-output', codec, suggestedName),
  startRenderSession: (config) =>
    ipcRenderer.invoke('render-queue:start', config),
  pushRenderFrame: (jobId, rawRgba) =>
    ipcRenderer.invoke('render-queue:push-frame', jobId, rawRgba),
  finishRenderSession: (jobId) =>
    ipcRenderer.invoke('render-queue:finish', jobId),
  cancelRenderSession: (jobId) =>
    ipcRenderer.invoke('render-queue:cancel', jobId),
  getDiskCacheFrame: (hash) =>
    ipcRenderer.invoke('cache:get-frame', hash),
  putDiskCacheFrame: (hash, width, height, rawRgba) =>
    ipcRenderer.invoke('cache:put-frame', hash, width, height, rawRgba),
  clearDiskCache: () =>
    ipcRenderer.invoke('cache:clear'),
  runAIDaemonTask: (payload) =>
    ipcRenderer.invoke('ai:daemon-task', payload),
  readDir: (dirPath) =>
    ipcRenderer.invoke('os:read-dir', dirPath),
  readAudioFile: (filePath) =>
    ipcRenderer.invoke('os:read-file', filePath),
  openMediaOrProject: () =>
    ipcRenderer.invoke('dialog:open-media-or-project'),
  parseAepProject: (filePath) =>
    ipcRenderer.invoke('project:parse-aep', filePath),
  saveCnixProject: (serializedJson, suggestedName) =>
    ipcRenderer.invoke('project:save-cnix', serializedJson, suggestedName),
  autosaveCnixProject: (serializedJson, projectName) =>
    ipcRenderer.invoke('project:autosave-cnix', serializedJson, projectName),
  listCnixAutosaves: () =>
    ipcRenderer.invoke('project:list-autosaves'),
  getEngineDeviceInfo: () =>
    ipcRenderer.invoke('engine:get-device-info'),
  compositeLayers: (dstBuffer, width, height, layers) =>
    ipcRenderer.invoke('engine:composite-layers', dstBuffer, width, height, layers),
  probeMedia: (filePath) =>
    ipcRenderer.invoke('media:probe', filePath),
  extractThumbnail: (filePath, timeSeconds) =>
    ipcRenderer.invoke('media:extract-thumbnail', filePath, timeSeconds),
  generateProxy: (filePath) =>
    ipcRenderer.invoke('media:generate-proxy', filePath),
  getBackendStatus: () =>
    ipcRenderer.invoke('backend:status'),
  restartBackend: () =>
    ipcRenderer.invoke('backend:restart'),
  getAppVersion: () =>
    ipcRenderer.invoke('app:version'),
  openDevTools: () =>
    ipcRenderer.invoke('open-devtools'),
  restartEngine: () =>
    ipcRenderer.invoke('engine:restart'),
  getDiagnosticsReport: () =>
    ipcRenderer.invoke('app:diagnostics'),
  openExternal: (url) =>
    ipcRenderer.invoke('shell:open-external', url),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
});

contextBridge.exposeInMainWorld('nix', {
  status: () => ipcRenderer.invoke('nix:status'),
  startEngine: () => ipcRenderer.invoke('nix:startEngine'),
  openNativeStudio: () => ipcRenderer.invoke('nix:openNativeStudio'),
  exec: (command, params = {}) => ipcRenderer.invoke('nix:exec', command, params),
  renderFrame: (opts = {}) => ipcRenderer.invoke('nix:renderFrame', opts),
  detectEncoders: () => ipcRenderer.invoke('nix:detectEncoders'),
  exportVideo: (opts) => ipcRenderer.invoke('nix:export', opts),
  stopRender: () => ipcRenderer.invoke('nix:stopRender'),
  watchStart: (dirPath) => ipcRenderer.invoke('nix:watchStart', dirPath),
  watchStop: () => ipcRenderer.invoke('nix:watchStop'),
  relinkProject: (payload = {}) => ipcRenderer.invoke('nix:relinkProject', payload),
  collectProject: (payload) => ipcRenderer.invoke('nix:collectProject', payload),
  getMcpConfig: () => ipcRenderer.invoke('nix:getMcpConfig'),
  checkUpdates: () => ipcRenderer.invoke('nix:checkUpdates'),
  listTextPresets: () => ipcRenderer.invoke('nix:listTextPresets'),
});
