import { useStudioStore } from './store/useStudioStore';

/* Apply the saved After Effects-style Preferences to the live app at boot.
   Without this the modal only wrote to localStorage and did nothing. */
const KEY = 'cosmicnex.preferences.v1';

type Prefs = Record<string, string | boolean | number>;

export function applyStoredPreferences(): void {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { return; }
  if (!raw) return;
  let p: Prefs;
  try { p = JSON.parse(raw) as Prefs; } catch { return; }

  const root = document.documentElement;
  const store = useStudioStore.getState();

  /* Appearance — real, immediately visible effects. */
  if (typeof p.uiScale === 'string') {
    const scale = parseInt(p.uiScale, 10) / 100;
    if (scale >= 0.5 && scale <= 2) root.style.zoom = String(scale);
  }
  if (typeof p.brightness === 'string') {
    const b = parseInt(p.brightness, 10) / 100;
    if (!Number.isNaN(b)) root.style.filter = `brightness(${1 + b})`;
  }
  if (typeof p.theme === 'string') root.dataset.theme = p.theme;
  if (typeof p.accent === 'string') {
    root.dataset.accent = p.accent;
    const accents: Record<string, string> = { Violet: '#a855f7', Cyan: '#22d3ee', Orange: '#f97316' };
    root.style.setProperty('--cx-accent', accents[p.accent] || '#a855f7');
  }

  /* Preview / performance — wired to real store actions. */
  if (p.previewScale === '100%') store.setPreviewScale(1);
  else if (p.previewScale === '50%') store.setPreviewScale(0.5);
  else if (p.previewScale === '25%') store.setPreviewScale(0.25);

  if (p.gpuEffects === false || p.multiFrame === false || p.mercury === false) {
    store.setRenderBackend('cpu');
  } else if (p.gpuCompositing === false) {
    store.setRenderBackend('cpu');
  }

  if (p.motionBlurPreview === true && !useStudioStore.getState().compMotionBlur) store.toggleCompMotionBlur();
  if (p.snapToGrid === true) root.dataset.snap = 'grid';
  if (p.guides === true) root.dataset.guides = 'on';
  if (p.rulers === true) root.dataset.rulers = 'on';
  if (p.toolTips === false) root.dataset.tooltips = 'off';

  if (typeof p.bitDepth === 'string') {
    const depth = parseInt(p.bitDepth, 10) as 8 | 16 | 32;
    if (depth === 8 || depth === 16 || depth === 32) useStudioStore.getState().setNodeParams({ bitDepth: depth } as any);
  }
}
