/**
 * Nix Watch-Folder Automation Queue
 * Monitors a folder for .json render job manifests, renders them sequentially,
 * and moves finished manifests to done/ or failed/.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

class NixWatchFolder {
  constructor(exportPipeline) {
    this.exporter = exportPipeline;
    this.watchDir = null;
    this.timer = null;
    this.busy = false;
    this.history = [];
    this.onEvent = null;
  }

  start(dirPath, onEvent) {
    this.stop();
    fs.mkdirSync(dirPath, { recursive: true });
    fs.mkdirSync(path.join(dirPath, 'done'), { recursive: true });
    fs.mkdirSync(path.join(dirPath, 'failed'), { recursive: true });
    this.watchDir = dirPath;
    this.onEvent = onEvent;
    this.timer = setInterval(() => this._scan(), 2500);
    this._scan();
    return { watching: true, dir: dirPath };
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.watchDir = null;
    return { watching: false };
  }

  status() {
    return { watching: Boolean(this.timer), dir: this.watchDir, busy: this.busy, history: this.history.slice(0, 30) };
  }

  async _scan() {
    if (this.busy || !this.watchDir) return;
    let entries;
    try { entries = fs.readdirSync(this.watchDir); } catch { return; }
    const jobFiles = entries.filter((f) => f.endsWith('.json')).sort();
    if (jobFiles.length === 0) return;

    this.busy = true;
    const file = jobFiles[0];
    const full = path.join(this.watchDir, file);
    const startedAt = new Date().toISOString();

    try {
      const job = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (this.onEvent) this.onEvent({ type: 'started', file, job });
      const res = await this.exporter.exportProject(job, (p) => {
        if (this.onEvent) this.onEvent({ type: 'progress', file, progress: p });
      });
      fs.renameSync(full, path.join(this.watchDir, 'done', file));
      const rec = { file, status: 'done', out: res.out, startedAt, finishedAt: new Date().toISOString() };
      this.history.unshift(rec);
      if (this.onEvent) this.onEvent({ type: 'done', record: rec });
    } catch (err) {
      try { fs.renameSync(full, path.join(this.watchDir, 'failed', file)); } catch {}
      const rec = { file, status: 'failed', error: String(err), startedAt, finishedAt: new Date().toISOString() };
      this.history.unshift(rec);
      if (this.onEvent) this.onEvent({ type: 'failed', record: rec });
    } finally {
      this.busy = false;
    }
  }
}

module.exports = { NixWatchFolder };
