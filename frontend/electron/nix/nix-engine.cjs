/**
 * Nix Engine Controller — Persistent NDJSON-over-TCP client (127.0.0.1:9877).
 */
'use strict';

const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

class NixTcpClient {
  constructor(port = 9877, host = '127.0.0.1') {
    this.port = port;
    this.host = host;
    this.socket = null;
    this.buffer = '';
    this.nextId = 1;
    this.pending = new Map();
  }

  connect() {
    if (this.socket && !this.socket.destroyed) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host: this.host, port: this.port });
      sock.setEncoding('utf8');
      sock.once('connect', () => { this.socket = sock; resolve(); });
      sock.once('error', (err) => reject(err));
      sock.on('data', (chunk) => this._onData(chunk));
      sock.on('close', () => {
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error('Nix engine control connection closed'));
        }
        this.pending.clear();
        this.socket = null;
      });
    });
  }

  _onData(chunk) {
    this.buffer += chunk;
    let idx;
    while ((idx = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      const entry = this.pending.get(msg.id);
      if (!entry) continue;
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new Error(msg.error || 'Nix engine command failed'));
    }
  }

  async request(method, params = {}, timeoutMs = 55000) {
    await this.connect();
    const id = this.nextId++;
    const payload = JSON.stringify({ id, method, params }) + '\n';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Nix engine timeout on ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.write(payload);
    });
  }

  execute(command, params = {}) {
    return this.request('engine.execute', { command, params });
  }

  renderFrame(opts = {}) {
    return this.request('render.frame', { base64: true, ...opts });
  }

  inspect() {
    return this.request('ui.inspect', {});
  }

  close() {
    if (this.socket && !this.socket.destroyed) this.socket.destroy();
  }
}

class NixEngineManager {
  constructor(appRoot, opts = {}) {
    this.appRoot = appRoot;
    this.resourcesPath = opts.resourcesPath || process.resourcesPath || '';
    this.userDataPath = opts.userDataPath || '';
    this.port = Number(process.env.NIX_CONTROL_PORT || 9877);
    this.engineProc = null;
    this.client = new NixTcpClient(this.port);
    this.controlClient = new NixTcpClient(this.port);
  }

  getDataDir() {
    const dir = (process.env.NIX_CONFIG_DIR && process.env.NIX_CONFIG_DIR.trim())
      || (this.userDataPath ? path.join(this.userDataPath, 'NixData') : path.join(this.appRoot, 'bin', 'NixData'));
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  resolveBinary(kind) {
    const map = {
      engine: ['bin/nix-engine.exe', 'nix-engine.exe', 'bin/nix-engine'],
      cli: ['bin/nix-cli.exe', 'nix-cli.exe', 'bin/nix-cli'],
    };
    const roots = [this.resourcesPath, this.appRoot].filter(Boolean);
    for (const root of roots) {
      for (const rel of map[kind] || []) {
        const full = path.join(root, rel);
        if (fs.existsSync(full)) return full;
      }
    }
    return null;
  }

  getStatus() {
    const enginePath = this.resolveBinary('engine');
    const cliPath = this.resolveBinary('cli');
    let dataDir = null;
    try {
      dataDir = this.getDataDir();
    } catch (_) {
      dataDir = null;
    }
    return {
      available: Boolean(enginePath),
      enginePath,
      cliPath,
      port: this.port,
      dataDir,
    };
  }

  async start(opts = {}) {
    const exe = this.resolveBinary('engine');
    if (!exe) {
      throw new Error('Nix GPU engine binary not found (bin/nix-engine.exe).');
    }
    const dataDir = this.getDataDir();
    if (!this.engineProc || this.engineProc.killed) {
      const args = ['--control', String(this.port)];
      if (opts.showHome) args.push('--home');
      this.engineProc = spawn(exe, args, {
        cwd: path.dirname(exe),
        env: { ...process.env, NIX_CONFIG_DIR: dataDir },
        stdio: 'pipe',
        windowsHide: true,
      });
      this.engineProc.on('exit', () => {
        this.engineProc = null;
      });
    }
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        await this.client.connect();
        const caps = await this.client.execute('app.capabilities', {});
        return { connected: true, port: this.port, enginePath: exe, capabilities: caps };
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    throw new Error(`Timed out connecting to Nix engine on 127.0.0.1:${this.port}`);
  }

  async openNativeStudio() {
    const exe = this.resolveBinary('engine');
    if (!exe) throw new Error('Nix GPU engine binary not found.');
    spawn(exe, [], {
      cwd: path.dirname(exe),
      env: { ...process.env, NIX_CONFIG_DIR: this.getDataDir() },
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
    return { launched: true };
  }

  shutdown() {
    this.client.close();
    this.controlClient.close();
    if (this.engineProc && !this.engineProc.killed) {
      this.engineProc.kill();
      this.engineProc = null;
    }
  }
}

module.exports = { NixTcpClient, NixEngineManager };
