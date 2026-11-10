# Validation and acceptance

## Baseline before change

Record the current build/start commands, application entry points, tests, known failures, runtime behavior, and network behavior before restructuring.

## Required checks after authorized change

- Type/build/lint/test commands appropriate to the verified stack.
- Tauri development and production startup when Tauri is present.
- Backend/API health and desktop/frontend integration.
- Media, rendering, and database regression checks appropriate to the discovered services.
- No production runtime CDN or external font/script/style/image requirement for core functionality.
- Offline startup and representative core workflow test with network disabled.
- Browser/UI testing for controls, shared state, panel independence, selectors/handlers, timeline behavior, and responsive layouts.

## Reporting discipline

Separate structural checks from actual runtime or visual interaction testing. Report what was observed, what was not run, and why. Do not claim a feature is validated merely because its source parses.
