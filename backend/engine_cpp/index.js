'use strict';

const path = require('path');
const fs = require('fs');

function loadAddon() {
  const candidates = [
    path.join(__dirname, 'build', 'Release', 'cosmic_engine.node'),
    path.join(__dirname, 'build', 'Debug', 'cosmic_engine.node'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return require(candidate);
    }
  }

  throw new Error(
    'cosmic_engine native addon is not built. Run `npm run build` in backend/engine_cpp first.'
  );
}

const addon = loadAddon();

module.exports = {
  allocateSharedFrame: addon.allocateSharedFrame,
  renderFrame: addon.renderFrame,
  renderFrameCUDA: addon.renderFrameCUDA,
  renderFrameAsync: addon.renderFrameAsync,
  getDeviceInfo: addon.getDeviceInfo,
  shutdown: addon.shutdown,
};
