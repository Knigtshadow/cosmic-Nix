// React entry point — initializes global system metadata.
// Mounting is handled by main.tsx → App → CosmicApp.
// Do NOT double-mount here.

import { COSMIC_NIX_SYSTEMS } from '../arch/cosmicSystems.ts';
import { preferencesStore } from '../stores/preferencesStore.ts';
import { getProjectData, validateProjectData } from '../engines/projectEngine.ts';
import { getFolderSnapshot } from '../engines/folderEngine.ts';
import { getMediaSnapshot } from '../engines/mediaEngine.ts';
import { getCompSnapshot } from '../engines/compEngine.ts';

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

// Phase 5 — media asset engine (footage metadata, proxies, missing/relink)
const _mediaSnapshot = getMediaSnapshot();
declare global { interface Window { __COSMIC_MEDIA__?: typeof _mediaSnapshot; } }
window.__COSMIC_MEDIA__ = _mediaSnapshot;
document.documentElement.setAttribute('data-cosmic-media', `loaded|${_mediaSnapshot.total}|${_mediaSnapshot.missing}|${_mediaSnapshot.proxied}`);

// Phase 7 — composition engine (comp model + time math)
const _compSnapshot = getCompSnapshot();
declare global { interface Window { __COSMIC_COMPS__?: typeof _compSnapshot; } }
window.__COSMIC_COMPS__ = _compSnapshot;
document.documentElement.setAttribute('data-cosmic-comp', `loaded|${_compSnapshot.total}`);
