# CRIMSON AND COSMIC → COSMIC_NIX
## Hermes UI/UX Continuation, Autonomous Execution & Validation Master Instructions

**Active UI/UX source:** `Crimson and Cosmic.html`  
**Product:** `Cosmic_Nix`

---

# 1. PURPOSE

`Crimson and Cosmic.html` is the active UI/UX implementation source for the Cosmic_Nix project.

It is not a temporary mockup, disposable prototype, or separate replacement product.

All future UI/UX improvements should continue from this implementation while preserving useful existing functionality, architecture, visual language, and interaction patterns.

The objective is to evolve it into a professional, responsive, original creative application with strong editing workflows inspired by professional applications such as After Effects, without cloning their visual design.

---

# 2. HERMES TAKEOVER PROTOCOL

Before modifying anything:

1. Locate the actual `Crimson and Cosmic.html`.
2. Inspect the entire file.
3. Inspect the current Cosmic_Nix project structure.
4. Inspect existing AI Learn files.
5. Inspect previous research and implementation plans.
6. Identify completed systems.
7. Identify partial systems.
8. Identify duplicated systems.
9. Identify broken systems.
10. Identify missing capabilities.
11. Identify architectural conflicts.
12. Determine the safest continuation point.

Do not restart the project.

Do not replace working systems simply because a new implementation is easier.

Prefer extension, refactoring, migration, and incremental improvement.

---

# 3. SOURCE OF TRUTH

The relationship is:

```text
Cosmic_Nix
│
├── Application
├── Editing Engine
├── Capability Systems
├── AI Systems
├── Data Model
├── Timeline
├── Animation
├── Effects
├── Compositing
├── Assets
├── Rendering
└── UI / UX
     └── Crimson and Cosmic.html
```

`Crimson and Cosmic.html` is the active UI/UX implementation surface.

Do not create competing UI implementations without a documented reason.

If temporary files are created, reconcile useful work back into the active implementation.

---

# 4. DESIGN DIRECTION

Preserve the Crimson/Cosmic identity:

- dark cinematic workspace
- cosmic atmosphere
- glass surfaces
- controlled glow
- subtle depth
- sophisticated typography
- spatial composition
- professional creative-tool density

Improve the visual density.

The target is:

**compact + powerful + readable**

Avoid:

- oversized controls
- giant cards
- excessive padding
- excessive empty space
- unnecessary headings
- redundant controls

Use:

- responsive sizing
- `clamp()`
- CSS variables
- flexible grids
- collapsible panels
- resizable panels
- compact controls
- icon-first actions where appropriate
- contextual visibility

---

# 5. CORE WORKSPACE

Target architecture:

```text
┌───────────────────────────────────────────────────────┐
│ Compact Global Toolbar                                │
├────────────┬───────────────────────────┬──────────────┤
│ Project /  │                           │ Contextual   │
│ Assets /   │       Composition /       │ Inspector    │
│ Layers     │          Preview          │              │
│            │                           │              │
├────────────┴───────────────────────────┴──────────────┤
│ Timeline / Graph / Property Keys / Markers            │
└───────────────────────────────────────────────────────┘
```

This is a direction, not an unchangeable layout.

Improve it when evidence supports a better arrangement.

---

# 6. RIGHT-SIDE PANEL SYSTEM

Do not put everything into one oversized inspector.

Use contextual tabs:

## Properties
- Transform
- Position
- Scale
- Rotation
- Opacity
- Anchor Point
- Text
- Shape
- Audio
- 3D

## Effects
- Effect browser
- Search
- Categories
- Favorites
- Applied effects
- Add/remove/reorder

## Effect Controls
Show controls for the selected effect:

- parameters
- animation controls
- keyframe controls
- reset
- enable/disable
- expressions where supported

## Masks
- mask list
- mode
- invert
- opacity
- feather
- expansion
- mask path
- animation

## Compositing
- blend mode
- opacity
- track matte
- alpha
- isolation
- visibility

## Animation
- animated properties
- keyframes
- interpolation
- easing
- expressions
- animation state

---

# 7. EFFECTS SYSTEM

Architecture:

```text
Effects
   ↓
Effect Browser
   ↓
Applied Effects
   ↓
Selected Effect
   ↓
Effect Controls
```

Workflow:

1. Search.
2. Select.
3. Apply.
4. Display in effect stack.
5. Select effect.
6. Edit parameters.
7. Animate parameters where supported.
8. Reorder.
9. Disable.
10. Remove.

Do not duplicate effect state across unrelated panels.

---

# 8. TIMELINE

The Timeline must become a real editing surface rather than a decorative layer bar.

Layers should expand into properties:

```text
Layer
 ├─ Transform
 │   ├─ Position
 │   ├─ Scale
 │   ├─ Rotation
 │   └─ Opacity
 ├─ Effects
 └─ Masks
```

Required concepts:

- layer rows
- property hierarchy
- ruler
- current-time display
- CTI/playhead
- keyframes
- expandable properties
- work area
- zoom
- horizontal scrolling
- snapping
- frame navigation
- previous/next keyframe navigation

---

# 9. FUNCTIONAL CTI / PLAYHEAD

The Current Time Indicator must be real.

It must:

- appear on the ruler
- display current time
- move during scrubbing
- respond to ruler clicks
- update preview time
- synchronize with keyframes
- synchronize with Graph Editor
- support frame stepping
- support previous/next keyframe navigation
- respect FPS
- respect work area boundaries

A decorative vertical line is not sufficient.

---

# 10. GRAPH EDITOR

Graph Editor is a real Timeline mode.

Modes:

```text
Timeline
Graph Editor
Property Keys
Markers
```

Support:

### Value Graph
Property value over time.

### Speed Graph
Actual rate of change derived from animation data.

Do not simply relabel the Value Graph.

### Motion Path
Spatial animation visualization.

Eventually support:

- keyframe selection
- curve selection
- Bezier handles
- influence
- easing
- interpolation
- zoom
- pan
- fit
- snapping
- selected-property filtering

---

# 11. PROPERTY KEYS

Create a dedicated Property Keys view.

Show:

- property
- keyframe time
- value
- interpolation
- easing
- influence
- selection

Support synchronization with Timeline and Graph Editor.

Do not use an isolated fake dataset.

---

# 12. PANEL SYSTEM

Panels should progressively support:

- tabs
- stacking
- collapsing
- resizing
- docking
- maximizing
- restoring
- contextual visibility

Do not force every panel to remain visible.

---

# 13. COSMIC WORKSPACE

Preserve Cosmic Workspace as a core differentiator.

It should support:

- spatial composition
- cosmic environment
- zoom
- pan
- project elements
- contextual controls
- Ctrl+` search/command interface
- properties
- node relationships
- asset organization

It must use the same underlying project/capability model as the normal editing workspace.

---

# 14. SINGLE SOURCE OF CAPABILITY STATE

Major UI surfaces must communicate with the same underlying state.

Example:

```text
Timeline
   ↓
Animation State
   ↓
Property State
   ↑
Graph Editor
   ↑
Property Keys
   ↑
Inspector
```

Effect state should similarly connect:

```text
Effect Stack
      ↓
Effect State
      ↑
Effect Controls
      ↑
Timeline
      ↑
Graph Editor
```

Do not create isolated visual-only state where shared state should exist.

---

# 15. AFTER EFFECTS REFERENCE

Use After Effects as a functional reference, not a visual template.

Study:

- panel organization
- Timeline
- Graph Editor
- Effect Controls
- Properties
- keyframes
- interpolation
- masks
- compositing
- layer architecture
- animation workflows
- workspace behavior

Translate the underlying workflow into Cosmic_Nix's original visual language.

Do not clone Adobe's interface.

---

# 16. RESEARCH-BEFORE-IMPLEMENTATION

Before researching:

1. Inspect AI Learn material.
2. Inspect existing project research.
3. Identify duplicates.
4. Identify conflicts.
5. Research only missing knowledge.

Prefer:

1. Official documentation.
2. Reputable technical documentation.
3. Academic/reliable technical sources.
4. Observable workflow references.

Record where useful:

- source
- version/date
- confidence
- confirmed/documented/observed/inferred/unknown
- implementation implications

Never invent proprietary internals.

---

# 17. IMPLEMENTATION PRIORITY

Prioritize:

1. Correct interaction model
2. Stable state architecture
3. Functional editing
4. Responsive layout
5. Panel organization
6. Timeline
7. Graph Editor
8. Property Keys
9. Effects
10. Effect Controls
11. Masks/Compositing
12. Animation refinement
13. Cosmic Workspace refinement
14. Visual polish
15. Performance

---

# 18. RESPONSIVE DESIGN

The interface must adapt instead of simply shrinking.

### Large desktop
Full professional workspace.

### Laptop
Reduced panel widths and compact controls.

### Tablet
Collapsible side panels and drawers.

### Narrow viewport
Stacked/contextual editing surfaces.

Use:

- `clamp()`
- CSS variables
- flexible dimensions
- min/max constraints
- media/container queries
- responsive typography
- adaptive panel behavior

Avoid unnecessary fixed dimensions.

---

# 19. AUTONOMOUS EXECUTION PROTOCOL

Once Hermes is authorized to continue, operate autonomously.

Default loop:

```text
Inspect
→ Understand
→ Research
→ Plan internally
→ Implement
→ Validate
→ Diagnose
→ Refine
→ Document
→ Re-evaluate
→ Continue
```

Do not stop after every component or phase to ask for confirmation.

Continue when the next action is reasonably clear from the project requirements.

---

## 19.1 Autonomous Phase Transition

After completing a phase:

1. Check master plan.
2. Check AI Learn material.
3. Identify the next incomplete dependency.
4. Research if required.
5. Implement.
6. Validate.
7. Refine.
8. Update documentation.
9. Continue.

---

## 19.2 Do Not Ask for Normal Development Decisions

Do not interrupt for ordinary decisions such as:

- CSS sizing
- spacing
- typography
- panel dimensions
- responsive breakpoints
- tab organization
- non-destructive refactoring
- obvious UI fixes
- accessibility improvements
- responsive improvements
- internal naming

Use the established project requirements.

---

## 19.3 Stop Only for Consequential Decisions

Ask the user only when continuing would require a genuinely consequential decision that cannot safely be inferred.

Examples:

- permanently deleting major systems
- changing Cosmic_Nix's fundamental direction
- destroying important project data
- changing project boundaries
- introducing a major incompatible architecture without migration
- choosing between materially different product directions when documentation does not resolve the choice

Autonomy means execution autonomy, not product-direction autonomy.

---

## 19.4 Automatic Error Recovery

When an implementation fails:

```text
Detect
→ Diagnose
→ Identify cause
→ Attempt safe correction
→ Re-test
→ Continue
```

Normal errors should not automatically stop the project.

Examples:

- JavaScript errors
- event-handler bugs
- state synchronization
- timeline rendering
- responsive overflow
- graph rendering
- panel sizing

If a problem persists:

1. Record it.
2. Identify suspected root cause.
3. Preserve working state.
4. Avoid destructive workarounds.
5. Continue independent work.
6. Document the blocker.

---

## 19.5 No Fake Completion

Do not mark a capability complete merely because a visual placeholder exists.

Use:

```text
PLANNED
RESEARCHING
DESIGNED
PROTOTYPED
IMPLEMENTED
INTEGRATED
SOURCE-VALIDATED
BROWSER-VALIDATED
RESPONSIVE-VALIDATED
REGRESSION-VALIDATED
PRODUCTION-READY
BLOCKED
```

---

## 19.6 Continuous UI/UX Self-Review

After implementing a feature, automatically inspect:

### Visual
- oversized elements
- excessive empty space
- unclear hierarchy
- competing panels
- inconsistent styling

### Interaction
- state visibility
- logical behavior
- synchronization
- keyboard/mouse behavior

### Architecture
- duplicated state
- isolated capability
- reusability
- integration

### Responsive
- overflow
- clipping
- collapsed states
- tablet usability

Refine automatically.

---

# 20. VALIDATION & VERIFICATION PROTOCOL

Implementation is not completion.

Every major change should follow:

```text
IMPLEMENT
→ STATIC VALIDATION
→ JAVASCRIPT VALIDATION
→ FUNCTIONAL VALIDATION
→ UI/UX VALIDATION
→ RESPONSIVE VALIDATION
→ REGRESSION VALIDATION
→ DOCUMENT
```

---

# 21. VALIDATION TOOLS

Use the strongest available tools.

Preferred:

- PowerShell
- Python
- Node.js
- ripgrep (`rg`)
- Git
- project-native test tools
- browser automation if available

Use project-native commands where they exist.

Never invent npm scripts.

---

# 22. SOURCE VALIDATION COMMANDS

Inspect IDs:

```powershell
rg "id=" "Crimson and Cosmic.html"
```

Inspect JavaScript DOM references:

```powershell
rg "getElementById|querySelector|querySelectorAll" "Crimson and Cosmic.html"
```

Search major systems:

```powershell
rg "Timeline" "Crimson and Cosmic.html"
rg "Graph Editor" "Crimson and Cosmic.html"
rg "Effect Controls" "Crimson and Cosmic.html"
rg "Property Keys" "Crimson and Cosmic.html"
rg "currentTime" "Crimson and Cosmic.html"
rg "requestAnimationFrame" "Crimson and Cosmic.html"
```

These are smoke checks, not substitutes for runtime testing.

---

# 23. JAVASCRIPT VALIDATION

For standalone JavaScript:

```powershell
node --check path/to/file.js
```

For inline JavaScript, extract/validate the script where practical.

Look for:

```text
SyntaxError
ReferenceError
TypeError
undefined
null
NaN
```

Inspect:

- event handlers
- state mutations
- initialization order
- DOM references
- duplicated globals
- missing dependencies

---

# 24. CSS VALIDATION

Inspect:

- conflicting rules
- invalid declarations
- broken media queries
- fixed dimensions
- overflow
- z-index
- absolute positioning
- oversized controls
- duplicate component styles

When diagnosing responsiveness, inspect:

```text
width:
height:
min-width:
max-width:
position: fixed
position: absolute
overflow:
```

Use a CSS linter/parser if already available.

---

# 25. BROWSER VALIDATION

If browser automation is available:

```text
Open application
→ wait for initialization
→ inspect console
→ capture screenshot
→ interact
→ capture screenshot
→ inspect console
→ repeat critical interactions
```

Test:

- application loading
- toolbar
- workspace switching
- panels
- Timeline
- CTI
- layer selection
- property expansion
- Effects
- Effect Controls
- Graph Editor
- Property Keys
- responsive behavior

Do not claim browser testing unless it actually occurred.

---

# 26. CONSOLE VALIDATION

Investigate:

```text
Uncaught ReferenceError
Uncaught TypeError
Cannot read properties of undefined
Cannot read properties of null
Failed to execute
Failed to load resource
```

Distinguish third-party resource failures from application failures.

Do not hide errors just to produce a clean console.

---

# 27. RESPONSIVE VALIDATION

Where browser/screenshot tooling exists, inspect representative sizes:

```text
1920 × 1080
1600 × 900
1440 × 900
1366 × 768
1280 × 720
1024 × 768
834 × 1194
768 × 1024
```

Check:

- horizontal overflow
- clipped panels
- overlapping controls
- readable text
- usable Timeline
- usable inspector
- toolbar
- tab behavior
- panel collapsing
- touch usability

---

# 28. TIMELINE VALIDATION

### CTI

```text
Click ruler
→ currentTime changes

Drag CTI
→ currentTime changes continuously

Change currentTime
→ CTI moves

Change currentTime
→ preview reflects time
```

### Frame navigation

```text
Left Arrow
→ previous frame

Right Arrow
→ next frame
```

### Keyframe navigation

```text
Previous Keyframe
→ nearest previous keyframe

Next Keyframe
→ nearest next keyframe
```

### Keyframe editing

Validate implemented capabilities:

- select
- move
- delete
- duplicate
- multi-select
- copy/paste
- snap

Do not call the Timeline functional if the CTI is decorative.

---

# 29. GRAPH EDITOR VALIDATION

Verify:

### Value Graph
Reflects actual property values.

### Speed Graph
Uses actual animation data to calculate rate of change.

### Synchronization

```text
Timeline change
→ Graph Editor updates
→ Property Keys updates
→ Inspector updates
```

And the reverse:

```text
Graph change
→ Timeline updates
→ Property Keys updates
→ Inspector updates
```

---

# 30. PROPERTY KEYS VALIDATION

Verify:

- selected layer properties appear
- keyframe times are correct
- values are correct
- selection synchronizes
- editing changes actual animation state
- Timeline updates
- Graph Editor updates

---

# 31. EFFECT VALIDATION

Test:

```text
Effect Browser
→ search
→ select
→ apply
→ effect appears
→ select effect
→ Effect Controls updates
```

Then:

```text
Change parameter
→ actual effect state changes
```

When animation exists:

```text
Animate parameter
→ keyframe appears
→ Timeline updates
→ Graph Editor updates
```

---

# 32. PANEL VALIDATION

Test:

- tabs
- resizing
- collapse
- expand
- maximize
- restore
- contextual visibility
- selection persistence
- responsive behavior

Opening one panel must not accidentally destroy unrelated panel state.

---

# 33. STATE SYNCHRONIZATION

Test at least two interfaces for every shared capability.

Example:

```text
Inspector
→ change Position
→ Timeline
→ Graph Editor
→ Property Keys
→ Cosmic Workspace
```

All should converge on the same underlying state.

If synchronization is not implemented:

```text
STATE SYNC: NOT YET IMPLEMENTED
```

Never fake synchronization visually.

---

# 34. UNDO / REDO

For state-changing operations:

```text
Make change
→ Undo
→ verify exact previous state

Redo
→ verify exact changed state
```

Apply to:

- properties
- keyframes
- effects
- masks
- compositing
- layer changes

Undo must restore underlying state, not only appearance.

---

# 35. REGRESSION VALIDATION

Before major replacement/refactoring:

```text
[ ] Cosmic workspace
[ ] Crimson workspace
[ ] Workspace switching
[ ] Nodes
[ ] Preview
[ ] Timeline
[ ] Properties
[ ] Effects
[ ] Effect Controls
[ ] Graph Editor
[ ] Keyframes
[ ] Responsive panels
[ ] AI controls
```

Expand this checklist as the project grows.

---

# 36. GIT VALIDATION

If Git is available:

Before major work:

```powershell
git status
```

After changes:

```powershell
git diff --stat
git diff
git status
```

Inspect for:

- accidental deletion
- unrelated changes
- duplicate systems
- debug code
- secrets
- unintended restructuring

---

# 37. BUILD / TEST VALIDATION

If project scripts exist, inspect them first.

Possible commands:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Only run commands that are actually defined by the project.

Do not install frameworks merely to satisfy this protocol.

---

# 38. PERFORMANCE SMOKE TEST

For major UI changes inspect:

- startup
- Timeline latency
- graph rendering
- animation smoothness
- DOM growth
- event listener duplication
- memory-heavy systems
- unnecessary animation loops

Pay particular attention to:

```text
setInterval
setTimeout
requestAnimationFrame
mousemove
scroll
resize
MutationObserver
```

Ensure listeners and animation loops are not accidentally duplicated.

---

# 39. VALIDATION SEVERITY

### P0
Application cannot load.

### P1
Core editing capability is broken.

### P2
Major interaction or synchronization problem.

### P3
Responsive/usability issue.

### P4
Minor visual/polish issue.

Do not proceed past a major milestone with an unresolved P0 or P1 affecting its core capability.

---

# 40. VALIDATION REPORT

After each major milestone record:

```text
FEATURE:
STATUS:

IMPLEMENTED:
-

VALIDATED:
-

TESTS PERFORMED:
-

TOOLS USED:
-

ERRORS FOUND:
-

ERRORS FIXED:
-

KNOWN LIMITATIONS:
-

BROWSER TEST:
PASS / FAIL / NOT AVAILABLE / NOT RUN

RESPONSIVE TEST:
PASS / PARTIAL / NOT RUN

REGRESSION TEST:
PASS / PARTIAL / NOT RUN

NEXT ACTION:
-
```

Never claim PASS when the corresponding test was not performed.

---

# 41. AUTONOMOUS VALIDATION LOOP

The complete development loop is:

```text
RESEARCH
↓
IMPLEMENT
↓
STATIC CHECK
↓
RUNTIME CHECK
↓
FUNCTIONAL TEST
↓
RESPONSIVE TEST
↓
REGRESSION TEST
↓
UI/UX REVIEW
↓
FIX
↓
RETEST
↓
DOCUMENT
↓
UPDATE AI LEARN
↓
UPDATE MASTER PLAN
↓
NEXT OBJECTIVE
```

Hermes should continue automatically.

---

# 42. KNOWLEDGE MAINTENANCE

Whenever meaningful knowledge is discovered:

1. Compare against existing AI Learn material.
2. Update existing material where appropriate.
3. Preserve previous findings.
4. Mark obsolete information.
5. Record uncertainty.
6. Record implementation implications.
7. Avoid duplicate documents.

Knowledge must become cumulative.

---

# 43. MASTER-PLAN ALIGNMENT

At the beginning and end of every major implementation cycle:

```text
Current State
↓
Master Plan
↓
Completed Work
↓
Missing Work
↓
Dependencies
↓
Next Action
```

Hermes must always know:

- completed work
- current work
- remaining work
- blocked work
- next action

---

# 44. ACTIVE FILE RULE

The active UI implementation remains:

`Crimson and Cosmic.html`

Temporary development files must not silently become competing sources of truth.

At the end of an implementation cycle, the latest validated UI must be reflected in the active file.

---

# 45. FINAL CONTINUATION COMMAND

When the user says:

> Continue.

interpret it as:

> Continue Cosmic_Nix UI/UX development from the current verified state. Inspect existing work and AI Learn material, identify the next logical objective, research missing knowledge, implement it in Crimson and Cosmic.html, validate it using the available tools and commands, fix discovered problems, refine the UI/UX, update knowledge and progress, and continue until a genuine blocker or consequential user decision is reached.

The default behavior is:

**DO THE NEXT LOGICAL WORK.**

Not:

**WAIT FOR ANOTHER PROMPT.**
