# Unresolved decisions and verification queue

These points are intentionally unresolved. Do not fill gaps by assumption.

| ID | Decision or fact to verify | Why it matters | Required evidence | Owner/phase |
| --- | --- | --- | --- | --- |
| U-01 | Whether to adopt Tauri | The latest audit found no Tauri configuration, Rust source, dependency, or installed Rust toolchain. | User architecture decision and implementation plan. | architecture decision |
| U-02 | Retirement strategy for the static shell at `/` | The latest audit found `/` renders a static shell plus a React mount. React cannot become the only live frontend until the shell is safely retired. | Route/build ownership, visual regression plan, rollback plan. | migration plan |
| U-03 | Canonical latest design after `Cosmic-nix-update1.html` | The full checkout has the named current reference; this small mirror does not. | User confirmation only if a newer design is introduced. | design governance |
| U-04 | Actual backend integration completeness | Older status notes conflict: one claims localStorage-only, while newer audit maps active backend systems. | Endpoint behavior, persistence and workflow testing. | integration validation |
| U-05 | Offline readiness of packaged/core runtime | Local vendor paths alone do not prove offline application behavior. | Built-app network-blocked test. | offline validation |
| U-06 | Existing workspace areas/branches and their real use | Legacy strategy documents may be stale. | VCS/worktree inspection before branching or pruning. | workflow audit |
| U-07 | Remote assets and provider policy | The design prototype uses external fonts, images, icon/CDN scripts, and Gemini endpoints. | Dependency inventory and product decision. | offline/security audit |
