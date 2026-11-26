'use strict';

/**
 * Cosmic Nix Binary IPC Protocol (Hot Path: 60-120 Hz)
 * Pre-allocated DataView / ArrayBuffer framing for zero-GC scrubbing telemetry,
 * gizmo 4x4 matrices, and engine profiler samples over direct MessagePort.
 */

const MAGIC = 0x434e5831; // 'CNX1'
const HEADER_BYTES = 16; // magic(4) + opcode(2) + flags(2) + seq(4) + payloadLen(4)

const OPCODE = Object.freeze({
  SCRUB_TELEMETRY: 0x01,
  GIZMO_MATRIX: 0x02,
  PROFILER_SAMPLE: 0x03,
  AUDIO_CLOCK_SYNC: 0x04,
  PING_BINARY: 0x05,
  PONG_BINARY: 0x06,
});

function createHeader(byteLength, opcode, seq = 0, flags = 0) {
  const buf = new ArrayBuffer(HEADER_BYTES + byteLength);
  const view = new DataView(buf);
  view.setUint32(0, MAGIC, true);
  view.setUint16(4, opcode, true);
  view.setUint16(6, flags, true);
  view.setUint32(8, seq >>> 0, true);
  view.setUint32(12, byteLength >>> 0, true);
  return { buf, view };
}

function encodeScrubTelemetry(
  { frame = 0, timeSec = 0, fps = 60, audioClockSec = 0, renderMs = 0, cacheHitRate = 0, vramMB = 0, ramCacheMB = 0 },
  seq = 0
) {
  // 8 x float64 = 64 bytes
  const { buf, view } = createHeader(64, OPCODE.SCRUB_TELEMETRY, seq);
  view.setFloat64(HEADER_BYTES + 0, Number(frame) || 0, true);
  view.setFloat64(HEADER_BYTES + 8, Number(timeSec) || 0, true);
  view.setFloat64(HEADER_BYTES + 16, Number(fps) || 60, true);
  view.setFloat64(HEADER_BYTES + 24, Number(audioClockSec) || 0, true);
  view.setFloat64(HEADER_BYTES + 32, Number(renderMs) || 0, true);
  view.setFloat64(HEADER_BYTES + 40, Number(cacheHitRate) || 0, true);
  view.setFloat64(HEADER_BYTES + 48, Number(vramMB) || 0, true);
  view.setFloat64(HEADER_BYTES + 56, Number(ramCacheMB) || 0, true);
  return buf;
}

function encodeGizmoMatrix(layerHash, mat16, seq = 0) {
  // uint32 layerHash + 16 x float32 = 68 bytes
  const { buf, view } = createHeader(68, OPCODE.GIZMO_MATRIX, seq);
  view.setUint32(HEADER_BYTES, layerHash >>> 0, true);
  for (let i = 0; i < 16; i++) {
    view.setFloat32(HEADER_BYTES + 4 + i * 4, Number(mat16 && mat16[i]) || (i % 5 === 0 ? 1 : 0), true);
  }
  return buf;
}

function encodeProfilerSample(
  { pass1Ms = 0, pass2Ms = 0, gpuUploadMs = 0, compositeMs = 0, totalMs = 0, activeWorkers = 0, cacheHits = 0, cacheMisses = 0 },
  seq = 0
) {
  // 5 x float32 (20) + 3 x uint32 (12) = 32 bytes
  const { buf, view } = createHeader(32, OPCODE.PROFILER_SAMPLE, seq);
  view.setFloat32(HEADER_BYTES + 0, Number(pass1Ms) || 0, true);
  view.setFloat32(HEADER_BYTES + 4, Number(pass2Ms) || 0, true);
  view.setFloat32(HEADER_BYTES + 8, Number(gpuUploadMs) || 0, true);
  view.setFloat32(HEADER_BYTES + 12, Number(compositeMs) || 0, true);
  view.setFloat32(HEADER_BYTES + 16, Number(totalMs) || 0, true);
  view.setUint32(HEADER_BYTES + 20, activeWorkers >>> 0, true);
  view.setUint32(HEADER_BYTES + 24, cacheHits >>> 0, true);
  view.setUint32(HEADER_BYTES + 28, cacheMisses >>> 0, true);
  return buf;
}

function encodeAudioClockSync({ masterTimeSec = 0, sampleRate = 48000, playing = 0, driftMs = 0 }, seq = 0) {
  // 2 x float64 + 1 x uint32 + 1 x float32 = 24 bytes
  const { buf, view } = createHeader(24, OPCODE.AUDIO_CLOCK_SYNC, seq);
  view.setFloat64(HEADER_BYTES + 0, Number(masterTimeSec) || 0, true);
  view.setFloat64(HEADER_BYTES + 8, Number(sampleRate) || 48000, true);
  view.setUint32(HEADER_BYTES + 16, playing ? 1 : 0, true);
  view.setFloat32(HEADER_BYTES + 20, Number(driftMs) || 0, true);
  return buf;
}

function encodeBinaryPing(timestampMs, seq = 0, isPong = false) {
  const { buf, view } = createHeader(8, isPong ? OPCODE.PONG_BINARY : OPCODE.PING_BINARY, seq);
  view.setFloat64(HEADER_BYTES, Number(timestampMs) || 0, true);
  return buf;
}

function decodeBinaryFrame(input) {
  let ab = null;
  let byteOffset = 0;
  let byteLength = 0;
  if (input instanceof ArrayBuffer) {
    ab = input;
    byteLength = input.byteLength;
  } else if (ArrayBuffer.isView(input)) {
    ab = input.buffer;
    byteOffset = input.byteOffset;
    byteLength = input.byteLength;
  } else {
    return null;
  }
  if (byteLength < HEADER_BYTES) return null;
  const view = new DataView(ab, byteOffset, byteLength);
  if (view.getUint32(0, true) !== MAGIC) return null;

  const opcode = view.getUint16(4, true);
  const flags = view.getUint16(6, true);
  const seq = view.getUint32(8, true);
  const payloadLen = view.getUint32(12, true);
  if (byteLength < HEADER_BYTES + payloadLen) return null;

  switch (opcode) {
    case OPCODE.SCRUB_TELEMETRY:
      if (payloadLen < 64) return null;
      return {
        opcode,
        flags,
        seq,
        payload: {
          frame: view.getFloat64(HEADER_BYTES + 0, true),
          timeSec: view.getFloat64(HEADER_BYTES + 8, true),
          fps: view.getFloat64(HEADER_BYTES + 16, true),
          audioClockSec: view.getFloat64(HEADER_BYTES + 24, true),
          renderMs: view.getFloat64(HEADER_BYTES + 32, true),
          cacheHitRate: view.getFloat64(HEADER_BYTES + 40, true),
          vramMB: view.getFloat64(HEADER_BYTES + 48, true),
          ramCacheMB: view.getFloat64(HEADER_BYTES + 56, true),
        },
      };
    case OPCODE.GIZMO_MATRIX: {
      if (payloadLen < 68) return null;
      const layerHash = view.getUint32(HEADER_BYTES, true);
      const mat16 = new Float32Array(16);
      for (let i = 0; i < 16; i++) {
        mat16[i] = view.getFloat32(HEADER_BYTES + 4 + i * 4, true);
      }
      return { opcode, flags, seq, payload: { layerHash, mat16 } };
    }
    case OPCODE.PROFILER_SAMPLE:
      if (payloadLen < 32) return null;
      return {
        opcode,
        flags,
        seq,
        payload: {
          pass1Ms: view.getFloat32(HEADER_BYTES + 0, true),
          pass2Ms: view.getFloat32(HEADER_BYTES + 4, true),
          gpuUploadMs: view.getFloat32(HEADER_BYTES + 8, true),
          compositeMs: view.getFloat32(HEADER_BYTES + 12, true),
          totalMs: view.getFloat32(HEADER_BYTES + 16, true),
          activeWorkers: view.getUint32(HEADER_BYTES + 20, true),
          cacheHits: view.getUint32(HEADER_BYTES + 24, true),
          cacheMisses: view.getUint32(HEADER_BYTES + 28, true),
        },
      };
    case OPCODE.AUDIO_CLOCK_SYNC:
      if (payloadLen < 24) return null;
      return {
        opcode,
        flags,
        seq,
        payload: {
          masterTimeSec: view.getFloat64(HEADER_BYTES + 0, true),
          sampleRate: view.getFloat64(HEADER_BYTES + 8, true),
          playing: view.getUint32(HEADER_BYTES + 16, true) !== 0,
          driftMs: view.getFloat32(HEADER_BYTES + 20, true),
        },
      };
    case OPCODE.PING_BINARY:
    case OPCODE.PONG_BINARY:
      if (payloadLen < 8) return null;
      return {
        opcode,
        flags,
        seq,
        payload: { timestampMs: view.getFloat64(HEADER_BYTES, true) },
      };
    default:
      return { opcode, flags, seq, payload: null };
  }
}

module.exports = {
  MAGIC,
  HEADER_BYTES,
  OPCODE,
  encodeScrubTelemetry,
  encodeGizmoMatrix,
  encodeProfilerSample,
  encodeAudioClockSync,
  encodeBinaryPing,
  decodeBinaryFrame,
};
