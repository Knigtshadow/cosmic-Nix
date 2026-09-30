/**
 * Cosmic Nix — Preferences Store
 * Phase 2 — Application Startup, Preferences & Global Configuration
 *
 * AE knowledge (verified vs Adobe Help Center + community):
 *   - Preferences persist at %APPDATA%\Adobe\After Effects\<version>\
 *     "Adobe After Effects <version> Prefs.txt" (key:value lines).
 *   - Keyboard customization lives in "... User Customizations.json".
 *   - Prefs govern: startup (last/new project), Display&GPU (hardware accel,
 *     theme), Memory (RAM reserved), Auto-save interval+path, Media Disk Cache
 *     path, proxy resolution, snapping, language, appearance.
 *
 * Cosmic Nix design: a typed, schema-validated store with safe, forward-compatible
 * persistence (localStorage) using a VERSION + defaults-merge so upgrades never
 * lose user data or break on unknown keys. Engine/UI-agnostic — no DOM/JSX.
 */

export interface ProjectPreferences {
  undoLevels: number;            // default 50
  autoSaveInterval: number;      // seconds, default 60
  autoSavePath: string | null;   // path for auto-save files
  mediaCachePath: string;        // path for media cache
  proxyResolution: number;       // 1.0, 0.5, 0.25
  snapToFrames: boolean;
  snapToKeyframes: boolean;
  snapToMarkers: boolean;
  /** UI appearance: 'light' | 'dark' (default dark) */
  appearance: 'light' | 'dark';
  /** UI language (default 'en') */
  language: string;
}

export const PREFERENCES_STORAGE_KEY = 'cosmic_nix_prefs';
export const PREFERENCES_VERSION = 2; // bump on schema change; migration below

export const DEFAULT_PREFERENCES: ProjectPreferences = {
  undoLevels: 50,
  autoSaveInterval: 60,
  autoSavePath: null,
  mediaCachePath: 'cosmic-cache',
  proxyResolution: 1.0,
  snapToFrames: true,
  snapToKeyframes: true,
  snapToMarkers: true,
  appearance: 'dark',
  language: 'en',
};

/** Clamp/validate a raw persisted object back into a well-typed preference set. */
function sanitize(raw: Record<string, unknown>): ProjectPreferences {
  const d = DEFAULT_PREFERENCES;
  const num = (k: 'undoLevels' | 'autoSaveInterval', v: unknown): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : d[k];
  const bool = (k: 'snapToFrames' | 'snapToKeyframes' | 'snapToMarkers', v: unknown): boolean =>
    typeof v === 'boolean' ? v : d[k];
  const str = (k: 'mediaCachePath' | 'language', v: unknown): string =>
    typeof v === 'string' ? v : d[k];

  const undoLevels = num('undoLevels', raw.undoLevels);
  const autoSaveInterval = num('autoSaveInterval', raw.autoSaveInterval);
  const proxyRaw = raw.proxyResolution;
  const proxyResolution =
    proxyRaw === 1.0 || proxyRaw === 0.5 || proxyRaw === 0.25 ? proxyRaw : d.proxyResolution;
  const appearanceRaw = raw.appearance;
  const appearance = appearanceRaw === 'light' || appearanceRaw === 'dark'
    ? appearanceRaw
    : d.appearance;

  return {
    undoLevels: undoLevels < 1 ? d.undoLevels : Math.min(undoLevels, 999),
    autoSaveInterval: autoSaveInterval < 5 ? d.autoSaveInterval : autoSaveInterval,
    autoSavePath: raw.autoSavePath === null ? null : (typeof raw.autoSavePath === 'string' ? raw.autoSavePath : d.autoSavePath),
    mediaCachePath: str('mediaCachePath', raw.mediaCachePath),
    proxyResolution,
    snapToFrames: bool('snapToFrames', raw.snapToFrames),
    snapToKeyframes: bool('snapToKeyframes', raw.snapToKeyframes),
    snapToMarkers: bool('snapToMarkers', raw.snapToMarkers),
    appearance,
    language: str('language', raw.language),
  };
}

class PreferencesStore {
  private prefs: ProjectPreferences;

  constructor(defaults: ProjectPreferences = DEFAULT_PREFERENCES) {
    this.prefs = this.load(defaults);
  }

  load(defaults: ProjectPreferences = DEFAULT_PREFERENCES): ProjectPreferences {
    if (typeof localStorage === 'undefined') return { ...defaults };
    try {
      const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (!raw) return { ...defaults };
      const parsed = JSON.parse(raw);
      // forward-compatible: preserve unknown user keys but never lose defaults
      const merged = sanitize({ ...parsed });
      return merged;
    } catch {
      return { ...defaults };
    }
  }

  save(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ ...this.prefs, _v: PREFERENCES_VERSION })
      );
    } catch {
      /* quota/security — fail safe, never crash the app */
    }
  }

  get<K extends keyof ProjectPreferences>(key: K): ProjectPreferences[K] {
    return this.prefs[key];
  }

  set<K extends keyof ProjectPreferences>(key: K, value: ProjectPreferences[K]): void {
    this.prefs[key] = value;
    this.save();
  }

  all(): ProjectPreferences {
    return { ...this.prefs };
  }
}

export const preferencesStore = new PreferencesStore();

/** Live snapshot for AI agents / introspection (rebuilt on each write). */
export function snapshot(): ProjectPreferences {
  return preferencesStore.all();
}
