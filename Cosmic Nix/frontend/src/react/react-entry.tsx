// React entry point — initializes global system metadata.
// Mounting is handled by main.tsx → App → CosmicApp.
// Do NOT double-mount here.

import { COSMIC_NIX_SYSTEMS } from '../arch/cosmicSystems';
import { preferencesStore } from '../stores/preferencesStore';
import { getProjectData, validateProjectData } from '../engines/projectEngine';
import { getFolderSnapshot } from '../engines/folderEngine';

// Phase 1 — capability/subsystem registry (AI graph seed)
declare global {
  interface Window { __COSMIC_SYSTEMS__?: typeof COSMIC_NIX_SYSTEMS; }
}
window.__COSMIC_SYSTEMS__ = COSMIC_NIX_SYSTEMS;
document.documentElement.setAttribute('data-cosmic-systems', String(COSMIC_NIX_SYSTEMS.length));

// Phase 2 — preferences store
declare global {
  interface Window { __COSMIC_PREFS__?: ReturnType<typeof preferencesStore.all>; }
}
window.__COSMIC_PREFS__ = preferencesStore.all();
document.documentElement.setAttribute('data-cosmic-prefs', 'loaded');

// Phase 3 — project snapshot
const _projectSnapshot = getProjectData();
const _projectValidity = validateProjectData(_projectSnapshot) ? 'valid' : 'invalid';
declare global {
  interface Window { __COSMIC_PROJECT__?: typeof _projectSnapshot; }
}
window.__COSMIC_PROJECT__ = _projectSnapshot;
document.documentElement.setAttribute('data-cosmic-project', `${_projectSnapshot.version}|${_projectSnapshot.tracks.length}|${_projectValidity}`);

// Phase 4 — folder snapshot
declare global { interface Window { __COSMIC_FOLDERS__?: ReturnType<typeof getFolderSnapshot>; } }
window.__COSMIC_FOLDERS__ = getFolderSnapshot();
document.documentElement.setAttribute('data-cosmic-folders', `loaded|${getFolderSnapshot().folderCount}|${getFolderSnapshot().assetCount}`);
