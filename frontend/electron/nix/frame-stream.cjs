/**
 * Nix Frame Streamer — Coalesced scrub rendering + LRU binary frame cache + lookahead prefetcher.
 */
'use strict';

class NixFrameStreamer {
  constructor(engineManager, maxCacheEntries = 240) {
    this.engine = engineManager;
    this.maxCacheEntries = maxCacheEntries;
    this.cache = new Map();
    this.inFlight = false;
    this.queuedReq = null;
    this.generation = 0;
  }

  invalidateCache() {
    this.cache.clear();
    this.generation += 1;
  }

  stats() {
    return { cachedFrames: this.cache.size, maxCacheEntries: this.maxCacheEntries, generation: this.generation };
  }

  _cacheKey(opts) {
    const comp = opts.comp || '_active';
    const time = Number(opts.time || 0).toFixed(3);
    const maxSide = Number(opts.max_side || 1280);
    return `${this.generation}:${comp}:${time}:${maxSide}`;
  }

  _putCache(key, value) {
    if (this.cache.has(key)) this.cache.delete(key);
    this.cache.set(key, value);
    if (this.cache.size > this.maxCacheEntries) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }
  }

  async requestFrame(opts = {}) {
    const key = this._cacheKey(opts);
    if (!opts.bypassCache && this.cache.has(key)) {
      const cached = this.cache.get(key);
      this.cache.delete(key);
      this.cache.set(key, cached);
      return { ...cached, fromCache: true };
    }

    if (this.inFlight) {
      return new Promise((resolve, reject) => {
        if (this.queuedReq) this.queuedReq.resolve({ skipped: true });
        this.queuedReq = { opts, resolve, reject };
      });
    }
    return this._renderNow(opts);
  }

  async prefetchRange(startSec, count = 4, fps = 24, maxSide = 960) {
    const step = 1 / fps;
    let warmed = 0;
    for (let i = 1; i <= count; i++) {
      const t = Number((startSec + i * step).toFixed(3));
      const key = this._cacheKey({ time: t, max_side: maxSide });
      if (!this.cache.has(key) && !this.inFlight) {
        try {
          await this._renderNow({ time: t, max_side: maxSide });
          warmed += 1;
        } catch {
          break;
        }
      }
    }
    return { warmed };
  }

  async _renderNow(opts) {
    this.inFlight = true;
    try {
      const reply = await this.engine.client.renderFrame({
        comp: opts.comp,
        time: opts.time ?? 0,
        max_side: opts.max_side ?? 1280,
        base64: true,
      });
      const bytes = reply.png ? new Uint8Array(Buffer.from(reply.png, 'base64')) : new Uint8Array(0);
      const result = {
        comp: reply.comp,
        time: reply.time,
        width: reply.width,
        height: reply.height,
        bytes,
        fromCache: false,
      };
      this._putCache(this._cacheKey(opts), result);
      return result;
    } finally {
      this.inFlight = false;
      if (this.queuedReq) {
        const next = this.queuedReq;
        this.queuedReq = null;
        this._renderNow(next.opts).then(next.resolve, next.reject);
      }
    }
  }
}

module.exports = { NixFrameStreamer };
