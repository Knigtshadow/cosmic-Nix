// Panel Resize Manager — drag-to-resize for collapsible panels
// Phase: UI customization — responsive, space-saving panels

export interface ResizablePanel {
  element: HTMLElement;
  direction: 'left' | 'right' | 'top' | 'bottom';
  minSize: number;
  maxSize: number;
  axis: 'width' | 'height';
}

export function createResizeHandle(
  panel: HTMLElement,
  direction: 'left' | 'right' | 'top' | 'bottom',
  minSize = 120,
  maxSize = 600,
): HTMLElement {
  const handle = document.createElement('div');
  handle.className =
    'resize-handle absolute z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30 transition-colors';

  if (direction === 'right') {
    handle.className += ' right-0 top-0 bottom-0 w-1.5';
  } else if (direction === 'left') {
    handle.className += ' left-0 top-0 bottom-0 w-1.5';
  } else if (direction === 'bottom') {
    handle.className += ' bottom-0 left-0 right-0 h-1.5';
  } else {
    handle.className += ' top-0 left-0 right-0 h-1.5';
  }

  let startPos = 0;
  let startSize = 0;

  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = panel.getBoundingClientRect();
    startPos = direction === 'right' ? rect.right : direction === 'left' ? rect.left : direction === 'bottom' ? rect.bottom : rect.top;
    startSize = direction === 'right' || direction === 'left' ? rect.width : rect.height;

    const onMouseMove = (ev: MouseEvent) => {
      const delta = direction === 'right' || direction === 'bottom'
        ? ev.clientX - startPos
        : startPos - ev.clientX;
      let newSize = startSize + delta;
      newSize = Math.max(minSize, Math.min(maxSize, newSize));

      if (direction === 'right' || direction === 'left') {
        panel.style.width = `${newSize}px`;
        panel.style.flexShrink = '0';
      } else {
        panel.style.height = `${newSize}px`;
        panel.style.flexShrink = '0';
      }
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  });

  panel.appendChild(handle);
  return handle;
}

export function initPanelResizing(): void {
  // Left media panel — resizable from right edge
  const leftPanel = document.querySelector('aside.w-\\[280px\\].glass-panel.border-r');
  if (leftPanel) {
    createResizeHandle(leftPanel as HTMLElement, 'right', 120, 500);
  }

  // Right effect controls panel — resizable from left edge
  const rightPanel = document.querySelector('aside.w-\\[280px\\].glass-panel.border-l');
  if (rightPanel) {
    createResizeHandle(rightPanel as HTMLElement, 'left', 180, 500);
  }

  // Preview monitor — resizable from bottom
  const previewMonitor = document.getElementById('preview-monitor');
  if (previewMonitor) {
    createResizeHandle(previewMonitor as HTMLElement, 'bottom', 200, 600);
  }

  // Effects panel — resizable from bottom
  const effectsPanel = document.querySelector('.w-\\[550px\\].glass-panel.rounded-xl.border');
  if (effectsPanel) {
    const handle = createResizeHandle(effectsPanel as HTMLElement, 'bottom', 200, 500);
    // Effects panel can also be collapsed via existing collapsible logic
  }

  // Timeline dock — resizable from top
  const timelineDock = document.querySelector('.h-\\[260px\\].glass-panel.border-t');
  if (timelineDock) {
    createResizeHandle(timelineDock as HTMLElement, 'top', 100, 400);
  }
}
