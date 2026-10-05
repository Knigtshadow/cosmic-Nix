# FEATURE_REGISTRY — Cosmic Nix

**Last Updated:** 2026-10-03 (P00 complete)
**Design Reference:** Cosmic-nix-update1-9.html → deployed as Dark Phoenix Motion Suite & Cosmos

---

## Status Legend

| # | Status | Meaning |
|---|--------|---------|
| 1 | Not researched | No research done |
| 2 | Researching | Research in progress |
| 3 | Research completed | Research done, not verified |
| 4 | Needs verification | Research done, needs verification |
| 5 | Architecture designed | Architecture planned |
| 6 | Prototype created | Prototype exists |
| 7 | Implementation in progress | Being implemented |
| 8 | Implemented | Code exists |
| 9 | Testing | Tests being written/run |
| 10 | Validated | Tests pass, verified |
| 11 | Blocked | Cannot proceed |

---

## Features

### F-001: Phoenix Theme System
- **Research:** UI Update design reference
- **Evidence:** Documented + Observed
- **Dependencies:** None
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** None
- **Next:** Visual QA

### F-002: Cosmic Node Graph (5 Node Types)
- **Research:** UI Update design reference
- **Evidence:** Documented + Observed
- **Dependencies:** Phoenix theme
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** Three.js starfield
- **Tests:** E2E pending
- **Limitations:** Simulated connections
- **Next:** Visual QA

### F-003: Property Ports on Node Rows
- **Research:** UI Update design reference
- **Evidence:** Documented + Observed
- **Dependencies:** Node graph
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** None
- **Next:** Visual QA

### F-004: Gradient Wires with Pulse Animation
- **Research:** UI Update design reference
- **Evidence:** Documented + Observed
- **Dependencies:** Node graph
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** SVG linearGradient
- **Tests:** E2E pending
- **Limitations:** None
- **Next:** Visual QA

### F-005: Astral Inspector Drawer
- **Research:** UI Update design reference
- **Evidence:** Documented + Observed
- **Dependencies:** Phoenix theme
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** Text properties only
- **Next:** Add more layer types

### F-006: Layers Hub Floating Bubble
- **Research:** UI Update design reference
- **Evidence:** Documented + Observed
- **Dependencies:** Phoenix theme
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** Static layer list
- **Next:** Connect to real layer state

### F-007: 3D Text Animators
- **Research:** UI Update design reference
- **Evidence:** Documented + Observed
- **Dependencies:** Phoenix theme
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** CSS 3D transforms
- **Tests:** E2E pending
- **Limitations:** CSS-based, not WebGL
- **Next:** WebGL shader integration

### F-008: Crimson Panel Workspace
- **Research:** UI Update design reference
- **Evidence:** Documented + Observed
- **Dependencies:** Phoenix theme
- **Frontend:** Implemented (8)
- **Backend:** API connected
- **Persistence:** SQLite
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** None
- **Next:** Visual QA

### F-009: Audio Mixer
- **Research:** AI Learn `11 - Audio System/`
- **Evidence:** Documented + Observed
- **Dependencies:** Crimson workspace
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** Simulated meter levels
- **Next:** Real audio analysis

### F-010: Backend API Integration
- **Research:** Fullstack_Setup.md
- **Evidence:** Documented + Observed
- **Dependencies:** Flask backend
- **Frontend:** Implemented (8)
- **Backend:** Implemented (8)
- **Persistence:** SQLite
- **Rendering:** N/A
- **Tests:** 9/9 passing
- **Limitations:** None
- **Next:** More endpoints

### F-011: Project Manager Panel
- **Research:** Fullstack_Setup.md
- **Evidence:** Documented + Observed
- **Dependencies:** Backend API
- **Frontend:** Implemented (8)
- **Backend:** Implemented (8)
- **Persistence:** SQLite
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** None
- **Next:** Visual QA

### F-012: Effects Panel
- **Research:** Fullstack_Setup.md
- **Evidence:** Documented + Observed
- **Dependencies:** Backend API
- **Frontend:** Implemented (8)
- **Backend:** Implemented (8)
- **Persistence:** SQLite
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** None
- **Next:** Visual QA

### F-013: Render Queue
- **Research:** Fullstack_Setup.md
- **Evidence:** Documented + Observed
- **Dependencies:** Backend API
- **Frontend:** Implemented (8)
- **Backend:** Implemented (8)
- **Persistence:** SQLite
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** None
- **Next:** Visual QA

### F-014: Media Library
- **Research:** Fullstack_Setup.md
- **Evidence:** Documented + Observed
- **Dependencies:** Backend API
- **Frontend:** Implemented (8)
- **Backend:** Implemented (8)
- **Persistence:** SQLite
- **Rendering:** N/A
- **Tests:** E2E pending
- **Limitations:** None
- **Next:** Visual QA

### F-015: Undo/Redo System
- **Research:** Fullstack_Setup.md
- **Evidence:** Documented + Observed
- **Dependencies:** None
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** 7/7 passing
- **Limitations:** None
- **Next:** More commands

### F-016: API Client
- **Research:** Fullstack_Setup.md
- **Evidence:** Documented + Observed
- **Dependencies:** None
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** 7/7 passing
- **Limitations:** None
- **Next:** More endpoints

### F-017: Contextual UI Architecture
- **Research:** Contextual UI & Backend/Frontend Feature Parity
- **Evidence:** Documented + Observed
- **Dependencies:** Selection state management
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** TypeScript compiles clean
- **Limitations:** Property values not yet bound to real backend data
- **Next:** Connect property fields to real backend state

### F-018: Selection State Management
- **Research:** Contextual UI & Backend/Frontend Feature Parity
- **Evidence:** Documented + Observed
- **Dependencies:** None
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** TypeScript compiles clean
- **Limitations:** None
- **Next:** Persist selection state across sessions

### F-019: Contextual Inspector
- **Research:** Contextual UI & Backend/Frontend Feature Parity
- **Evidence:** Documented + Observed
- **Dependencies:** Selection state management
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** TypeScript compiles clean
- **Limitations:** 18 selection types, property fields not yet bound to real data
- **Next:** Connect to real backend state, add more selection types

### F-020: Timeline Store (Backend-Connected)
- **Research:** AI Learn `05 - Timeline/`
- **Evidence:** Documented + Observed
- **Dependencies:** Backend API
- **Frontend:** Implemented (8)
- **Backend:** Implemented (8)
- **Persistence:** SQLite
- **Rendering:** N/A
- **Tests:** TypeScript compiles clean
- **Limitations:** Keyframe editing not yet implemented
- **Next:** Keyframe editing, interpolation curves

### F-021: Shared Layer State
- **Research:** AI Learn `13 - Layer Switches Modes & Visibility/`
- **Evidence:** Documented + Observed
- **Dependencies:** workspaceStore
- **Frontend:** Implemented (8)
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** TypeScript compiles clean
- **Limitations:** None
- **Next:** Visual QA

### F-022: Design Sync System
- **Evidence:** Observed
- **Dependencies:** None
- **Frontend:** N/A
- **Backend:** N/A
- **Persistence:** N/A
- **Rendering:** N/A
- **Tests:** Manual verification
- **Limitations:** None
- **Next:** None — working as designed
