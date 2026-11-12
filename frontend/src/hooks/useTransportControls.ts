import { useEffect } from 'react';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { ToolMode, useStudioStore } from '@/store/useStudioStore';

function isEditableElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return Boolean(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable);
}

const KEY_TO_TOOL: Record<string, ToolMode> = {
  v: 'select',
  h: 'hand',
  w: 'rotate',
  y: 'anchor',
  q: 'shape',
  g: 'pen',
  t: 'text',
  b: 'razor',
};

export function useTransportControls(): void {
  const togglePlay = usePlayheadStore((s) => s.togglePlay);
  const stepForward = usePlayheadStore((s) => s.stepForward);
  const stepBackward = usePlayheadStore((s) => s.stepBackward);
  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (isEditableElement(document.activeElement)) return;

      const mod = e.ctrlKey || e.metaKey;
      const studio = useStudioStore.getState();

      if (mod && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (studio.selectedClipId) {
          studio.splitClip(studio.selectedClipId, usePlayheadStore.getState().currentFrame);
        }
        return;
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (studio.selectedClipId) studio.duplicateClip(studio.selectedClipId);
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        studio.redo();
        return;
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        studio.undo();
        return;
      }

      if (e.key === 'F9') {
        e.preventDefault();
        if (studio.selectedClipId) {
          studio.applyKeyframeEasing(studio.selectedClipId, studio.selectedPropertyKey, null, 'bezier');
        }
        return;
      }

      if (!mod && !e.altKey) {
        const mappedTool = KEY_TO_TOOL[e.key.toLowerCase()];
        if (mappedTool) {
          studio.setActiveTool(mappedTool);
          return;
        }
      }

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepForward(e.shiftKey ? 5 : 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBackward(e.shiftKey ? 5 : 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setCurrentFrame(0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [togglePlay, stepForward, stepBackward, setCurrentFrame]);
}
