/**
 * Nix Security Guards — IPC sender verification, command/encoder allowlists, and safe path checks.
 */
'use strict';

const path = require('node:path');

const ALLOWED_FORMATS = new Set(['h264', 'hevc', 'av1', 'prores', 'webm', 'png', 'jpeg', 'tiff', 'exr', 'tga', 'gif', 'wav', 'aiff']);
const ALLOWED_HW_ENCODERS = new Set(['native', 'h264_nvenc', 'hevc_nvenc', 'av1_nvenc', 'h264_qsv', 'hevc_qsv', 'h264_amf', 'hevc_amf']);
const ALLOWED_PRORES = new Set(['proxy', 'lt', 'standard', 'hq', '4444', '4444xq']);
const ALLOWED_RES = new Set(['full', 'half', 'third', 'quarter']);
const SAFE_COMMAND_RE = /^[a-zA-Z][a-zA-Z0-9._-]{1,64}$/;
const LOOPBACK_HTTP_RE = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/i;

function assertTrustedSender(event) {
  const url = event?.senderFrame?.url || '';
  if (url.startsWith('file://') || LOOPBACK_HTTP_RE.test(url)) return;
  throw new Error(`Blocked IPC call from untrusted origin: ${url}`);
}

function assertSafeCommand(cmd) {
  if (typeof cmd !== 'string' || !SAFE_COMMAND_RE.test(cmd)) {
    throw new Error(`Rejected invalid engine command: ${String(cmd)}`);
  }
  return cmd;
}

function sanitizeExportOptions(opts = {}) {
  const out = String(opts.out || '').trim();
  if (!out || out.includes('\0') || out.startsWith('-')) {
    throw new Error('Invalid export output path');
  }
  const format = String(opts.format || 'h264').toLowerCase();
  if (!ALLOWED_FORMATS.has(format)) throw new Error(`Unsupported export format: ${format}`);

  const hwEncoder = String(opts.hwEncoder || 'native');
  if (!ALLOWED_HW_ENCODERS.has(hwEncoder)) throw new Error(`Unsupported encoder: ${hwEncoder}`);

  const clean = { out, format, hwEncoder, gpu: opts.gpu !== false };
  if (opts.prores) {
    const pr = String(opts.prores).toLowerCase();
    if (!ALLOWED_PRORES.has(pr)) throw new Error(`Invalid ProRes profile: ${pr}`);
    clean.prores = pr;
  }
  if (opts.resolution) {
    const res = String(opts.resolution).toLowerCase();
    if (!ALLOWED_RES.has(res)) throw new Error(`Invalid resolution: ${res}`);
    clean.resolution = res;
  }
  if (opts.fps !== undefined) {
    const fps = Number(opts.fps);
    if (!Number.isFinite(fps) || fps < 1 || fps > 240) throw new Error('FPS must be between 1 and 240');
    clean.fps = fps;
  }
  if (opts.project && !String(opts.project).startsWith('-')) clean.project = String(opts.project);
  if (opts.template && !String(opts.template).startsWith('-')) clean.template = String(opts.template);
  if (opts.values && !String(opts.values).startsWith('-')) clean.values = String(opts.values);
  if (opts.comp && !String(opts.comp).startsWith('-')) clean.comp = String(opts.comp);
  if (opts.bitrate && /^\d{1,4}[kKmM]$/.test(String(opts.bitrate))) clean.bitrate = String(opts.bitrate);
  return clean;
}

function safeBaseName(filePath) {
  const base = path.basename(String(filePath || '').replace(/\\/g, '/'));
  if (!base || base === '.' || base === '..' || base.includes('\0')) {
    throw new Error(`Unsafe filename: ${filePath}`);
  }
  return base;
}

module.exports = {
  assertTrustedSender,
  assertSafeCommand,
  sanitizeExportOptions,
  safeBaseName,
};
