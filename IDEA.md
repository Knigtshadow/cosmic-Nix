# Project: AI Editorial Intelligence Studio

## Core Concept

Build a professional AI-powered editorial planning and video intelligence application based on the existing `AI_Moodboard_V5.1.html` prototype.

The existing HTML is the visual/conceptual foundation. Do not treat it as a finished application and do not simply reproduce its mock behavior.

The goal is to transform the prototype into a real application that understands video, scripts, dialogue, visual composition, story structure and editing decisions, then presents that understanding inside an interactive node-based editorial workspace.

The application should sit between raw creative material and professional video editing software.

The fundamental workflow is:

RAW MATERIAL → AI ANALYSIS → EDITORIAL UNDERSTANDING → VISUAL EDIT BLUEPRINT → HUMAN EDITORIAL CONTROL → ANIMATIC → NLE EXPORT

---

# 1. Product Identity

The application should feel like a professional creative workstation, not a generic AI chatbot or SaaS dashboard.

The existing visual language should be preserved and evolved:

- dark cinematic interface
- glass/translucent panels
- large infinite canvas
- floating controls
- professional typography
- subtle blue/purple AI accents
- node-based visual organization
- compact NLE-style timeline
- fullscreen animatic preview

The existing HTML calls the product "AI Editorial Storyboard & Animatic Studio" and "Editorial Studio / Vision AI Engine". These concepts should evolve into the final product identity.

---

# 2. What the Application Actually Does

The application is NOT primarily a video editor.

It is an AI editorial intelligence and planning environment.

It should understand:

- what happens in the footage
- what is being said
- what the story is about
- where important story beats occur
- which shots are useful
- which shots can work together
- where cuts should happen
- where B-roll can be inserted
- where transitions are appropriate
- where music should build or release
- where SFX should occur
- how pacing should change
- how color and visual treatment can support the story
- how the final edit could be structured

The user remains the final decision maker.

AI should recommend, explain and construct editable proposals rather than blindly taking over the edit.

---

# 3. Input Types

Support multiple project inputs:

### Script
- paste text
- TXT
- SRT
- screenplay formats

### Video
- MP4
- MOV
- common professional video formats

### Audio
- dialogue recordings
- voiceover
- music
- sound effects

### Visual references
- images
- reference videos
- moodboard assets

The system should eventually support multiple assets inside one project.

---

# 4. Video Analysis Pipeline

When video is uploaded, do not fake the analysis.

Create a real processing pipeline.

Use FFmpeg or equivalent media tooling for media inspection and frame extraction.

Analyze:

- duration
- resolution
- frame rate
- codecs
- audio tracks
- scene boundaries
- shot boundaries
- keyframes

Extract useful frames and associate them with exact timecodes.

---

# 5. Speech Intelligence

Use Whisper or an equivalent speech-to-text engine.

Produce structured transcript data containing:

- words
- sentences
- timestamps
- speakers when possible
- dialogue segments
- pauses
- important phrases

The transcript should remain linked to the actual media timecode.

Do not use fabricated timestamps.

---

# 6. Visual Intelligence

Analyze representative frames and shots.

Extract structured information such as:

- shot type
- framing
- camera angle
- camera movement
- subject
- number of subjects
- facial expressions where appropriate
- objects
- environment
- location
- lighting
- dominant colors
- contrast
- composition
- focus
- depth
- motion
- visual style
- cinematic characteristics

Every AI observation should be associated with a source frame/timecode and preferably a confidence value.

---

# 7. Editorial Intelligence Layer

This is the most important AI layer.

After media analysis, construct a structured project representation.

Understand:

### Story
- acts
- scenes
- beats
- hooks
- escalation
- climax
- payoff

### Editorial
- pacing
- shot duration
- shot relationships
- continuity
- visual rhythm
- dialogue emphasis
- B-roll opportunities
- cut points
- montage opportunities
- transitions

### Audio
- dialogue
- music
- SFX
- ambience
- J-cuts
- L-cuts
- impact points
- silence opportunities

### Visual treatment
- color grade
- lighting adjustments
- VFX opportunities
- motion graphics
- typography
- speed changes
- tracking opportunities

---

# 8. Structured Project Model

Do not allow the LLM to reason over the entire raw video blindly.

Build a structured internal project model.

Conceptually:

Project
 ├── Acts
 │    ├── Scenes
 │    │    ├── Beats
 │    │    │    ├── Shots
 │    │    │    ├── Dialogue
 │    │    │    ├── Music
 │    │    │    ├── SFX
 │    │    │    └── Editorial Recommendations
 │    │    └── ...
 │    └── ...
 └── Assets

Each shot should have structured metadata.

Example:

{
  "shot_id": "SHOT_023",
  "source_file": "camera_A.mov",
  "start": 74.24,
  "end": 78.04,
  "duration": 3.8,
  "shot_type": "medium_closeup",
  "camera_motion": "slow_push_in",
  "subject": "main_subject",
  "emotion": "tension",
  "lighting": "low_key",
  "dialogue": "...",
  "recommended_use": "dramatic_reveal",
  "confidence": 0.91
}

The exact schema can evolve, but the principle is essential:

AI reasoning should operate on structured evidence.

---

# 9. Node-Based Editorial Canvas

The existing canvas is the core interaction model.

Preserve and significantly improve it.

Nodes should represent meaningful editorial objects.

### Story nodes
- Act
- Scene
- Beat
- Hook
- Payoff

### Video nodes
- Shot
- B-roll
- Keyframe
- Reference

### Audio nodes
- Dialogue
- Voiceover
- Music
- SFX
- Ambience

### Editorial nodes
- Cut
- Transition
- Speed change
- Montage
- Match cut
- J-cut
- L-cut

### Treatment nodes
- Color grade
- VFX
- Motion graphics
- Typography
- Tracking

### AI nodes
- Recommendation
- Alternative
- Warning
- Analysis result

Nodes should be editable, movable, connectable and inspectable.

---

# 10. Semantic Connections

Connections should become more intelligent than simple visual cables.

A connection can represent:

- sequence order
- cause/effect
- audio relationship
- visual relationship
- transition
- editorial recommendation
- story relationship

The UI should make these relationships understandable without becoming visually cluttered.

---

# 11. AI Editorial Copilot

Add an AI assistant that operates on the current project.

Examples:

"Make this sequence more cinematic."

"Make the first 15 seconds stronger."

"Find better B-roll for this dialogue."

"Create a faster social-media version."

"Reduce the pacing in this section."

"Find all shots containing the main subject."

"Show me three possible openings."

"Make this feel more tense."

"Find continuity problems."

"Suggest where music should change."

The AI should modify or propose changes to the visual editorial graph rather than simply returning paragraphs of text.

---

# 12. AI Recommendations Must Be Editable

Every AI suggestion should become an editable object.

For example:

AI Recommendation:

SHOT 07 → SHOT 12

Reason:
Shot 12 creates stronger visual continuity and maintains subject direction.

Actions:

[Accept] [Reject] [Alternative]

The editor must remain in control.

---

# 13. Multiple Edit Versions

Allow the AI to generate alternative editorial structures.

For example:

Version A:
"Cinematic"

Version B:
"Fast Social"

Version C:
"Dialogue Driven"

Version D:
"High Energy"

These should be separate editable arrangements of the same project data.

Do not duplicate the original media unnecessarily.

---

# 14. Animatic

The existing animatic player should evolve into a real editorial preview.

It should use:

- actual frames
- actual timestamps
- dialogue
- music
- SFX where available
- transitions
- pacing
- aspect ratio
- captions

The user should be able to preview the proposed edit before exporting.

---

# 15. Timeline

Keep the timeline secondary to the canvas.

The canvas represents creative/editorial thinking.

The timeline represents execution.

The two must remain synchronized.

Changing node order should update the timeline.

Changing timeline order should update the editorial graph where appropriate.

---

# 16. Aspect Ratios

Support:

- 16:9
- 9:16
- 1:1
- potentially custom dimensions

The AI should be able to make composition recommendations based on the target format.

For example:

A shot that works in 16:9 may require a different crop or alternate source shot for 9:16.

---

# 17. NLE Export

The current HTML contains placeholder FCPXML and EDL buttons.

Replace the mock behavior with real exporters.

Support, where technically practical:

- FCPXML
- EDL
- XML/other Premiere-compatible interchange
- structured JSON
- shot list CSV

The exported sequence should contain real source references and timecodes.

---

# 18. AI Provider Architecture

Do not hard-code one AI provider.

Create an AI provider abstraction.

Example:

AI Provider
 ├── Local LM Studio/Bionic
 ├── Google Gemini
 └── Future providers

The user should be able to choose which model performs which task.

For example:

Vision analysis → vision-capable model

Reasoning → local Qwen or other reasoning model

Transcription → Whisper

Image generation → selected image provider

The architecture must allow these components to operate independently.

---

# 19. Local-First Architecture

The application should support local AI as a first-class workflow.

Prefer a design where:

- video processing can occur locally
- FFmpeg runs locally
- Whisper can run locally
- project metadata can remain local
- LM Studio/Bionic can serve local LLMs
- cloud APIs are optional

Never assume that every project should upload raw footage to a cloud service.

---

# 20. Project Persistence

The prototype currently keeps everything in browser memory.

Replace that with a real project system.

Projects should save:

- project metadata
- source assets
- transcript
- analysis results
- node graph
- connections
- timeline
- AI recommendations
- versions
- user edits
- settings

The project should be recoverable after restarting the application.

---

# 21. UI Principle

Do not turn the interface into a collection of dashboards.

The main experience should remain:

LEFT:
Inputs / AI controls / project tools

CENTER:
Infinite intelligent editorial canvas

BOTTOM:
Timeline / sequence

TOP:
Contextual actions

RIGHT:
Inspector / AI reasoning / selected-node properties

The center canvas is the primary workspace.

---

# 22. Important Engineering Principle

The existing HTML is a prototype, not the production architecture.

Do not simply expand the single HTML file indefinitely.

Separate the application into proper modules.

Conceptually:

frontend
 ├── canvas
 ├── nodes
 ├── timeline
 ├── inspector
 ├── player
 ├── project UI
 └── AI UI

backend
 ├── media ingestion
 ├── FFmpeg
 ├── transcription
 ├── frame extraction
 ├── vision analysis
 ├── editorial reasoning
 ├── project persistence
 └── exporters

AI
 ├── provider abstraction
 ├── local model adapter
 ├── Gemini adapter
 ├── structured analysis
 └── editorial reasoning

Do not create fake AI behavior to make the UI appear functional.

Every feature should either be genuinely implemented or clearly marked as unavailable.

---

# 23. Product Philosophy

The application should not try to replace the editor.

It should give the editor something closer to an intelligent second brain.

The AI handles:

- searching
- organizing
- analyzing
- comparing
- detecting
- recommending
- structuring

The human handles:

- taste
- intent
- creative direction
- final decisions

The goal is to reduce the mechanical work between "I have footage" and "I know how I want to edit this."

---

# 24. Final Product Loop

The finished experience should feel like:

1. Create project.
2. Import script and/or footage.
3. AI ingests the media.
4. AI transcribes dialogue.
5. AI detects scenes and shots.
6. AI extracts keyframes.
7. AI understands story and visual structure.
8. AI constructs an editorial graph.
9. AI proposes an initial edit blueprint.
10. Editor reviews the blueprint.
11. Editor rearranges/edits nodes.
12. AI responds to the editor's changes.
13. Generate alternative versions.
14. Preview as animatic.
15. Refine.
16. Export to professional editing software.

The central idea is:

**Don't build another timeline editor. Build the intelligent editorial layer that sits above the timeline.**
