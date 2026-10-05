# BLOCKERS_AND_LIMITATIONS.md

**Project:** Cosmic Nix — AI Video Editor
**Last Updated:** 2026-10-03 (P00 complete)

---

## Blockers

| # | Blocker | Impact | Resolution |
|---|---------|--------|------------|
| 1 | GitHub remote unreachable | Cannot push to GitHub | Use local-remote.git bare repo |
| 2 | Playwright E2E config issue | E2E tests don't run | Pre-existing; excluded from vitest; non-blocking |

---

## Limitations

### Frontend

| Limitation | Impact | Mitigation |
|------------|--------|------------|
| Single 396KB main.js | Acceptable initial load | Code splitting configured (react-vendor, three-vendor) |
| No offline support | Requires server | Service worker needed |
| No keyboard shortcuts | Poor accessibility | Add shortcut system |
| No ARIA labels | Screen reader incompatible | Add ARIA attributes |
| No i18n | English only | Add i18n framework |
| Waveform is mock | Not production decoded audio | Documented; needs real audio analysis |
| 3D text animators are CSS-based | Not WebGL | Future: WebGL shader integration |

### Backend

| Limitation | Impact | Mitigation |
|------------|--------|------------|
| SQLite only | No concurrent writes | Consider PostgreSQL |
| No authentication | Anyone can use API | Add auth system |
| No rate limiting | Vulnerable to abuse | Add rate limiting |
| No request validation | Invalid data possible | Add input validation |
| No logging | Hard to debug | Add structured logging |

### Research

| Limitation | Impact | Mitigation |
|------------|--------|------------|
| AE internals not public | Research based on observable behavior | Document as inferred |
| No AE plugin testing | Cannot verify AE integration | Test with real AE |
| Research may be outdated | AE 2026 may differ | Verify with AE docs |
| Phase numbering overlaps | Confusing phase references | Use exact filename/heading, not phase number |

---

## Technical Debt

| Item | Effort | Priority |
|------|--------|----------|
| E2E test config fix | Low | Medium |
| Backend auth | High | Medium |
| Performance optimization | Medium | Medium |
| Accessibility | Medium | Low |
| i18n | High | Low |
| Real audio waveform | Medium | High |
| Keyframe editing UI | High | High |
| Text & Graphics frontend | High | High |

---

## Dependencies

### Frontend

| Package | Version | Status |
|---------|---------|--------|
| react | 19.3.0 | Current |
| react-dom | 19.3.0 | Current |
| three | 0.160.0 | Current |
| zustand | 4.5.2 | Current |
| gsap | 3.12.5 | Current |
| interactjs | 1.10.2 | Current |
| tailwindcss | 4.0.0 | Current |
| vite | 6.0.0 | Current |
| typescript | 5.6.0 | Current |
| @playwright/test | 1.63.0 | Current |
| @dnd-kit/core | 6.1.0 | Current |
| @dnd-kit/sortable | 8.0.0 | Current |
| xstate | 5.17.0 | Current |
| react-router-dom | 7.18.4 | Current |

### Backend

| Package | Version | Status |
|---------|---------|--------|
| Flask | 3.0.0 | Current |
| ffmpeg-python | 0.2.0 | Current |
| numpy | 1.24.0 | Current |
| onnxruntime | 1.16.0 | Current |
| Werkzeug | 3.0.0 | Current |

---

## Environment

| Item | Value |
|------|-------|
| OS | Windows 11 |
| Python | 3.12.10 |
| Node | 18+ |
| GPU | RTX 5050 8GB |
| RAM | 16GB |
| Disk | SSD |

---

## Design Artifacts

| Artifact | Location | Status |
|----------|----------|--------|
| Canonical design | `Cosmic Nix.html` (repo root) | Current |
| Deployed design | `backend/static/index.html` | Current |
| Rollback archive | `Project Design/Rollback/` | 6 prior designs |
| Sync script | `sync_design.py` | Working |
| Restore script | `restore_design.py` | Working |
| Watch script | `watch_sync.py` | Repointed to canonical |
