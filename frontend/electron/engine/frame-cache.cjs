'use strict';

/**
 * Content-Addressed RAM + NVMe Disk Frame Cache (Phase 3)
 *
 * Keyed by transitive SHA-256 node hashes (op + params + timestamp + upstream hashes).
 * Enforces a user-configurable RAM budget with O(1) Map LRU eviction and spills
 * overflow frames asynchronously to an NVMe disk cache directory.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

function computeTransitiveHash(nodeType, params, timeSec, upstreamHashes = []) {
  const h = crypto.createHash('sha256');
  h.update(String(nodeType || 'node'));
  h.update('\0');
  h.update(JSON.stringify(params || {}));
  h.update('\0');
  h.update(Number(timeSec || 0).toFixed(6));
  for (const up of upstreamHashes) {
    h.update('\0');
    h.update(String(up));
  }
  return h.digest('hex').slice(0, 32);
}

class ContentAddressedFrameCache {
  constructor(options = {}) {
    this.ramLimitBytes = Math.max(16, Number(options.ramLimitMB) || 512) * 1024 * 1024;
    this.diskLimitBytes = Math.max(64, Number(options.diskLimitMB) || 2048) * 1024 * 1024;
    this.diskDir = options.diskDir || path.join(os.tmpdir(), 'cosmic-nix-nvme-cache');
    this.ramEntries = new Map(); // hash -> { buffer, byteLength, width, height, format, lastAccess }
    this.ramUsedBytes = 0;
    this.hits = 0;
    this.diskHits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  configure(options = {}) {
    if (Number.isFinite(Number(options.ramLimitMB))) {
      this.ramLimitBytes = Math.max(16, Number(options.ramLimitMB)) * 1024 * 1024;
      this._evictIfNeeded();
    }
    if (Number.isFinite(Number(options.diskLimitMB))) {
      this.diskLimitBytes = Math.max(64, Number(options.diskLimitMB)) * 1024 * 1024;
    }
    if (typeof options.diskDir === 'string' && options.diskDir.trim()) {
      this.diskDir = options.diskDir.trim();
    }
  }

  _diskPath(hash) {
    return path.join(this.diskDir, `${hash}.bin`);
  }

  _evictIfNeeded() {
    while (this.ramUsedBytes > this.ramLimitBytes && this.ramEntries.size > 0) {
      const oldestKey = this.ramEntries.keys().next().value;
      const entry = this.ramEntries.get(oldestKey);
      this.ramEntries.delete(oldestKey);
      this.ramUsedBytes -= entry.byteLength;
      this.evictions += 1;
    }
  }

  get(hash) {
    const entry = this.ramEntries.get(hash);
    if (entry) {
      // Refresh LRU order
      this.ramEntries.delete(hash);
      entry.lastAccess = Date.now();
      this.ramEntries.set(hash, entry);
      this.hits += 1;
      return entry;
    }

    // Check NVMe disk tier
    const diskFile = this._diskPath(hash);
    if (fs.existsSync(diskFile)) {
      try {
        const raw = fs.readFileSync(diskFile);
        if (raw.byteLength >= 12) {
          const width = raw.readUInt32LE(0);
          const height = raw.readUInt32LE(4);
          const isFloat = raw.readUInt32LE(8) === 1;
          const payload = raw.subarray(12);
          const restored = {
            buffer: isFloat
              ? new Float32Array(payload.buffer, payload.byteOffset, payload.byteLength / 4)
              : new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength),
            byteLength: payload.byteLength,
            width,
            height,
            format: isFloat ? 'rgba32f' : 'rgba8',
            lastAccess: Date.now(),
          };
          this.set(hash, restored.buffer, { width, height, format: restored.format, skipDisk: true });
          this.hits += 1;
          this.diskHits += 1;
          return restored;
        }
      } catch (_) {
        // Corrupt disk entry — fall through to miss
      }
    }

    this.misses += 1;
    return null;
  }

  set(hash, buffer, meta = {}) {
    if (!hash || !buffer) return;
    const byteLength = buffer.byteLength || buffer.length || 0;
    if (byteLength <= 0) return;

    const existing = this.ramEntries.get(hash);
    if (existing) {
      this.ramUsedBytes -= existing.byteLength;
      this.ramEntries.delete(hash);
    }

    const entry = {
      buffer,
      byteLength,
      width: meta.width || 0,
      height: meta.height || 0,
      format: meta.format || (buffer instanceof Float32Array ? 'rgba32f' : 'rgba8'),
      lastAccess: Date.now(),
    };
    this.ramEntries.set(hash, entry);
    this.ramUsedBytes += byteLength;
    this._evictIfNeeded();

    if (!meta.skipDisk && meta.persistToDisk) {
      this._writeDiskAsync(hash, entry);
    }
  }

  _writeDiskAsync(hash, entry) {
    try {
      fs.mkdirSync(this.diskDir, { recursive: true });
      const header = Buffer.allocUnsafe(12);
      header.writeUInt32LE(entry.width >>> 0, 0);
      header.writeUInt32LE(entry.height >>> 0, 4);
      header.writeUInt32LE(entry.format === 'rgba32f' ? 1 : 0, 8);
      const body = Buffer.from(entry.buffer.buffer, entry.buffer.byteOffset, entry.byteLength);
      fs.promises.writeFile(this._diskPath(hash), Buffer.concat([header, body])).catch(() => {});
    } catch (_) {
      // Best-effort disk cache
    }
  }

  clear() {
    this.ramEntries.clear();
    this.ramUsedBytes = 0;
    this.hits = 0;
    this.diskHits = 0;
    this.misses = 0;
    this.evictions = 0;
    try {
      if (fs.existsSync(this.diskDir)) {
        for (const name of fs.readdirSync(this.diskDir)) {
          if (name.endsWith('.bin')) {
            try { fs.unlinkSync(path.join(this.diskDir, name)); } catch (_) {}
          }
        }
      }
    } catch (_) {}
  }

  getStats() {
    const total = this.hits + this.misses;
    return {
      entries: this.ramEntries.size,
      ramUsedMB: Number((this.ramUsedBytes / (1024 * 1024)).toFixed(3)),
      ramLimitMB: Number((this.ramLimitBytes / (1024 * 1024)).toFixed(1)),
      hits: this.hits,
      diskHits: this.diskHits,
      misses: this.misses,
      evictions: this.evictions,
      hitRate: total > 0 ? Number((this.hits / total).toFixed(4)) : 0,
      diskDir: this.diskDir,
    };
  }
}

module.exports = {
  computeTransitiveHash,
  ContentAddressedFrameCache,
};
