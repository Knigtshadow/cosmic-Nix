'use strict';

/**
 * Native High-Precision Audio Master Clock & FFmpeg Hardware Decode Seek Table (Phase 3)
 *
 * Drives playback synchronization from a monotonic nanosecond clock (`process.hrtime.bigint()`)
 * and builds binary-searchable GOP keyframe tables via `ffprobe` for instant scrubbing.
 */

const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

class NativeAudioClock {
  constructor(sampleRate = 48000) {
    this.sampleRate = sampleRate;
    this.playing = false;
    this.rate = 1.0;
    this.anchorMediaSec = 0.0;
    this.anchorHrNs = process.hrtime.bigint();
  }

  getTimeSec() {
    if (!this.playing) return this.anchorMediaSec;
    const elapsedSec = Number(process.hrtime.bigint() - this.anchorHrNs) / 1e9;
    return Math.max(0, this.anchorMediaSec + elapsedSec * this.rate);
  }

  play(rate = 1.0) {
    this.anchorMediaSec = this.getTimeSec();
    this.anchorHrNs = process.hrtime.bigint();
    this.rate = Number(rate) || 1.0;
    this.playing = true;
    return this.getState();
  }

  pause() {
    this.anchorMediaSec = this.getTimeSec();
    this.anchorHrNs = process.hrtime.bigint();
    this.playing = false;
    return this.getState();
  }

  seek(timeSec) {
    this.anchorMediaSec = Math.max(0, Number(timeSec) || 0);
    this.anchorHrNs = process.hrtime.bigint();
    return this.getState();
  }

  control(cmd = {}) {
    switch (cmd.action) {
      case 'play':
        return this.play(cmd.rate);
      case 'pause':
        return this.pause();
      case 'seek':
        return this.seek(cmd.timeSec);
      default:
        return this.getState();
    }
  }

  getState() {
    return {
      masterTimeSec: Number(this.getTimeSec().toFixed(6)),
      sampleRate: this.sampleRate,
      playing: this.playing,
      rate: this.rate,
    };
  }
}

function getHardwareDecodeArgs() {
  if (process.platform === 'win32') return ['-hwaccel', 'd3d11va'];
  if (process.platform === 'darwin') return ['-hwaccel', 'videotoolbox'];
  return ['-hwaccel', 'vaapi'];
}

async function buildKeyframeSeekTable(mediaPath) {
  const ffprobe = process.env.COSMIC_FFPROBE_BIN || 'ffprobe';
  const { stdout } = await execFileAsync(
    ffprobe,
    [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-skip_frame', 'nokey',
      '-show_entries', 'frame=pkt_pts_time',
      '-of', 'csv=p=0',
      mediaPath,
    ],
    { timeout: 15000, windowsHide: true }
  );
  const keyframes = stdout
    .split(/\r?\n/)
    .map((line) => parseFloat(line.trim()))
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  return { mediaPath, count: keyframes.length, keyframes };
}

function findNearestKeyframe(keyframes, targetSec) {
  if (!Array.isArray(keyframes) || keyframes.length === 0) return 0;
  let lo = 0;
  let hi = keyframes.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (keyframes[mid] <= targetSec) {
      best = keyframes[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

module.exports = {
  NativeAudioClock,
  getHardwareDecodeArgs,
  buildKeyframeSeekTable,
  findNearestKeyframe,
};
