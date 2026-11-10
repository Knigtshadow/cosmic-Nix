// ============================================================
// interact.js Manager — wraps interact.js for resize/drag/transform
// Synchronous wrapper around interactjs ESM module
// ============================================================

export interface InteractionRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ResizeOptions {
  edges?: { left?: boolean; right?: boolean; top?: boolean; bottom?: boolean };
  square?: boolean;
  preserveAspect?: boolean;
  inertia?: boolean;
}

export interface DragOptions {
  inertia?: boolean;
  modifiers?: Array<(i: any) => void>;
}

export interface TransformOptions {
  invert?: 'none' | 'rotatable' | 'scale';
  rotate?: boolean;
  scale?: boolean;
}

function showToast(msg: string): void {
  const toastEl = document.getElementById('toast');
  const toastMsg = document.getElementById('toast-msg');
  if (toastMsg) toastMsg.textContent = msg;
  if (toastEl) {
    toastEl.classList.add('visible');
    setTimeout(() => toastEl.classList.remove('visible'), 2000);
  }
}

// Lazy-loaded interact namespace (synchronous after first load)
let _interact: any = null;

function getInteract(): any {
  if (_interact) return _interact;
  // interact.js default export is the interact function
  const mod = import('interactjs');
  // This is async but we store the promise; calls after init will wait
  // For sync usage, we use a placeholder that gets replaced
  return null;
}

// We initialize interact at module load time via a side-effect import
// This works because interactjs uses a default export
import('interactjs').then(mod => {
  _interact = (mod as any).default || mod;
}).catch(() => {
  showToast('interact.js failed to load');
});

interface ListenerEntry {
  onResize?: (event: any) => void;
  onDrag?: (event: any) => void;
  onTransform?: (event: any) => void;
}

const interactionManager = {
  _interactions: new Map<string, any>(),
  _listeners: new Map<string, ListenerEntry>(),

  registerResize(
    target: HTMLElement | string,
    options?: ResizeOptions,
    callback?: (event: any) => void,
  ): string {
    if (!_interact) { showToast('interact.js not ready'); return ''; }
    const id = typeof target === 'string' ? target : target.dataset.interactId || `interact_resize_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
    if (typeof target === 'string') target = document.querySelector(target) as HTMLElement;
    if (!target) { showToast('interact: element not found'); return id; }

    target.dataset.interactId = id;
    const rectOptions = Object.assign({}, {
      edges: options?.edges ?? { left: true, right: true, top: true, bottom: true },
      square: options?.square ?? false,
      preserveAspect: options?.preserveAspect ?? false,
      inertia: options?.inertia ?? true,
    });

    _interact(target).resizable(rectOptions)
      .on('resize', (event: any) => {
        if (callback) callback(event);
        const rect = event.target.getBoundingClientRect();
        target.dataset.resizeLeft = String(event.rect.left);
        target.dataset.resizeTop = String(event.rect.top);
        target.style.width = `${event.rect.width}px`;
        target.style.height = `${event.rect.height}px`;
        target.style.left = `${event.rect.left}px`;
        target.style.top = `${event.rect.top}px`;
        const listener = this._listeners.get(id);
        if (listener?.onResize) listener.onResize(event);
      });

    _interact(target).draggable({ inertia: true });
    _interact(target).on('dragmove', (event: any) => {
      event.target.style.transform = `translate(${event.dx}px, ${event.dy}px)`;
      const listener = this._listeners.get(id);
      if (listener?.onDrag) listener.onDrag(event);
    });

    this._interactions.set(id, _interact(target));
    return id;
  },

  registerDrag(
    target: HTMLElement | string,
    options?: DragOptions,
    callback?: (event: any) => void,
  ): string {
    if (!_interact) { showToast('interact.js not ready'); return ''; }
    const id = typeof target === 'string' ? target : target.dataset.interactId || `interact_drag_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
    if (typeof target === 'string') target = document.querySelector(target) as HTMLElement;
    if (!target) { showToast('interact: element not found'); return id; }

    target.dataset.interactId = id;
    _interact(target).draggable(Object.assign({}, options, { inertia: options?.inertia ?? true }))
      .on('dragmove', (event: any) => {
        event.target.style.transform = `translate(${event.dx}px, ${event.dy}px)`;
        if (callback) callback(event);
        const listener = this._listeners.get(id);
        if (listener?.onDrag) listener.onDrag(event);
      })
      .on('dragend', (event: any) => {
        if (callback) callback(event);
        const listener = this._listeners.get(id);
        if (listener?.onDrag) listener.onDrag(event);
        event.target.style.transform = '';
      });

    this._interactions.set(id, _interact(target));
    return id;
  },

  registerTransform(
    target: HTMLElement | string,
    options?: TransformOptions,
    callback?: (event: any) => void,
  ): string {
    if (!_interact) { showToast('interact.js not ready'); return ''; }
    const id = typeof target === 'string' ? target : target.dataset.interactId || `interact_xform_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
    if (typeof target === 'string') target = document.querySelector(target) as HTMLElement;
    if (!target) { showToast('interact: element not found'); return id; }

    target.dataset.interactId = id;
    const xformOpts = Object.assign({}, {
      invert: options?.invert ?? 'rotatable',
      rotate: options?.rotate ?? true,
      scale: options?.scale ?? true,
    });

    _interact(target).resizable(xformOpts).draggable(xformOpts).transform(xformOpts)
      .on('transform', (event: any) => {
        const t = event.target.style.transform || '';
        const translateMatch = t.match(/translate\(([^)]+)\)/);
        const currentTx = translateMatch ? translateMatch[1] : '0, 0';
        event.target.style.transform = `translate(${currentTx}) rotate(${event.totalRotation}deg) scale(${event.scale.x}, ${event.scale.y})`;
        if (callback) callback(event);
        const listener = this._listeners.get(id);
        if (listener?.onTransform) listener.onTransform(event);
      });

    const dropZone = _interact.createSnapGrid({ width: 10, height: 10 });
    _interact(target).draggable({ modifiers: [dropZone] });

    this._interactions.set(id, _interact(target));
    return id;
  },

  unregister(id: string): void {
    const el = document.querySelector(`[data-interact-id="${id}"]`);
    if (el) {
      const i = this._interactions.get(id);
      if (i) i.unset();
      el.removeAttribute('data-interact-id');
    }
    this._interactions.delete(id);
    this._listeners.delete(id);
  },

  clear(): void {
    for (const [id, target] of this._interactions.entries()) {
      target.unset();
      const el = document.querySelector(`[data-interact-id="${id}"]`);
      if (el) el.removeAttribute('data-interact-id');
    }
    this._interactions.clear();
    this._listeners.clear();
  },
};

export default interactionManager;
