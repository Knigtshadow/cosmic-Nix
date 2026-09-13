# AI Editorial Intelligence - UI & Interaction Contract

## 1. Visual Identity & Theme
*   **Aesthetic:** Professional, cinematic, high-density desktop application.
*   **Color Palette:**
    *   **Backgrounds:** Deep Zinc/Slate (e.g., `#09090b` for main background, `#18181b` for panels).
    *   **Accents:** Editorial Indigo (`#6366f1`) for primary actions, Amber (`#f59e0b`) for active processing/jobs, Emerald (`#10b981`) for completed tasks.
    *   **Typography:** Slate (`#94a3b8`) for secondary text, White (`#f8fafc`) for primary text.
*   **Typography System:** Inter or system sans-serif for UI elements, Monospace (e.g., JetBrains Mono) for logs, prompts, and metadata.
*   **Borders & Panels:** Subtle 1px borders (`#27272a`) to separate panes. No heavy drop shadows; rely on surface color hierarchy.

## 2. Layout Architecture
The desktop application utilizes a classic 3-pane professional layout:
*   **Global Sidebar (Left - Fixed):** 
    *   App Navigation (Projects, Media, Analysis, Story, Treatments, Edit, Export, Settings).
    *   Global AI / Qwen status indicator.
*   **Global Header (Top - Fixed):**
    *   Breadcrumbs (Project Name > Current View).
    *   Global Job Queue Status (Progress bar, active tasks).
*   **Main Workspace (Center - Scrollable):**
    *   Dynamic area. Changes based on Sidebar selection.
    *   Contains the core data models (Media Grid, Timeline, Treatment Cards).
*   **Contextual Inspector (Right - Collapsible):**
    *   Properties, metadata, and detailed AI analysis of the currently selected item (e.g., clicking a clip shows its Shot Analysis).

## 3. Data-to-UI Mapping (API Expectations)
*Qwen must map backend data to these UI structures.*

### A. Analysis Pipeline View
*   **Expects:** Array of Pipeline Stages (Import -> Probe -> Whisper -> Scene Detection -> Qwen Analysis).
*   **UI Representation:** A vertical stepper or horizontal pipeline. Must support `pending`, `active` (with progress bar), `completed`, and `failed` states.

### B. Editorial Treatments View
*   **Expects:** JSON Array of Treatment Objects (Title, Vibe, Pacing, Narrative Focus).
*   **UI Representation:** Large, selectable cards. Once selected, triggers the Edit Blueprint generation.

### C. The Edit Blueprint View
*   **Expects:** Structured timeline data (A-Roll sequence, B-Roll overlays, Audio layers).
*   **UI Representation:** A visual, simplified timeline block system (not a full NLE, but a structural map).

## 4. UI States Requirement
Every component mapped to backend data MUST implement:
*   `isLoading`: Skeleton loaders matching the dimensions of the expected content.
*   `isEmpty`: Elegant empty states with a call-to-action (e.g., "No media imported. Drop files here.").
*   `isError`: Inline error boundary displaying the exact step that failed and a "Retry" button.
*   `isReady`: The fully populated component.
*   `isProcessing`: Overlay or spinner (e.g., when generating treatments).