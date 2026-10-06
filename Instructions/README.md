# Cosmic Nix instruction system

This folder is the authoritative working instruction set for the next Cosmic Nix project phase. It consolidates the available project files, the prior full-stack runbook, and the verified 2026-10-05 UI migration audit without changing application code.

## Reading order

1. `00_MASTER/CONSOLIDATED_EXECUTION_GUIDE.md`
2. `00_MASTER/PROJECT_TRUTH.md`
2. `01_ARCHITECTURE/ARCHITECTURE_BASELINE_BRIEF.md`
3. the specialized instruction for the work being undertaken
4. `00_MASTER/UNRESOLVED_DECISIONS.md`

## Authority order

1. Verified evidence in the complete application checkout.
2. The decisions locked in `00_MASTER/PROJECT_TRUTH.md`.
3. Specialized instructions in this folder.
4. Design-reference files.

The synced files in `sources/` remain read-only references. The local `Crimson and Cosmic - redesigned.html` is also a reference/prototype, not a production entry point. The real application checkout's `Cosmic-nix-update1.html` is the design reference named by the 2026-10-05 audit; it is still a browser-Babel/CDN prototype and must be ported, never copied into production.

## Source basis and limitation

The small project mirror that originated this set contains HTML design material only. The consolidated execution guide distinguishes that limitation from verified facts in the real application checkout. If a source file, branch, build configuration, or runtime observation contradicts this documentation, record the evidence and update the baseline rather than preserving stale narrative.
