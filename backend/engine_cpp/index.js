'use strict';

const path = require('path');
const fs = require('fs');

function loadAddon() {
  const candidates = [
    // Node-ABI build (unit tests, scripts). Electron loads the addon by explicit
    // path from electron/main.cjs and must use build/Release-electron instead:
    // a Node-ABI addon imports `node.exe`, which Electron cannot resolve.
    path.join(__dirname, 'build', 'Release', 'cosmic_engine.node'),
    path.join(__dirname, 'build', 'Debug', 'cosmic_engine.node'),
    path.join(__dirname, 'build', 'Release-electron', 'cosmic_engine.node'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return require(candidate);
    }
  }

  throw new Error(
    'cosmic_engine native addon is not built. Run `npm run build` (Node) or ' +
      '`npm run build:electron` (Electron) in backend/engine_cpp first.'
  );
}

const addon = loadAddon();

module.exports = {
  allocateSharedFrame: addon.allocateSharedFrame,
  renderFrame: addon.renderFrame,
  renderFrameCUDA: addon.renderFrameCUDA,
  renderFrameAsync: addon.renderFrameAsync,
  renderFrameFloat: addon.renderFrameFloat,
  renderFrameFloatAsync: addon.renderFrameFloatAsync,
  processEffectGraph: addon.processEffectGraph,
  processEffectGraphAsync: addon.processEffectGraphAsync,
  parseCubeLut: addon.parseCubeLut,
  computeVideoScopes: addon.computeVideoScopes,
  compositeLayersAsync: addon.compositeLayersAsync,
  getDeviceInfo: addon.getDeviceInfo,
  createSharedTextureSurface: addon.createSharedTextureSurface,
  renderSharedTextureFrame: addon.renderSharedTextureFrame,
  releaseSharedTextureSurface: addon.releaseSharedTextureSurface,
  getSharedTextureStats: addon.getSharedTextureStats,
  shutdown: addon.shutdown,
};
