const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atelierAPI', {
  saveLayoutConfig: (config) => ipcRenderer.invoke('save-layout-config', config),
  readLayoutConfig: () => ipcRenderer.invoke('read-layout-config'),
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  testApiEndpoint: (opts) => ipcRenderer.invoke('test-api-endpoint', opts),
});
