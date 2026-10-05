// AI Panel controller — wires AI panel UI to AIEngineClient
// Phase 11: AI Layer

import { aiClient } from './ai-client.ts';

export function initAiPanel(): void {
  const panel = document.getElementById('ai-panel');
  const toggleBtn = document.getElementById('toggle-ai');
  if (!panel || !toggleBtn) return;

  // Toggle panel visibility
  toggleBtn.addEventListener('click', () => {
    panel.classList.toggle('hidden');
    toggleBtn.classList.toggle('active');
  });

  // Close on backdrop click
  panel.addEventListener('click', (e) => {
    if (e.target === panel) {
      panel.classList.add('hidden');
      toggleBtn.classList.remove('active');
    }
  });

  // ── AI Action buttons ──────────────────────────────────────────

  const actionButtons = panel.querySelectorAll('.ai-action');
  actionButtons.forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const action = (e.currentTarget as HTMLButtonElement).dataset.aiAction;
      if (!action) return;
      await handleAiAction(action, btn as HTMLElement);
    });
  });

  // ── AI Action handler ──────────────────────────────────────────

  async function handleAiAction(action: string, buttonEl: HTMLElement): Promise<void> {
    buttonEl.classList.add('running');
    buttonEl.textContent = 'Running...';

    try {
      switch (action) {
        case 'transcribe': {
          const result = await aiClient.transcribe('/uploads/test.mp4');
          if (result.success) {
            buttonEl.classList.remove('running');
            buttonEl.classList.add('done');
            buttonEl.textContent = 'Transcribed';
            showAiToast(`Transcription: ${result.transcript || 'done'}`);
          } else {
            throw new Error(result.error || 'Transcription failed');
          }
          break;
        }

        case 'captions': {
          const result = await aiClient.generateCaptions('/uploads/test.mp4', 120);
          if (result.success) {
            buttonEl.classList.remove('running');
            buttonEl.classList.add('done');
            buttonEl.textContent = 'Captions Ready';
            showAiToast(`Generated ${result.captions?.length || 0} caption segments`);
          } else {
            throw new Error(result.error || 'Caption generation failed');
          }
          break;
        }

        case 'faces': {
          const result = await aiClient.detectFaces('/uploads/test.mp4');
          if (result.success) {
            buttonEl.classList.remove('running');
            buttonEl.classList.add('done');
            buttonEl.textContent = `Found ${result.count || 0} faces`;
            showAiToast(`Face detection: ${result.count || 0} faces found`);
          } else {
            throw new Error(result.error || 'Face detection failed');
          }
          break;
        }

        case 'scene': {
          const result = await aiClient.analyzeScene('/uploads/test.mp4');
          if (result.success) {
            buttonEl.classList.remove('running');
            buttonEl.classList.add('done');
            buttonEl.textContent = result.scene || 'Analyzed';
            showAiToast(`Scene: ${result.scene || 'unknown'} (${Math.round(result.confidence || 0 * 100)}%)`);
          } else {
            throw new Error(result.error || 'Scene analysis failed');
          }
          break;
        }

        case 'keyframes': {
          const result = await aiClient.extractKeyframes('/uploads/test.mp4', 8);
          if (result.success) {
            buttonEl.classList.remove('running');
            buttonEl.classList.add('done');
            buttonEl.textContent = `Extracted ${result.keyframes?.length || 0}`;
            showAiToast(`Extracted ${result.keyframes?.length || 0} keyframes`);
          } else {
            throw new Error(result.error || 'Keyframe extraction failed');
          }
          break;
        }

        case 'enhance': {
          const result = await aiClient.enhanceAudio('/uploads/test.mp4', '/uploads/enhanced.wav');
          if (result.success) {
            buttonEl.classList.remove('running');
            buttonEl.classList.add('done');
            buttonEl.textContent = 'Enhanced';
            showAiToast(result.message || 'Audio enhanced');
          } else {
            throw new Error(result.error || 'Audio enhancement failed');
          }
          break;
        }

        default:
          throw new Error(`Unknown AI action: ${action}`);
      }
    } catch (err) {
      buttonEl.classList.remove('running');
      buttonEl.textContent = 'Error';
      showAiToast(`AI Error: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Reset after 3 seconds
    setTimeout(() => {
      buttonEl.classList.remove('done', 'running');
      buttonEl.textContent = 'Run';
    }, 3000);
  }
}

function showAiToast(msg: string): void {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast-notification text-white px-4 py-2.5 rounded-xl shadow-2xl text-xs font-medium';
  toast.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4 text-brand-blue mr-2"></i> <span class="truncate">${msg}</span>`;
  container.appendChild(toast);
  // @ts-ignore
  window.lucide?.createIcons();

  gsap.from(toast, {
    opacity: 0,
    y: 20,
    scale: 0.92,
    duration: 0.3,
    ease: 'power2.out',
  });

  gsap.to(toast, {
    opacity: 0,
    y: -10,
    scale: 0.95,
    duration: 0.5,
    delay: 2,
    ease: 'power2.inOut',
    onComplete: () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    },
  });
}
