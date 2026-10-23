# 04 — Cosmic Nix Implementation Guide

> **Synthesis folder.** The three app folders (`01`, `02`, `03`) are reference research. This folder answers the engineer's question: *given everything AE, Premiere, and Resolve do — what should Cosmic Nix actually build, in what order, and how?*

## Files

| File | Status | Contents |
|------|--------|----------|
| `00-INDEX.md` | ✅ done | This file |
| `01-codebase-ground-truth.md` | ✅ done | What Cosmic Nix actually has today (verified by reading the repo) — the honest starting point |
| `02-cross-app-comparison.md` | ✅ done | AE vs Premiere vs Resolve paradigm comparison — what to borrow from each |
| `03-cosmic-nix-architecture-plan.md` | ✅ done | Recommended architecture: compositor, effects, color, timeline, scripting, render |
| `04-implementation-roadmap.md` | ✅ done | Prioritized phases with dependencies, effort, and hardware constraints |
| `05-browser-export-technology.md` | ✅ done | WebCodecs/OffscreenCanvas/muxing/WebGPU reference + export strategy matrix for the RTX 5050 target |
| `06-ai-ml-features-research.md` | ✅ done | AI/ML feature research: on-device inference, model stacks, scene/caption/autotag pipelines |
| `07-verification-report.md` | ✅ done | Claim-by-claim verification of the KB against official docs (AE, Premiere, Resolve, WebCodecs) |
| `08-prior-research-synthesis.md` | ✅ done | Bridging synthesis: what the prior research corpus contributes to the new roadmap (and what is dead weight) |

**Reading order:** `01` (what we have) → `02` (what to borrow) → `03` (how to build it) → `04` (when to build it) → `05` (how export works in the browser) → `06` (what AI/ML to reproduce locally) → `07` (fact-check of high-stakes claims) → `08` (bridge from the prior research corpus).

## Guiding principles (from project rules)

1. **One source of truth** — React/TS frontend + Flask backend; no competing implementations.
2. **Offline-first** — no CDN loads; all libs vendored.
3. **Hardware reality** — RTX 5050 8GB VRAM, 16GB RAM: proxies, WebGL fragment pipelines, GPU budget management.
4. **Review before apply** — all code shown to the user before execution.
5. **Test everything** — isolated engine tests (esbuild+node), `tsc --noEmit` clean, `vite build` passes.
