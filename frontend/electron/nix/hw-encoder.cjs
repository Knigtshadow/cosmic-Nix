/**
 * Nix Export & Hardware GPU Encoding Pipeline (Native Rust + Optional NVENC/QSV/AMF).
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { sanitizeExportOptions } = require('./security.cjs');

function resolveFfmpegBin() {
  return process.env.COSMIC_FFMPEG_BIN || 'ffmpeg';
}

class NixExportPipeline {
  constructor(engineManager) {
    this.engine = engineManager;
    this.activeProc = null;
  }

  detectHardwareEncoders() {
    const available = { ffmpeg: false, nvenc: false, qsv: false, amf: false, encoders: [] };
    try {
      const out = execFileSync(resolveFfmpegBin(), ['-hide_banner', '-encoders'], {
        encoding: 'utf8',
        timeout: 4000,
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true,
      });
      available.ffmpeg = true;
      for (const enc of ['h264_nvenc', 'hevc_nvenc', 'av1_nvenc', 'h264_qsv', 'hevc_qsv', 'h264_amf', 'hevc_amf']) {
        if (out.includes(enc)) {
          available.encoders.push(enc);
          if (enc.endsWith('_nvenc')) available.nvenc = true;
          if (enc.endsWith('_qsv')) available.qsv = true;
          if (enc.endsWith('_amf')) available.amf = true;
        }
      }
    } catch {
      // Pure-Rust encoders remain active without FFmpeg
    }
    return available;
  }

  async exportProject(rawOpts, onProgress) {
    const opts = sanitizeExportOptions(rawOpts);
    const cli = this.engine.resolveBinary('cli');
    if (!cli) throw new Error('nix-cli.exe not found in bin/.');
    if (opts.hwEncoder && opts.hwEncoder !== 'native') {
      return this._exportWithHardwareEncoder(cli, opts, onProgress);
    }
    return this._runNativeCliRender(cli, opts, onProgress);
  }

  _runNativeCliRender(cli, opts, onProgress) {
    const args = ['render'];
    if (opts.project) args.push('--project', opts.project);
    if (opts.template) args.push('--template', opts.template);
    if (opts.values) args.push('--values', opts.values);
    if (opts.comp) args.push('--comp', opts.comp);
    args.push('--out', opts.out);
    if (opts.format) args.push('--format', opts.format);
    if (opts.resolution) args.push('--resolution', opts.resolution);
    if (opts.fps) args.push('--fps', String(opts.fps));
    if (opts.prores) args.push('--prores', opts.prores);
    if (opts.gpu !== false) args.push('--gpu');
    args.push('--progress');

    return new Promise((resolve, reject) => {
      const proc = spawn(cli, args, { cwd: this.engine.getDataDir(), windowsHide: true });
      this.activeProc = proc;
      let stderrTail = '';
      proc.stderr.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        stderrTail = (stderrTail + text).slice(-2000);
        for (const line of text.split(/\r?\n/)) {
          const m = /^progress\s+(\d+)\s+(\d+)\s+([\d.]+)\s+(\S+)/.exec(line.trim());
          if (m && onProgress) {
            onProgress({
              stage: 'render',
              done: Number(m[1]),
              total: Number(m[2]),
              elapsedSec: Number(m[3]),
              remainingSec: m[4] === '-' ? null : Number(m[4]),
            });
          }
        }
      });
      proc.on('close', (code) => {
        this.activeProc = null;
        if (code === 0) resolve({ ok: true, out: opts.out, encoder: 'native-rust' });
        else reject(new Error(`nix-cli render failed (exit ${code}): ${stderrTail}`));
      });
      proc.on('error', (err) => {
        this.activeProc = null;
        reject(err);
      });
    });
  }

  async _exportWithHardwareEncoder(cli, opts, onProgress) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nix-hw-'));
    const seqPattern = path.join(tmpDir, 'frame_%06d.png');
    const wavPath = path.join(tmpDir, 'audio.wav');
    const fps = Number(opts.fps || 30);

    try {
      await this._runNativeCliRender(
        cli,
        { ...opts, out: seqPattern, format: 'png', hwEncoder: 'native' },
        (p) => onProgress && onProgress({ ...p, stage: 'frames' })
      );
      let hasAudio = false;
      try {
        await this._runNativeCliRender(cli, { ...opts, out: wavPath, format: 'wav', hwEncoder: 'native' }, null);
        hasAudio = fs.existsSync(wavPath) && fs.statSync(wavPath).size > 44;
      } catch {
        hasAudio = false;
      }

      if (onProgress) onProgress({ stage: 'hw-encode', done: 0, total: 100, elapsedSec: 0, remainingSec: null });
      const ffArgs = ['-y', '-framerate', String(fps), '-i', seqPattern];
      if (hasAudio) ffArgs.push('-i', wavPath);
      ffArgs.push('-c:v', opts.hwEncoder, '-pix_fmt', 'yuv420p', '-b:v', opts.bitrate || '16M', '-movflags', '+faststart');
      if (hasAudio) ffArgs.push('-c:a', 'aac', '-b:a', '256k', '-shortest');
      ffArgs.push(opts.out);

      await new Promise((resolve, reject) => {
        const proc = spawn(resolveFfmpegBin(), ffArgs, { cwd: this.engine.getDataDir(), windowsHide: true });
        this.activeProc = proc;
        let errBuf = '';
        proc.stderr.on('data', (d) => { errBuf = (errBuf + d.toString()).slice(-2000); });
        proc.on('close', (code) => {
          this.activeProc = null;
          if (code === 0) resolve();
          else reject(new Error(`FFmpeg ${opts.hwEncoder} failed (exit ${code}): ${errBuf}`));
        });
        proc.on('error', (err) => {
          this.activeProc = null;
          reject(err);
        });
      });

      if (onProgress) onProgress({ stage: 'done', done: 100, total: 100, elapsedSec: 0, remainingSec: 0 });
      return { ok: true, out: opts.out, encoder: opts.hwEncoder };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  async batchRenderTemplate(templatePath, variants, outDir, format = 'h264', onProgress) {
    fs.mkdirSync(outDir, { recursive: true });
    const results = [];
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      const valFile = path.join(os.tmpdir(), `nix-variant-${Date.now()}-${i}.json`);
      fs.writeFileSync(valFile, JSON.stringify(v.values || v, null, 2), 'utf8');
      const outName = v.outputName || `variant_${String(i + 1).padStart(3, '0')}.${format === 'prores' ? 'mov' : 'mp4'}`;
      const outPath = path.join(outDir, outName);
      try {
        const res = await this.exportProject(
          { template: templatePath, values: valFile, out: outPath, format, gpu: true },
          (p) => onProgress && onProgress({ ...p, batchIndex: i + 1, batchTotal: variants.length, outName })
        );
        results.push(res);
      } finally {
        fs.rmSync(valFile, { force: true });
      }
    }
    return results;
  }

  stop() {
    if (this.activeProc && !this.activeProc.killed) {
      this.activeProc.kill();
      this.activeProc = null;
      return Promise.resolve({ stopped: true });
    }
    return this.engine.controlClient.execute('renderQueue.stop', {}).catch(() => ({ stopped: false }));
  }
}

module.exports = { NixExportPipeline };
