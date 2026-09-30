\# Creative Studio Technology Architecture



\## 1. Project Vision



This project is a professional creative application designed to combine the major capabilities of:



\- Adobe After Effects

\- Adobe Premiere Pro

\- DaVinci Resolve



The application should eventually provide:



\- Non-linear video editing

\- Professional timeline editing

\- Motion graphics

\- Compositing

\- Keyframe animation

\- Effects

\- Masks

\- Layers

\- 2D and 3D composition

\- Color correction and grading

\- Audio editing

\- Media management

\- Rendering and exporting

\- AI-assisted creative workflows



The final product should run as an independent desktop application on the user's PC.



The product experience should be modern and highly polished, similar in accessibility and product quality to applications such as Canva and Figma.



However, Canva/Figma are references for the PRODUCT EXPERIENCE and distribution model, not the internal creative-engine architecture.



The creative engine must be designed specifically for professional video, motion graphics, compositing, 3D and color workflows.



\---



\# 2. Core Architecture Principle



Do not introduce technologies simply because they are popular.



Every framework or library must have a clearly defined responsibility.



Avoid duplicate technologies that solve the same problem.



The architecture must be modular so that individual systems can be replaced or upgraded without rewriting the entire application.



The existing project must be preserved and progressively upgraded rather than blindly rewritten.



Before making architectural changes:



1\. Inspect the existing project.

2\. Identify the current framework and architecture.

3\. Identify existing functionality.

4\. Identify existing dependencies.

5\. Determine which proposed technologies are already present.

6\. Determine which technologies are genuinely missing.

7\. Introduce only the technologies that provide a real architectural benefit.

8\. Preserve working functionality during migration.



\---



\# 3. Primary Technology Stack



\## TypeScript



Primary programming language.



Use TypeScript throughout the frontend and application logic wherever practical.



Purpose:



\- Type safety

\- Maintainability

\- Large application architecture

\- Better AI-assisted development

\- Safer refactoring



\---



\# 4. UI Architecture



\## React



React is the primary UI framework.



Use it for:



\- Application interface

\- Panels

\- Toolbars

\- Properties

\- Timeline UI

\- Asset browser

\- Project browser

\- Effects panels

\- Settings

\- Dialogs

\- Editor controls



Do not introduce Vue, Angular or Svelte alongside React.



React is the single primary UI framework.



\---



\## Vite



Use Vite as the frontend development/build system where compatible with the existing architecture.



Benefits:



\- Fast development

\- Hot module replacement

\- Efficient development workflow

\- Simple React/TypeScript integration



Do not replace an existing working build system without first evaluating the current project.



\---



\## Tailwind CSS



Use Tailwind as the primary styling system.



The interface should support:



\- Professional dark UI

\- Custom panels

\- Toolbars

\- Dockable-style areas

\- Context menus

\- Properties panels

\- Timeline controls

\- Responsive layouts



Do not add Bootstrap, Material UI or another competing CSS framework.



\---



\## shadcn/ui



Use shadcn/ui for reusable application components where appropriate.



Useful for:



\- Dialogs

\- Dropdowns

\- Menus

\- Tabs

\- Tooltips

\- Inputs

\- Selectors

\- Buttons

\- Command interfaces



Components should be customized to match the application's own visual language.



\---



\## Radix UI / Base UI



Use only where low-level accessible primitives are required by the UI architecture.



Do not duplicate functionality unnecessarily with shadcn components.



\---



\## Lucide



Use Lucide for application icons unless a specialized icon is required.



\---



\# 5. Desktop Architecture



\## Tauri



The final application should run as an independent desktop application.



Tauri should provide the desktop shell.



The application must not require the user to manually open Chrome, Edge or another browser.



The user should launch the application normally from Windows.



Tauri should provide access to:



\- Native filesystem

\- Native dialogs

\- Local processes

\- Native application lifecycle

\- Background operations

\- Local storage

\- Communication with native services



\---



\## Rust



Rust should provide the native/high-performance layer where JavaScript/TypeScript is not appropriate.



Potential responsibilities:



\- Filesystem operations

\- Native process management

\- Media pipeline integration

\- Background processing

\- Hardware interaction

\- High-performance algorithms

\- Communication with FFmpeg

\- Native extensions

\- Future GPU/native integrations



Do not move normal UI logic into Rust unnecessarily.



\---



\# 6. Creative Rendering Engine



This is one of the most important parts of the application.



The application must not be treated as a normal website.



It needs a dedicated creative rendering architecture.



\---



\## WebGPU



WebGPU should become the primary modern GPU rendering technology where practical.



Potential uses:



\- GPU compositing

\- Effects

\- Color transformations

\- Blur

\- Glow

\- Distortion

\- Image processing

\- Masks

\- Layer compositing

\- GPU-accelerated previews

\- Future compute workloads



The rendering architecture should be designed so that additional GPU effects can be added without rewriting the editor.



\---



\## WebGL



WebGL should be retained as a compatibility/fallback technology where appropriate.



Do not unnecessarily duplicate rendering work.



\---



\## Canvas



Canvas can be used for:



\- 2D editing

\- Timeline visualizations

\- Masks

\- Guides

\- Waveforms

\- Editor overlays

\- Custom controls

\- 2D composition



\---



\# 7. Three.js



Three.js is REQUIRED because the application will include 3D utilities.



Use Three.js for:



\- 3D viewport

\- 3D objects

\- Cameras

\- Lights

\- Materials

\- 3D transforms

\- 3D scene manipulation

\- 3D previews

\- 3D motion graphics utilities

\- Future 3D composition features



Three.js should integrate with the application's rendering architecture rather than becoming a completely separate editor.



The architecture should allow a composition to contain both:



\- 2D layers

\- 3D layers



Example:



Composition



\- Video Layer

\- Text Layer

\- Shape Layer

\- Image Layer

\- 3D Object

\- Camera

\- Light

\- Adjustment Layer



\---



\# 8. PixiJS



PixiJS is optional.



Use it only if testing shows that it provides a meaningful advantage for specific high-performance 2D rendering tasks.



Do not introduce PixiJS simply because it is available.



The primary rendering architecture remains:



WebGPU + WebGL + Canvas + Three.js where appropriate.



\---



\# 9. Video and Media Engine



\## WebCodecs



Use WebCodecs for fast media operations where supported.



Potential uses:



\- Video decoding

\- Video frame processing

\- Preview playback

\- Frame extraction

\- Realtime processing



\---



\## FFmpeg



FFmpeg is a core media dependency.



Use it for:



\- Import

\- Export

\- Transcoding

\- Proxies

\- Media conversion

\- Audio extraction

\- Frame extraction

\- Thumbnail generation

\- Metadata

\- Professional codecs

\- Rendering pipelines



Do not attempt to reproduce FFmpeg functionality unnecessarily.



\---



\# 10. WebAssembly



WebAssembly may be used for performance-critical algorithms.



Potential uses:



\- Image processing

\- Audio DSP

\- Media algorithms

\- Computational effects

\- Specialized codecs

\- High-performance processing



Only use WASM where profiling or architecture demonstrates a real benefit.



\---



\# 11. Timeline and Animation



\## GSAP



Use GSAP where appropriate for animation systems and precise animation sequencing.



The architecture should eventually support:



\- Keyframes

\- Easing

\- Animation curves

\- Interpolation

\- Sequencing

\- Timing

\- Nested animation



Do not make GSAP responsible for the entire application's state.



\---



\# 12. Application State



\## Zustand



Use Zustand for application/editor state where appropriate.



Potential state:



\- Current project

\- Current composition

\- Selected layers

\- Timeline state

\- Playback state

\- Active tools

\- Panels

\- Properties

\- User preferences



\---



\## XState



Use XState for complex workflows where state machines provide real architectural value.



Examples:



\- Importing

\- Rendering

\- Exporting

\- Media processing

\- AI analysis

\- Project loading

\- Project saving

\- Background operations



Do not use XState for every simple UI state.



\---



\# 13. Timeline Interaction



\## dnd-kit



Use dnd-kit for:



\- Dragging clips

\- Reordering layers

\- Moving timeline elements

\- Asset organization



\---



\## interact.js



Use interact.js where useful for:



\- Resize

\- Drag

\- Transform

\- Scaling

\- Rotation

\- Interactive editor objects



\---



\# 14. Local Project Database



\## SQLite



SQLite should be used as the local project database.



Potential data:



\- Projects

\- Sequences

\- Compositions

\- Layers

\- Keyframes

\- Effects

\- Properties

\- Assets

\- Audio

\- Color settings

\- Project metadata

\- User preferences



Large media files should NOT automatically be stored directly inside SQLite.



Use references/paths/object storage for media files.



\---



\# 15. Cloud Database



\## PostgreSQL



PostgreSQL should be the primary cloud database candidate.



Potential data:



\- Accounts

\- Projects

\- Project metadata

\- Cloud assets

\- Templates

\- Presets

\- Collaboration data

\- Permissions

\- AI metadata



\---



\# 16. Next.js



Next.js is OPTIONAL for the web/cloud platform.



It should NOT replace React inside the desktop creative editor.



Potential future responsibilities:



\- Public website

\- Web application

\- Account system

\- Project dashboard

\- Cloud services

\- Collaboration interface

\- Templates

\- Marketplace

\- Subscription system

\- API endpoints where appropriate



The desktop application and future web application should be able to communicate through well-defined APIs.



\---



\# 17. Go



Go is OPTIONAL.



Introduce Go only when a specific service benefits from it.



Possible uses:



\- Background workers

\- Asset indexing

\- Media services

\- Cloud workers

\- High-concurrency backend services

\- Specialized processing services



Do not add Go simply because it is fast.



Do not duplicate functionality between Rust and Go without a clear boundary.



\---



\# 18. AI Architecture



AI should be a separate service layer rather than being deeply coupled to the UI.



Potential AI capabilities:



\- Video analysis

\- Transcription

\- Automatic editing suggestions

\- Scene detection

\- Asset recommendations

\- Motion suggestions

\- Color suggestions

\- Caption generation

\- AI-assisted effects

\- Project organization



Potential technologies:



\- Local AI models

\- Gemini API

\- Whisper

\- AI SDKs where useful



AI providers should be replaceable.



The editor should not depend permanently on one AI provider.



\---



\# 19. Future Collaboration



Collaboration is a future feature.



Potential technologies:



\- Yjs

\- Automerge

\- WebSocket infrastructure



Do not implement collaborative synchronization before the underlying project model is stable.



\---



\# 20. Technologies NOT to introduce



Do not introduce:



\- Vue.js

\- Angular

\- Svelte

\- Electron

\- Bootstrap

\- Multiple competing CSS frameworks

\- Multiple competing state-management systems

\- Multiple UI frameworks



unless there is a future architectural reason that clearly justifies changing the decision.



\---



\# 21. Target Architecture



The target architecture should conceptually resemble:



UI:



React

→ TypeScript

→ Tailwind

→ shadcn/ui



Desktop:



Tauri

→ Rust



Creative engine:



WebGPU

→ WebGL

→ Canvas

→ Three.js



Media:



WebCodecs

→ FFmpeg

→ WASM where useful



Editor:



Zustand

→ XState where required

→ GSAP

→ dnd-kit

→ interact.js



Local data:



SQLite



Cloud:



PostgreSQL

→ APIs

→ Next.js where appropriate



AI:



Local AI

→ Gemini

→ Whisper

→ replaceable AI service layer



\---



\# 22. Development Principle



The existing project is the starting point.



Do not destroy or blindly rewrite it.



First understand it.



Then progressively transform it into the architecture described here.



Every change must preserve working functionality whenever possible.



The project should remain runnable after each major migration stage.



The architecture should prioritize:



1\. Performance

2\. Stability

3\. Maintainability

4\. Extensibility

5\. GPU acceleration

6\. Professional editing capabilities

7\. AI integration

8\. Future web/cloud integration



The goal is not to create a technology showcase.



The goal is to create a professional creative application.

