// Phase 12: Proxy Cache Manager — browser-side cache control
// Manages in-memory frame cache and coordinates with backend cache endpoints

const FRAME_CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const MAX_FRAME_CACHE_SIZE = 50; // max entries in memory

const frameMemoryCache = new Map<string, { data: string; timestamp: number }>();

export interface CacheEntry {
  path: string;
  size: number;
  createdAt: number;
  type: 'thumbnail' | 'proxy' | 'frame';
}

export function initProxyCache(): void {
  // Ensure backend cache dirs exist — triggered via API call
  fetch('/api/cache/init', { method: 'POST' }).catch(() => {
    // Server may not have endpoint yet — non-fatal
  });
}

export function getCachedFrame(videoPath: string, timeSec: number): { data: string; found: boolean } | null {
  const key = `${videoPath.replace(/[^a-zA-Z0-9]/g, '_')}_${timeSec.toFixed(2)}`;
  const cached = frameMemoryCache.get(key);
  if (cached && Date.now() - cached.timestamp < FRAME_CACHE_TTL) {
    return { data: cached.data, found: true };
  }
  return null;
}

export function setCachedFrame(videoPath: string, timeSec: number, dataUrl: string): void {
  // LRU eviction
  if (frameMemoryCache.size >= MAX_FRAME_CACHE_SIZE) {
    const oldest = frameMemoryCache.keys().next().value;
    if (oldest) frameMemoryCache.delete(oldest);
  }
  const key = `${videoPath.replace(/[^a-zA-Z0-9]/g, '_')}_${timeSec.toFixed(2)}`;
  frameMemoryCache.set(key, { data: dataUrl, timestamp: Date.now() });
}

export function clearFrameCache(): void {
  frameMemoryCache.clear();
  fetch('/api/cache/clear', { method: 'POST' }).catch(() => {});
}

export async function getCacheStats(): Promise<{ thumbnails: number; proxies: number; frames: number; totalSize: number }> {
  try {
    const res = await fetch('/api/cache/stats');
    if (res.ok) return res.json();
  } catch {
    // fallback
  }
  return { thumbnails: 0, proxies: 0, frames: 0, totalSize: 0 };
}

export async function pruneCache(maxAgeMs = 24 * 60 * 60 * 1000): Promise<{ pruned: number; freed: number }> {
  try {
    const res = await fetch('/api/cache/prune', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ max_age_ms: maxAgeMs }),
    });
    if (res.ok) return res.json();
  } catch {
    // fallback
  }
  return { pruned: 0, freed: 0 };
}
