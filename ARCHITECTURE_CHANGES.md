# ARCHITECTURE_CHANGES.md

**Project:** Cosmic Nix — AI Video Editor
**Last Updated:** 2026-10-02

---

## Current Architecture

### Frontend
- **Framework:** React 19 + TypeScript + Vite 6
- **Styling:** Tailwind CSS 4 + custom CSS (styles.css)
- **State:** Zustand stores (appStore, workspaceStore, editorStore, undoStore, preferencesStore)
- **Rendering:** WebGL compositor, shader pipeline, Three.js 3D viewport
- **AI:** ai-client.ts (backend API client), ai-panel.ts (UI)
- **Build:** Vite → backend/static/vite/

### Backend
- **Framework:** Flask 3 + Python 3.12
- **Database:** SQLite (projects.db)
- **Modules:** 25 system modules
- **Engines:** EffectsEngine, RenderEngine (AE + FFmpeg), MLEngine (ONNX)
- **API:** 30+ REST endpoints

### Data Flow
```
Frontend (React) → Zustand Stores → ai-client.ts → Flask API → SQLite
                                  ↓
                            WebGL Compositor → Canvas
                                  ↓
                            Three.js → WebGL
```

---

## Problems Identified

1. **No real backend integration** — Frontend uses localStorage only, no API calls to Flask backend
2. **No code-splitting** — Single 769KB bundle
3. **No automated tests** — Zero test coverage
4. **No CI/CD** — No pipeline
5. **Duplicate code** — CosmicApp.tsx had duplicate definition (fixed)
6. **Import resolution** — 62 imports needed explicit extensions (fixed)

---

## Planned Changes

### 1. Backend API Integration (Priority: HIGH)
- Wire frontend stores to Flask REST API
- Replace localStorage with API calls for project save/load
- Connect asset upload to /api/video/upload
- Connect render to /api/render

### 2. Code Splitting (Priority: MEDIUM)
- Lazy load workspace components
- Split vendor chunks (Three.js, GSAP)
- Target: < 200KB per chunk

### 3. Testing (Priority: HIGH)
- Unit tests for stores and utilities
- Integration tests for API endpoints
- E2E tests for critical workflows

### 4. Performance (Priority: MEDIUM)
- Virtualize timeline clips
- Optimize WebGL render loop
- Add service worker for offline

---

## Migration Plan

### Phase 1: API Integration (Current)
1. Create API client module
2. Wire projectEngine.ts to backend
3. Wire asset upload to backend
4. Wire render to backend
5. Test all endpoints

### Phase 2: Code Splitting
1. Lazy load CosmicWorkspace
2. Lazy load CrimsonWorkspace
3. Split vendor chunks
4. Verify build

### Phase 3: Testing
1. Set up Vitest for frontend
2. Set up pytest for backend
3. Write unit tests
4. Write integration tests

---

## Rollback Plan

All changes are additive — no destructive modifications to existing code. Git branches can be used to isolate changes. The original V1 design is preserved in `Cosmic Nix.html` and can be restored by hiding the React mount point.

---

## Risks

| Risk | Mitigation |
|------|-----------|
| API integration breaks existing functionality | Test thoroughly, keep localStorage fallback |
| Code splitting breaks imports | Verify build after each change |
| Performance regression | Benchmark before/after |
| Data loss | Backup database before schema changes |
