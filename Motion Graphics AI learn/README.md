# 🎬 Motion Graphics AI Learn — Knowledge Base

> Deep-research knowledge base on **After Effects 2026**, **Premiere Pro 2026**, and **DaVinci Resolve (Studio 19/20)** — built for the **Cosmic Nix** web video editor project.

**Purpose:** understand how the three industry-standard applications actually work inside, and translate that knowledge into an efficient implementation plan for Cosmic Nix (React/TypeScript + WebGL compositor + Flask backend + FFmpeg, local-first, RTX 5050 8GB, offline).

---

## 📁 Contents

| Folder | What's Inside |
|--------|---------------|
| [`01 - After Effects`](01%20-%20After%20Effects/) | AE internals: architecture & render pipeline, full effects/plugins catalog, scripting & expressions, motion-graphics expressions, file formats & interchange, web-editor integration playbook |
| [`02 - Premiere Pro`](02%20-%20Premiere%20Pro/) | Premiere architecture (Mercury Playback Engine, .prproj format), timeline & editing model, effects/Lumetri/audio, export & render pipeline, scripting & integration playbook |
| [`03 - DaVinci Resolve`](03%20-%20DaVinci%20Resolve/) | Resolve architecture & 7 pages, Fusion node compositing, Color page & color science (ACES), Fairlight & Deliver, scripting API & integration playbook |
| [`05 - Web Platform Technology`](05%20-%20Web%20Platform%20Technology/) | Image formats (OpenEXR, `.hdr`, float TIFF), LUT formats (.cube/.3dl), colour spaces & matrices, tone mapping, GLSL LUT sampling for WebGL |
| [`04 - Cosmic Nix Implementation Guide`](04%20-%20Cosmic%20Nix%20Implementation%20Guide/) | **The synthesis** — cross-app best practices mapped to Cosmic Nix's actual codebase, architecture recommendations, implementation roadmap, and the browser export technology reference (WebCodecs/OffscreenCanvas/muxing) |
| [`_assets/`](_assets/) | Icon generation script + folder icon source |

---

## 🧭 How to Use This KB

1. **Start with** `04 - Cosmic Nix Implementation Guide/00-INDEX.md` — it explains how the research maps to the Cosmic Nix codebase.
2. **Reference docs** — the `01/02/03` folders are pure reference: each app's internals as they truly are, cited from official docs and (for AE/Premiere) the actual installed applications on this machine.
3. **Best practices** — each app folder ends with an integration playbook file (e.g. `06-integration-playbook-for-web-editor.md`) that translates that app's paradigms into web-stack terms. Folder `04` synthesizes all three into one Cosmic Nix plan.

## 🔍 Research Grounding

- **After Effects**: researched against the *installed* AE 2026 on this machine (`E:\Adobe Apps\Adobe After Effects 2026`) — real DLLs, 383 `.aex` plugins, 272 `.csod` GPU shader libraries, `aerender.exe` CLI — plus Adobe official documentation. See also the pre-existing deep dive at `docs/research/AE2026_KNOWLEDGE.md` in the main project.
- **Premiere Pro**: researched against the *installed* Premiere Pro 2026 (`E:\Adobe Apps\Adobe Premiere Pro 2026`) plus Adobe official documentation and the PProPanel/SDK samples.
- **DaVinci Resolve**: not installed locally — researched from official Blackmagic Design documentation (developer API reference, training manuals) and established community sources. All claims carry source URLs.

## 🎯 Project Context (the target)

**Cosmic Nix** = desktop-grade video editor as a web app:
- **Frontend**: React 18 + TypeScript + Vite, Zustand stores, shadcn primitives, WebGL compositor (already has `shader-pipeline.ts`, `compositor.ts`, `effect-chain.ts`, `3d-viewport.ts`, `three-3d.ts`), GSAP interaction layer
- **Backend**: Python Flask, FFmpeg-based render engine, SQLite (`projects.db`), systems 1–25 (project mgr, media import, timeline, GPU acceleration, render, ML/AI engines...)
- **Hardware**: RTX 5050 8GB, i7-14600HX, 16GB RAM — modest, so render strategies must be proxy-aware
- **Constraints**: 100% offline (no CDNs, all libs vendored), local-first, no cloud API budget

*Created: October 2026 · Researcher/Engineer: Hermes Agent · Model: stepfun/step-5-preview*
