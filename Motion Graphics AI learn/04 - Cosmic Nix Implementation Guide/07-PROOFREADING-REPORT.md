# 07 — Proofreading Report: Motion Graphics AI Learn KB

**Date:** 2026-10-15
**Scope:** All 29 markdown files in `Motion Graphics AI learn/` — 06 in "01 - After Effects", 05 in "02 - Premiere Pro", 05 in "03 - DaVinci Resolve", 08 in "04 - Cosmic Nix Implementation Guide", 03 in "05 - Web Platform Technology", plus README.md and `_assets/`.
**Method:** Six-pass proofread in the prescribed order: (1) spelling/grammar/typos, (2) markdown table pipe consistency, (3) internal cross-reference resolution, (4) external URL well-formedness, (5) terminology consistency, (6) structural consistency (headings, file naming, status markers).

---

## (a) Per-file checklist table

| File | Spell/grammar | Tables | Cross-refs | URLs | Terminology | Structure |
|------|----------------|--------|------------|------|-------------|-----------|
| README.md | ✅ | ⚠️ L16 extra leading pipe | ✅ 6 folder links resolve | ✅ | ✅ | ⚠️ |
| 01/01-architecture-and-pipeline.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 01/02-effects-and-plugins-catalog.md | ✅ | ✅ | ✅ | ⚠️ L3 `my_en` subdomain | ✅ | ✅ |
| 01/03-scripting-and-automation.md | ✅ | ⚠️ L9 empty first header | ✅ | ✅ | ✅ | ✅ |
| 01/04-expressions-motion-graphics.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 01/05-file-formats-and-interchange.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 01/06-integration-playbook-for-web-editor.md | ✅ | ✅ | ⚠️ L3 broken ref | ✅ | ✅ | ✅ |
| 02/01-architecture-and-pipeline.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 02/02-timeline-and-editing.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 02/03-effects-color-audio.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 02/04-export-render-pipeline.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 02/05-scripting-and-integration-playbook.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 03/01-architecture-and-pages.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 03/02-fusion-page-and-node-compositing.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 03/03-color-page-and-color-science.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 03/04-fairlight-and-deliver.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 03/05-scripting-and-integration-playbook.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 04/00-INDEX.md | ✅ | ✅ | ✅ | ✅ | ✅ | ⚠️ stale markers; 3 unlisted files |
| 04/01-codebase-ground-truth.md | ✅ | ✅ | ⚠️ L88-94 broken refs | ✅ | ✅ | ✅ |
| 04/02-cross-app-comparison.md | ✅ | ✅ | ⚠️ L40 broken ref | ✅ | ✅ | ✅ |
| 04/03-cosmic-nix-architecture-plan.md | ✅ | ✅ | ⚠️ L9-15, 62-69, 77, 92, 99-101, 106-108, 110, 115-117, 122-128, 134 | ✅ | ✅ | ✅ |
| 04/04-implementation-roadmap.md | ✅ | ✅ | ⚠️ L13, 31, 38, 48, 64, 82, 91, 102, 122, 141, 158, 176, 195, 213, 230, 247, 257 | ✅ | ✅ | ✅ |
| 04/05-browser-export-technology.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 04/06-ai-ml-features-research.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 04/07-verification-report.md | ✅ | ✅ | ✅ | ⚠️ L49 truncated URL | ✅ | ✅ |
| 04/08-prior-research-synthesis.md | ✅ | ✅ | ⚠️ L66, 70, 99, 115, 116, 129, 144, 145, 171 | ✅ | ✅ | ✅ |
| 05/01-web-audio-technology.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 05/02-tracking-and-stabilization.md | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 05/03-image-formats-and-luts.md | ✅ | ✅ | ✅ | ⚠️ L308 http not https | ✅ | ✅ |

---

## (b) Broken internal cross-references (with line numbers)

### B1. `02-cross-app-comparison.md` line 40 — known defect (a)
- Text: `…build the execution engine behind it (`01/02-fusion-page-and-node-compositing.md` §6)`
- Problem: `01/02-fusion-page-and-node-compositing.md` does not exist. The real file is `03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md`.
- Fix: `03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md`.

### B2. `01-codebase-ground-truth.md` lines 88–94 — `NN/NN-file.md` shorthand never resolves
These citations use the folder name as a directory (e.g. `01/02-effects-and-plugins-catalog.md`), which does not exist as a path.
- L88: `01/02-effects-and-plugins-catalog.md` → `01 - After Effects/02-effects-and-plugins-catalog.md`
- L89: `01/04-expressions-motion-graphics.md` → `01 - After Effects/04-expressions-motion-graphics.md`
- L90: `03/02-fusion-page-and-node-compositing.md` → `03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md`
- L91: `03/03-color-page-and-color-science.md` → `03 - DaVinci Resolve/03-color-page-and-color-science.md`
- L92: `01/05-file-formats-and-interchange.md` → `01 - After Effects/05-file-formats-and-interchange.md`
- L93: `02/04-export-render-pipeline.md` → `02 - Premiere Pro/04-export-render-pipeline.md`; `03/04-fairlight-and-deliver.md` → `03 - DaVinci Resolve/04-fairlight-and-deliver.md`
- L94: `01/03-scripting-and-automation.md` → `01 - After Effects/03-scripting-and-automation.md`; `02/05` → `02 - Premiere Pro/05-scripting-and-integration-playbook.md`; `03/05` → `03 - DaVinci Resolve/05-scripting-and-integration-playbook.md`

### B3. `03-cosmic-nix-architecture-plan.md` — same broken style
Lines 9, 10, 11, 12, 13, 14, 15, 62–69, 77, 92, 99–101, 106–108, 110, 115–117, 122–128, 134 all use `01/...`, `02/...`, `03/...` references that do not resolve as written.

### B4. `04-implementation-roadmap.md` — same broken style
Lines 13, 31, 38, 48, 64, 82, 91, 102, 122, 141, 158, 176, 195, 213, 230, 247, 257.

### B5. `08-prior-research-synthesis.md` — legacy-corpus citations inside the KB
These point to the old research tree (`D:/AI projects/AI learn/`), not to files in the current KB:
- L66: `04/data-model.md` → old corpus `04 - Creative Studio Architecture/data-model.md`
- L70: `04/data-model.md` → same
- L99: `22/ai-research.md` → old corpus `22 - AI Integration/ai-research.md`
- L115: `04/data-model.md` → same
- L116: `04/engine-ui-separation.md` → old corpus `04 - Creative Studio Architecture/engine-ui-separation.md`
- L129: `22/ai-research.md` → same
- L144: `04/data-model.md` → same
- L145: `04/engine-ui-separation.md` → same
- L171: `05/timeline-data-model.md` + `04/data-model.md` → old corpus `05 - Timeline/timeline-data-model.md` + `04 - Creative Studio Architecture/data-model.md`

---

## (c) URL syntax issues

1. `04 - Cosmic Nix Implementation Guide/07-verification-report.md` L49: `https://community.adobe.com/questions-729/…` — URL truncated with an ellipsis character. The target URL is incomplete.
2. `05 - Web Platform Technology/03-image-formats-and-luts.md` L308: `http://www.oscars.org/aces` — uses `http` (not `https`). Should be `https://www.oscars.org/aces`.

---

## (d) Terminology inconsistencies

No terminology inconsistencies found.

- **ACES** / **ACEScc** / **ACEScct** / **ACES2065-1** / **ACES AMF 2.0** — consistent uppercase throughout.
- **WebCodecs** — consistent MixedCase (lowercase `webcodecs` appears only in inline code/comments).
- **Mercury** — consistently capitalized ("Mercury Playback Engine", "Mercury's degradation ladder").
- **Fusion node compositing** — consistent usage; the term "node graph" is used interchangeably with "Fusion node" and is clear in context.
- **Abbreviation style**: `AE` vs `After Effects`; `Premiere` vs `Premiere Pro`; `Resolve` vs `DaVinci Resolve` — mixed but used consistently within each document. Cosmetic: recommend documenting the convention in the README (not a correctness issue).

---

## (e) Structural issues

1. `00-INDEX.md` L11–L13: stale "🔄 pending research" status markers. `02-cross-app-comparison.md`, `03-cosmic-nix-architecture-plan.md`, `04-implementation-roadmap.md` all exist in full (6.3 / 11.8 / 13.6 KB respectively). Should be ✅ done.
2. `00-INDEX.md` omits rows for `06-ai-ml-features-research.md`, `07-verification-report.md`, `08-prior-research-synthesis.md` (unlisted files).
3. `README.md` L16: table row for `05 - Web Platform Technology` has an extra leading pipe (`|||` instead of `|`), producing a 3-column row in a 2-column table.
4. `01 - After Effects/03-scripting-and-automation.md` L9: the "Two Scripting Generations" table header row has an empty first cell (`| | ExtendScript (legacy) | UXP (modern) |`); the first column (aspect) has no header.

---

## (f) Global fixes recommended

1. **Standardize internal citation style.** Use full folder+filename (`01 - After Effects/02-effects-and-plugins-catalog.md`) everywhere; replace the `NN/NN-file.md` shorthand in `01-codebase-ground-truth.md`, `03-cosmic-nix-architecture-plan.md`, `04-implementation-roadmap.md`, and `02-cross-app-comparison.md` (lines 33/40 have known defects).
2. **Update `00-INDEX.md`**: mark 02/03/04 as ✅ done; add rows for files 06, 07, 08.
3. **Fix the two structural table defects**: README.md L16 (drop the extra leading pipe) and 03-scripting-and-automation.md L9 (add a header for the first column).
4. **Correct the two URL issues**: truncated `…` URL in 07-verification-report.md L49; http→https in 03-image-formats-and-luts.md L308.
5. **Document the AE/Premiere/Resolve abbreviation convention** (cosmetic, optional).

---

*Report produced by the on-demand proofreading subagent. No research files were modified.*
