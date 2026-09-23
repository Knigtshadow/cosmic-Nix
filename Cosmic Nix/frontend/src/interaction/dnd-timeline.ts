// ============================================================
// dnd-kit Timeline — vanilla JS drag-and-drop for timeline clips
// Uses @dnd-kit/core programmatically (no React required)
// ============================================================

export interface TimelineClip {
  id: string;
  type: 'media' | 'audio' | 'text' | 'caption' | 'effect' | 'transition';
  label: string;
  startTc: number;
  duration: number;
  track: number;
  color?: string;
  thumbnail?: string;
}

export interface SortableClip extends TimelineClip {
  isDragging?: boolean;
}

function getClipColor(type: string): string {
  const colors: Record<string, string> = {
    media: 'rgba(10,132,255,0.15)',
    audio: 'rgba(10,132,255,0.12)',
    text: 'rgba(191,90,242,0.18)',
    caption: 'rgba(191,90,242,0.18)',
    effect: 'rgba(255,69,58,0.12)',
    transition: 'rgba(40,188,78,0.15)',
  };
  return colors[type] || 'rgba(255,255,255,0.1)';
}

export function createSortableClipElement(clip: SortableClip): HTMLElement {
  const el = document.createElement('div');
  el.className = 'tl-clip';
  el.dataset.id = clip.id;
  el.dataset.type = clip.type;
  el.style.left = `${clip.startTc}px`;
  el.style.width = `${clip.duration}px`;
  el.style.top = `${clip.track * 32}px`;
  el.style.background = clip.color || getClipColor(clip.type);
  el.style.borderColor = clip.color || getClipColor(clip.type);
  el.innerHTML = `<i data-lucide="film" class="w-3 h-3 mr-1"></i>${clip.label}`;
  return el;
}

export interface DndKitAPI {
  isActive: () => boolean;
  startDrag: (id: string) => void;
  endDrag: () => void;
}

export function createDndKitAPI(container: HTMLElement): DndKitAPI {
  let currentEvent: any = null;
  let isActiveState = false;

  // Use dnd-kit's DndContext programmatically
  const DndContext = (window as any).DndContext;
  const PointerSensor = (window as any).PointerSensor;
  const closestCenter = (window as any).closestCenter;

  if (!DndContext) {
    // dnd-kit not available on window — provide no-op API
    return {
      isActive: () => false,
      startDrag: () => {},
      endDrag: () => {},
    };
  }

  const dndContext = new DndContext({
    sensors: [
      new PointerSensor({
        activationConstraint: { distance: 5 },
      }),
    ],
    collisionDetection: closestCenter,
    onDragStart: (event: any) => {
      currentEvent = event.active;
      isActiveState = true;
      const el = document.querySelector(`[data-id="${event.active.id}"]`);
      if (el) el.classList.add('dragging');
    },
    onDragOver: (event: any) => {
      const { active, over } = event;
      if (over && over.id !== active.id) {
        const overEl = document.querySelector(`[data-id="${over.id}"]`);
        const activeEl = document.querySelector(`[data-id="${active.id}"]`);
        if (overEl && activeEl) {
          overEl.style.opacity = '0.5';
        }
      }
    },
    onDragEnd: (event: any) => {
      const { active, over } = event;
      isActiveState = false;
      currentEvent = null;
      document.querySelectorAll('.tl-clip.dragging').forEach((el: Element) => el.classList.remove('dragging'));
      document.querySelectorAll('.tl-clip').forEach((el: Element) => el.style.opacity = '');

      if (over && over.id !== active.id) {
        const overEl = document.querySelector(`[data-id="${over.id}"]`);
        if (overEl) {
          const rect = overEl.getBoundingClientRect();
          const activeEl = document.querySelector(`[data-id="${active.id}"]`);
          if (activeEl) {
            activeEl.style.left = `${rect.left - container.getBoundingClientRect().left}px`;
            activeEl.style.top = `${rect.top - container.getBoundingClientRect().top}px`;
          }
        }
      }
    },
  });

  return {
    isActive: () => isActiveState,
    startDrag: (id: string) => {
      const el = document.querySelector(`[data-id="${id}"]`);
      if (el) {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      }
    },
    endDrag: () => {},
  };
}

export function sortClipsByTrackAndTime(clips: TimelineClip[]): TimelineClip[] {
  return [...clips].sort((a, b) => {
    if (a.track !== b.track) return a.track - b.track;
    return a.startTc - b.startTc;
  });
}

export function getClipOverlap(clips: TimelineClip[]): Array<{ clipA: string; clipB: string; overlap: number }> {
  const sorted = sortClipsByTrackAndTime(clips);
  const overlaps: Array<{ clipA: string; clipB: string; overlap: number }> = [];

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      if (sorted[i].track === sorted[j].track) {
        const start = Math.max(sorted[i].startTc, sorted[j].startTc);
        const end = Math.min(
          sorted[i].startTc + sorted[i].duration,
          sorted[j].startTc + sorted[j].duration,
        );
        if (end > start) {
          overlaps.push({
            clipA: sorted[i].id,
            clipB: sorted[j].id,
            overlap: end - start,
          });
        }
      }
    }
  }

  return overlaps;
}

export function setupTimelineDropZone(container: HTMLElement, onDrop: (clip: TimelineClip, track: number) => void): void {
  container.addEventListener('dragover', (e) => {
    e.preventDefault();
    container.style.outline = '2px dashed rgba(10,132,255,0.5)';
  });

  container.addEventListener('dragleave', () => {
    container.style.outline = '';
  });

  container.addEventListener('drop', (e) => {
    e.preventDefault();
    container.style.outline = '';
    const data = e.dataTransfer?.getData('text/plain');
    if (data) {
      try {
        const clip = JSON.parse(data) as TimelineClip;
        const rect = container.getBoundingClientRect();
        const y = e.clientY - rect.top;
        const track = Math.floor(y / 32);
        onDrop(clip, track);
      } catch {
        // Not valid JSON
      }
    }
  });

  document.querySelectorAll('.asset-item').forEach((item: Element) => {
    item.addEventListener('dragstart', (e: DragEvent) => {
      const clipData = (item as HTMLElement).dataset.clip;
      if (clipData) {
        try {
          e.dataTransfer?.setData('text/plain', clipData);
          e.dataTransfer?.setData('application/x-clip', clipData);
        } catch {
          // ignore
        }
      }
    });
  });
}
