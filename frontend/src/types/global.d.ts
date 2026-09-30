// Global type declarations for the Cosmic Nix frontend
declare const lucide: {
  createIcons: () => void;
  icons: Record<string, unknown>;
};

// Extend EventTarget to include common DOM properties
interface EventTarget {
  closest(selector: string): HTMLElement | null;
  tagName?: string;
  isContentEditable?: boolean;
}

// Extend Element to include dataset
interface Element {
  dataset: DOMStringMap;
  click(): void;
  style: CSSStyleDeclaration;
  pointerId?: number;
  pointerType?: string;
  clientX?: number;
  clientY?: number;
}

interface HTMLElementEventMap {
  pointerdown: PointerEvent;
  pointermove: PointerEvent;
  pointerup: PointerEvent;
  pointercancel: PointerEvent;
  wheel: WheelEvent;
  click: MouseEvent;
  keydown: KeyboardEvent;
  contextmenu: MouseEvent;
}

interface Window {
  stepForward: () => void;
  stepBackward: () => void;
  loopPlayback: () => void;
}

interface ImportMeta {
  url: string;
}
