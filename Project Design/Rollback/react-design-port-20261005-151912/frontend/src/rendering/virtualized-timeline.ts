// Phase 12: Performance — virtualized timeline rendering + proxy cache management
// Virtualizes clip rendering to only show clips in the visible viewport window

export interface VirtualizedClip {
  id: string;
  type: string;
  label: string;
  startTc: number;
  duration: number;
  track: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

const ROW_HEIGHT = 32;
const CLIP_HEIGHT = 26;
const SCROLL_BUFFER = 200; // extra pixels to render outside viewport

export function virtualizeClips(
  clips: Array<{ id: string; type: string; label: string; startTc: number; duration: number; track: number }>,
  viewportLeft: number,
  viewportWidth: number,
  totalDuration: number,
  totalTracks: number,
): VirtualizedClip[] {
  const result: VirtualizedClip[] = [];
  const leftBound = Math.max(0, viewportLeft - SCROLL_BUFFER);
  const rightBound = viewportLeft + viewportWidth + SCROLL_BUFFER;

  for (const clip of clips) {
    const clipLeft = clip.startTc * 10;
    const clipRight = clipLeft + clip.duration * 10;
    if (clipRight < leftBound || clipLeft > rightBound) continue;
    result.push({
      id: clip.id,
      type: clip.type,
      label: clip.label,
      startTc: clip.startTc,
      duration: clip.duration,
      track: clip.track,
      x: clipLeft,
      y: clip.track * ROW_HEIGHT,
      width: clip.duration * 10,
      height: CLIP_HEIGHT,
    });
  }
  return result;
}

export function getVisibleRange(
  viewportLeft: number,
  viewportWidth: number,
  totalDuration: number,
): { start: number; end: number } {
  const start = Math.max(0, viewportLeft / 10);
  const end = Math.min(totalDuration, (viewportLeft + viewportWidth) / 10 + 1);
  return { start, end };
}

export function renderVirtualizedClips(
  container: HTMLElement,
  clips: VirtualizedClip[],
  existingIds: Set<string> = new Set(),
): void {
  const existing = new Map<string, HTMLElement>();
  container.querySelectorAll('.tl-clip').forEach((el) => {
    existing.set((el as HTMLElement).dataset.id!, el as HTMLElement);
  });

  for (const clip of clips) {
    let el = existing.get(clip.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'tl-clip';
      el.dataset.id = clip.id;
      el.innerHTML = `<i data-lucide="film" class="w-3 h-3 mr-1"></i>${clip.label}`;
      container.appendChild(el);
    }
    el.style.left = `${clip.x}px`;
    el.style.width = `${clip.width}px`;
    el.style.top = `${clip.y + 3}px`;
    el.style.height = `${clip.height}px`;
    el.style.display = '';
  }

  for (const [id, el] of existing) {
    if (!clips.find(c => c.id === id)) {
      (el as HTMLElement).style.display = 'none';
    }
  }
}
