import { MediaSourceMetadata } from '@/types/core';
import { AudioEngine } from '@/engine/AudioEngine';
import { MediaDecoderRing } from '@/engine/CompositorEngine';

const AUDIO_EXTS = new Set(['.wav', '.mp3', '.ogg', '.flac', '.aac', '.m4a']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

const probeCache = new Map<string, MediaSourceMetadata>();

/**
 * Probes real resolution and duration metadata for local video, image, and audio assets.
 */
export async function probeMediaMetadata(
  sourcePath: string,
  ext: string,
  compositionFps = 30
): Promise<MediaSourceMetadata> {
  const cached = probeCache.get(sourcePath);
  if (cached) return cached;

  const lower = ext.toLowerCase();
  const safeFps = Math.max(1, compositionFps);

  if (AUDIO_EXTS.has(lower)) {
    const buffer = await AudioEngine.getInstance().decodeAudioFromUrl(sourcePath);
    if (buffer && Number.isFinite(buffer.duration) && buffer.duration > 0) {
      const meta: MediaSourceMetadata = {
        durationSec: buffer.duration,
        durationFrames: Math.max(1, Math.round(buffer.duration * safeFps)),
        fps: safeFps,
      };
      probeCache.set(sourcePath, meta);
      return meta;
    }
    return { fps: safeFps };
  }

  const mediaUrl = MediaDecoderRing.toMediaUrl(sourcePath);
  if (!mediaUrl || typeof document === 'undefined') {
    return { fps: safeFps };
  }

  if (IMAGE_EXTS.has(lower)) {
    const meta = await new Promise<MediaSourceMetadata>((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => resolve({ fps: safeFps }), 1500);
      img.onload = () => {
        clearTimeout(timer);
        resolve({
          width: img.naturalWidth || 1280,
          height: img.naturalHeight || 720,
          fps: safeFps,
          durationFrames: 300,
        });
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve({ fps: safeFps });
      };
      img.src = mediaUrl;
    });
    probeCache.set(sourcePath, meta);
    return meta;
  }

  // Video probe via offscreen <video> metadata header read
  const meta = await new Promise<MediaSourceMetadata>((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = false;
    const cleanup = () => {
      try {
        video.removeAttribute('src');
        video.load();
      } catch (_) {
        // Ignore cleanup issues
      }
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve({ fps: safeFps });
    }, 2000);

    video.addEventListener(
      'loadedmetadata',
      () => {
        clearTimeout(timer);
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined;
        const result: MediaSourceMetadata = {
          width: video.videoWidth || undefined,
          height: video.videoHeight || undefined,
          fps: safeFps,
          durationSec: dur,
          durationFrames: dur ? Math.max(1, Math.round(dur * safeFps)) : undefined,
        };
        cleanup();
        resolve(result);
      },
      { once: true }
    );
    video.addEventListener(
      'error',
      () => {
        clearTimeout(timer);
        cleanup();
        resolve({ fps: safeFps });
      },
      { once: true }
    );
    video.src = mediaUrl;
  });

  probeCache.set(sourcePath, meta);
  return meta;
}
