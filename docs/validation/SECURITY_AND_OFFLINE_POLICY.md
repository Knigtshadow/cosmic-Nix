# Security and offline policy

## Offline-first core

The core application must start and operate without an internet connection. Production builds must not require runtime access to React, ReactDOM, Babel, Tailwind, Three.js, icon libraries, fonts, stylesheets, scripts, or images hosted by a CDN or external site.

## Available-prototype findings

All locally available HTML references load Tailwind and Lucide from CDNs and load Google Fonts. They also include remote images and Gemini API-style calls. These are prototype dependencies, not acceptable production runtime dependencies.

## Provider safety

- Online/AI features are optional and must fail gracefully without blocking local editing.
- Keep provider credentials out of browser code and source-controlled files.
- Define explicit availability, error, retry, and privacy behavior before connecting a provider.
- Do not send project media, prompts, or telemetry externally without an approved provider boundary and user-visible policy.

## Validation expectation

Prove offline behavior from the built application: inspect network requests, block network access, test production build/startup, and verify local packaged dependencies. A source-text search alone is insufficient.
