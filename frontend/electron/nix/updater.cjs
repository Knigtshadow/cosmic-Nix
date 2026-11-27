/**
 * Nix Update Checker — HTTPS-only manifest check.
 */
'use strict';

const https = require('node:https');

function checkForUpdates(currentVersion, manifestUrl = process.env.NIX_UPDATE_URL || '') {
  if (!manifestUrl) {
    return Promise.resolve({ currentVersion, updateAvailable: false, status: 'no-feed-configured' });
  }
  let parsed;
  try {
    parsed = new URL(manifestUrl);
  } catch {
    return Promise.resolve({ currentVersion, updateAvailable: false, status: 'invalid-url' });
  }
  if (parsed.protocol !== 'https:') {
    return Promise.resolve({ currentVersion, updateAvailable: false, status: 'blocked-insecure-protocol' });
  }

  return new Promise((resolve) => {
    const req = https.get(parsed, { timeout: 5000 }, (res) => {
      let body = '';
      res.on('data', (c) => {
        body += c;
        if (body.length > 65536) req.destroy();
      });
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          const latest = String(data.version || currentVersion);
          resolve({
            currentVersion,
            latestVersion: latest,
            updateAvailable: latest !== currentVersion,
            downloadUrl: typeof data.downloadUrl === 'string' && data.downloadUrl.startsWith('https://') ? data.downloadUrl : null,
            notes: String(data.notes || '').slice(0, 1000),
          });
        } catch {
          resolve({ currentVersion, updateAvailable: false, status: 'invalid-manifest' });
        }
      });
    });
    req.on('error', () => resolve({ currentVersion, updateAvailable: false, status: 'offline' }));
  });
}

module.exports = { checkForUpdates };
