import gsap from 'gsap';

// ====================================================================
// Utility: format a time in seconds to SMPTE timecode (HH:MM:SS:FF)
// ====================================================================
function formatTimecode(seconds: number, fps: number = 24): string {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const totalFrames = Math.round(seconds * fps);
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${ String(hours).padStart(2, '0') }:${ String(mins).padStart(2, '0') }:${ String(secs).padStart(2, '0') }:${ String(frames).padStart(2, '0') }`;
}

// ====================================================================
// Utility: snap a pixel coordinate to the grid
// ====================================================================
function snapToGrid(value: number, gridSize: number): number {
  if (gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}

// ====================================================================
// Utility: snap a node position to the nearest grid point
// ====================================================================
function snapNode(node: HTMLElement, gridSize: number): { x: number; y: number } {
  const rect = node.getBoundingClientRect();
  const x = snapToGrid(rect.left, gridSize);
  const y = snapToGrid(rect.top, gridSize);
  return { x, y };
}

// ====================================================================
// Toast notification
// ====================================================================
const toastTimeout: { current: NodeJS.Timeout | null } = { current: null };

function showToast(msg: string): void {
  const toastEl = document.getElementById('toast');
  const toastMsg = document.getElementById('toast-msg');
  if (toastMsg) toastMsg.textContent = msg;
  if (!toastEl) {
    console.warn('Toast container not found — message:', msg);
    return;
  }
  toastEl.classList.remove('opacity-0', 'pointer-events-none');
  toastEl.classList.add('opacity-100');
  clearTimeout(toastTimeout.current);
  toastTimeout.current = setTimeout(() => {
    toastEl.classList.remove('opacity-100');
    toastEl.classList.add('opacity-0', 'pointer-events-none');
  }, 2500);
}

// ====================================================================
// Panel animation helpers
// ====================================================================
export function gsapPanelOpen(panelId: string): void {
  const panel = document.getElementById(panelId);
  if (!panel) return;
  panel.style.display = '';
  panel.classList.remove('hidden');
  gsap.from(panel, {
    opacity: 0,
    y: -10,
    duration: 0.2,
    ease: 'power2.out',
  });
}

export function gsapPanelClose(panelId: string): void {
  const panel = document.getElementById(panelId);
  if (!panel) return;
  gsap.to(panel, {
    opacity: 0,
    y: -10,
    duration: 0.15,
    ease: 'power2.in',
    onComplete: () => {
      panel.classList.add('hidden');
    },
  });
}

export function gsapToast(message: string): void {
  const container = document.getElementById('toast-container');
  if (!container) {
    showToast(message);
    return;
  }
  const toast = document.createElement('div');
  toast.className = 'bg-brand-blue text-white px-4 py-2 rounded-lg shadow-xl text-xs font-medium border border-blue-400/30 anim-fade-in';
  toast.textContent = message;
  container.appendChild(toast);
  // @ts-ignore - lucide is global
  window.lucide?.createIcons();

  gsap.from(toast, {
    opacity: 0,
    y: 20,
    duration: 0.25,
    ease: 'power2.out',
  });

  gsap.to(toast, {
    opacity: 0,
    y: -10,
    duration: 0.3,
    delay: 2.5,
    ease: 'power2.in',
    onComplete: () => {
      toast.remove();
    },
  });
}

// ====================================================================
// Node selection animation
// ====================================================================
export function gsapNodeSelect(nodeId: string, selected: boolean): void {
  const node = document.getElementById(nodeId);
  if (!node) return;
  gsap.to(node, {
    borderColor: selected ? '#0A84FF' : '',
    boxShadow: selected ? '0 0 0 2px rgba(10,132,255,0.4)' : 'none',
    duration: 0.15,
    ease: 'power2.out',
  });
}

export function gsapNodeDrag(node: HTMLElement, x: number, y: number): gsap.core.Tween {
  return gsap.to(node, {
    x,
    y,
    duration: 0,
    ease: 'none',
  });
}

// ====================================================================
// Zoom transition
// ====================================================================
export function gsapZoomTransition(fromZoom: number, toZoom: number, centerX: number, centerY: number): gsap.core.Tween {
  return gsap.to({ val: fromZoom }, {
    val: toZoom,
    duration: 0.25,
    ease: 'power2.out',
    onUpdate: function () {
      // @ts-ignore - accessing tween target value
      const z = (this.targets()[0] as { val: number }).val;
      const viewport = document.getElementById('canvas-viewport');
      if (viewport) {
        viewport.style.transform = `scale(${z}) translate(${-centerX * (z - 1)}px, ${-centerY * (z - 1)}px)`;
      }
    },
  });
}

// ====================================================================
// Stagger effects
// ====================================================================
export function gsapStaggerIn(selector: string, delay: number = 0.02): void {
  const elements = document.querySelectorAll(selector);
  if (elements.length === 0) return;
  gsap.from(elements, {
    opacity: 0,
    y: 12,
    duration: 0.3,
    stagger: delay,
    ease: 'power2.out',
    delay: 0.1,
  });
}

export function gsapFadeOut(element: HTMLElement, duration: number = 0.2): gsap.core.Tween {
  return gsap.to(element, {
    opacity: 0,
    duration,
    ease: 'power2.in',
    onComplete: () => {
      element.style.display = 'none';
    },
  });
}

export function gsapBadgePulse(badge: HTMLElement, times: number = 2): void {
  gsap.to(badge, {
    scale: 1.3,
    duration: 0.15,
    repeat: times,
    yoyo: true,
    ease: 'power2.inOut',
  });
}

// ====================================================================
// Window resize handler (used with gsap)
// ====================================================================
export function debounce(fn: (...args: any[]) => void, ms: number): (...args: any[]) => void {
  let timer: ReturnType<typeof setTimeout>;
  return (...args: any[]) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}