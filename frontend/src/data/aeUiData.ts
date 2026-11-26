/* ═══════════════════════════════════════════════════════════════════════
   After Effects 2026 UI data — menus, tools, panels, effects, presets,
   preferences. Mirrors the installed application's interface so the Noir
   editor can expose the same capabilities in its own design language.
   ═══════════════════════════════════════════════════════════════════════ */

export interface MenuItem {
  label: string;
  shortcut?: string;
  action?: string;
  divider?: boolean;
  submenu?: string[];
}

export const AE_MENUS: Record<string, MenuItem[]> = {
  File: [
    { label: 'New', submenu: ['New Project', 'New Composition…', 'New Folder', 'New Solid…', 'New Text Layer'] },
    { label: 'Open Project…', shortcut: 'Ctrl+O' },
    { label: 'Open Recent', submenu: ['Deep Space Sequence.aep', 'Orbital Telemetry.aep', 'Nebula Study.aep'] },
    { divider: true, label: '' },
    { label: 'Save', shortcut: 'Ctrl+S' },
    { label: 'Save As…', shortcut: 'Ctrl+Shift+S' },
    { label: 'Save a Copy…' },
    { label: 'Increment and Save' },
    { divider: true, label: '' },
    { label: 'Import', submenu: ['File…  Ctrl+I', 'Multiple Files…', 'Recent Footage', 'Placeholder…'] },
    { label: 'Export', submenu: ['Add to Render Queue  Ctrl+M', 'Export This Frame', 'Animation Preset…'] },
    { divider: true, label: '' },
    { label: 'Project Settings…', shortcut: 'Ctrl+Alt+Shift+P' },
    { label: 'Exit', shortcut: 'Ctrl+Q' },
  ],
  Edit: [
    { label: 'Undo', shortcut: 'Ctrl+Z' },
    { label: 'Redo', shortcut: 'Ctrl+Shift+Z' },
    { divider: true, label: '' },
    { label: 'Cut', shortcut: 'Ctrl+X' },
    { label: 'Copy', shortcut: 'Ctrl+C' },
    { label: 'Paste', shortcut: 'Ctrl+V' },
    { label: 'Clear', shortcut: 'Delete' },
    { divider: true, label: '' },
    { label: 'Duplicate', shortcut: 'Ctrl+D' },
    { label: 'Split Layer', shortcut: 'Ctrl+Shift+D' },
    { label: 'Lift', shortcut: 'Ctrl+B' },
    { label: 'Extract', shortcut: 'Ctrl+Alt+B' },
    { divider: true, label: '' },
    { label: 'Preferences', submenu: ['General…', 'Previews…', 'Display…', 'Import…', 'Output…', 'Grids & Guides…', 'Appearance…', 'Labels…', 'Media & Disk Cache…', 'Memory & Performance…', 'Video Preview…', 'Video…', 'Audio…', 'Auto-Save…', '3D…', 'Type…', 'Scripting & Expressions…', 'Notifications…', 'Composition…', 'Project…', 'Export…', 'Startup & Repair…', 'Disk…'] },
  ],
  Composition: [
    { label: 'New Composition…', shortcut: 'Ctrl+N' },
    { label: 'Composition Settings…', shortcut: 'Ctrl+K' },
    { divider: true, label: '' },
    { label: 'Set Current Time…', shortcut: 'Ctrl+G' },
    { label: 'Go to Beginning', shortcut: 'Home' },
    { label: 'Go to End', shortcut: 'End' },
    { divider: true, label: '' },
    { label: 'Save RAM Preview…' },
    { label: 'Preview', submenu: ['RAM Preview  (0)', 'Wireframe Preview', 'Motion w/ Trails', 'Manual Time Preview'] },
  ],
  Layer: [
    { label: 'New', submenu: ['Text  Ctrl+Alt+Shift+T', 'Solid…', 'Shape Layer', 'Null Object', 'Adjustment Layer', 'Camera…', 'Light…'] },
    { divider: true, label: '' },
    { label: 'Layer Settings…' },
    { label: 'Open Source Layer' },
    { label: 'Reveal Layer in Project' },
    { divider: true, label: '' },
    { label: 'Transform', submenu: ['Position', 'Scale', 'Rotation', 'Opacity'] },
    { label: 'Lock', shortcut: 'Ctrl+L' },
    { label: 'Bring Layer to Front', shortcut: 'Ctrl+Shift+]' },
    { label: 'Send Layer to Back', shortcut: 'Ctrl+Shift+[' },
  ],
  Effect: [
    { label: 'Effect Controls', shortcut: 'F3' },
    { label: 'AE Plugins & Hub' },
    { divider: true, label: '' },
    { label: 'AI & Matte', submenu: ['Roto Brush / AI Isolate Background', 'AI Background Remover', 'Object Matte'] },
    { label: 'Animation Presets', submenu: ['Browse Presets…', 'Recent Presets', 'Apply "Fade In"', 'Apply "Fade Out"'] },
    { divider: true, label: '' },
    { label: 'Distort', submenu: ['Bezier Warp', 'Bulge', 'Corner Pin', 'Liquify', 'Mesh Warp', 'Wave Warp', 'Spherize'] },
    { label: 'Blur & Sharpen', submenu: ['Gaussian Blur', 'Directional Blur', 'Radial Blur', 'Sharpen', 'Unsharp Mask'] },
    { label: 'Color Correction', submenu: ['Lumetri Color', 'Levels', 'Curves', 'Hue/Saturation', 'Color Balance', 'Brightness & Contrast', 'Tint', 'Black & White'] },
    { label: 'Keying', submenu: ['Keylight 1.2', 'Ultra Key', 'Chroma Key', 'Luma Key', 'Linear Color Key', 'Extract'] },
    { label: 'Stylize', submenu: ['Glow', 'Deep Glow', 'Drop Shadow', 'Chromatic Aberration', 'Find Edges', 'Mosaic', 'Posterize', 'Threshold'] },
    { label: 'Time', submenu: ['Echo', 'Posterize Time', 'Timewarp', 'Time Displacement'] },
  ],
  Animation: [
    { label: 'Add Position Keyframe', shortcut: 'P' },
    { label: 'Add Scale Keyframe', shortcut: 'S' },
    { label: 'Add Rotation Keyframe', shortcut: 'R' },
    { label: 'Add Opacity Keyframe', shortcut: 'O' },
    { divider: true, label: '' },
    { label: 'Toggle Hold Keyframe', shortcut: 'Ctrl+Alt+H' },
    { label: 'Keyframe Interpolation…', shortcut: 'Ctrl+Alt+K' },
    { label: 'Keyframe Velocity…' },
    { divider: true, label: '' },
    { label: 'Browse Graph Editor' },
    { label: 'Motion Sketch…' },
    { label: 'Smooth Motion…' },
    { label: 'Wiggle…' },
  ],
  View: [
    { label: 'Zoom In', shortcut: '+' },
    { label: 'Zoom Out', shortcut: '-' },
    { label: 'Fit to Window' },
    { divider: true, label: '' },
    { label: 'Show Rulers', shortcut: 'Ctrl+R' },
    { label: 'Show Guides', shortcut: 'Ctrl+;' },
    { label: 'Show Grid', shortcut: 'Ctrl+\'' },
    { label: 'Snap to Grid' },
    { divider: true, label: '' },
    { label: 'Safe Margins', submenu: ['Title Safe', 'Action Safe'] },
  ],
  Window: [
    { label: 'Workspace', submenu: ['Animation', 'Effects', 'Paint', 'Text & Title', 'Color & Finish', 'Reset to Saved Layout'] },
    { divider: true, label: '' },
    { label: 'Project', shortcut: 'Ctrl+1' },
    { label: 'Media Browser' },
    { label: 'Flowchart', shortcut: 'Tab' },
    { label: 'Libraries' },
    { label: 'Essential Graphics' },
    { divider: true, label: '' },
    { label: 'Composition', shortcut: 'Ctrl+2' },
    { label: 'Timeline', shortcut: 'Ctrl+3' },
    { label: 'Properties' },
    { label: 'Effects & Presets' },
    { label: 'AE Plugins & Hub' },
    { label: 'Effect Controls', shortcut: 'F3' },
    { label: 'AI Agent' },
    { label: 'Lumetri Scopes' },
    { divider: true, label: '' },
    { label: 'Tracker' },
    { label: 'Content-Aware Fill' },
    { label: 'Mask Interpolation' },
    { divider: true, label: '' },
    { label: 'Character', shortcut: 'Ctrl+6' },
    { label: 'Paragraph' },
    { label: 'Align' },
    { divider: true, label: '' },
    { label: 'Preview' },
    { label: 'Audio', shortcut: 'Ctrl+4' },
    { label: 'Motion Sketch' },
    { label: 'Physics & Simulation' },
    { label: 'Smoother' },
    { label: 'Wiggler' },
    { label: 'Expressions & Scripting' },
    { divider: true, label: '' },
    { label: 'Paint' },
    { label: 'Brushes' },
    { divider: true, label: '' },
    { label: 'Info' },
    { label: 'Metadata' },
    { label: 'Graph Editor', shortcut: 'Shift+F3' },
    { label: 'Render Queue', shortcut: 'Ctrl+M' },
  ],
  Help: [
    { label: 'About CosmicNEX' },
    { label: 'Keyboard Shortcuts' },
    { label: 'Documentation' },
    { label: 'After Effects Integration' },
  ],
};

/* Tool strip — all 12 active AE tools mapped directly to live store ToolMode. */
export interface ToolDef { id: string; label: string; shortcut: string; icon: string; storeId: string; group?: string; }
export const AE_TOOLS: ToolDef[] = [
  { id: 'select', label: 'Selection Tool', shortcut: 'V', icon: '↖', storeId: 'select' },
  { id: 'hand', label: 'Hand Tool', shortcut: 'H', icon: '✋', storeId: 'hand' },
  { id: 'zoom', label: 'Zoom Tool', shortcut: 'Z', icon: '⌕', storeId: 'zoom' },
  { id: 'rotation', label: 'Rotate Tool', shortcut: 'R', icon: '↻', storeId: 'rotate' },
  { id: 'panbehind', label: 'Pan Behind (Anchor Point)', shortcut: 'Y', icon: '⌖', storeId: 'anchor' },
  { id: 'mask', label: 'Shape / Mask', shortcut: 'Q', icon: '⬡', storeId: 'shape' },
  { id: 'pen', label: 'Pen / Mask Feather', shortcut: 'G', icon: '✒', storeId: 'pen' },
  { id: 'type', label: 'Text Tool', shortcut: 'T', icon: 'T', storeId: 'text' },
  { id: 'razor', label: 'Split Layer (Razor)', shortcut: 'Ctrl+Shift+D', icon: '✂', storeId: 'razor' },
  { id: 'paint', label: 'Paint (Brush / Clone / Eraser)', shortcut: 'B', icon: '🖌', storeId: 'paint' },
  { id: 'puppet', label: 'Puppet Position Pin', shortcut: 'Ctrl+P', icon: '✜', storeId: 'puppet' },
  { id: 'roto', label: 'Object Matte (Roto Brush)', shortcut: 'Alt+W', icon: '◐', storeId: 'roto' },
];

/* Effect categories — EXACT names extracted from the installed AE 2026
   aelib.dll effect manifest (mCategory). Counts in parentheses are the number
   of effects discovered in each category. */
export const AE_EFFECT_CATEGORIES: Record<string, string[]> = {
  '3D Channel': ['3D Channel Extract', 'Depth of Field', 'Depth Matte', 'Fog 3D', 'ID Matte'],
  'Adjust': ['Brightness & Contrast', 'Curves', 'Exposure', 'Gamma & Gain', 'Hue/Saturation', 'Levels', 'Photo Filter', 'Tritone'],
  'Audio': ['Backwards', 'Bass & Treble', 'Delay', 'Flange & Chorus', 'High-Pass/Low-Pass', 'Modulator', 'Parametric EQ', 'Reverb', 'Stereo Mixer', 'Tone'],
  'Blur & Sharpen': ['Bilateral Blur', 'Camera Lens Blur', 'Channel Blur', 'Directional Blur', 'Fast Box Blur', 'Gaussian Blur', 'Radial Blur', 'Sharpen', 'Smart Blur', 'Unsharp Mask'],
  'Channel': ['Arithmetic', 'Channel Combiner', 'Invert', 'Minimum/Maximum', 'Remove Color Matting', 'Set Channels', 'Set Matte', 'Shift Channels'],
  'Color Correction': ['Brightness & Contrast', 'CC Radial Blur', 'Color Balance', 'Color Stabilizer', 'Curves', 'Exposure', 'Hue/Saturation', 'Levels', 'Lumetri Color', 'Photo Filter', 'Three-Way Color Corrector', 'Tritone', 'Video Limiter'],
  'Color Styles': ['Color Link', 'Color Neutralize', 'Color Tone', 'Change Color', 'Change to Color', 'Convert to Color'],
  'Distort': ['Bezier Warp', 'Bulge', 'Corner Pin', 'Displacement Map', 'Liquify', 'Magnify', 'Mesh Warp', 'Mirror', 'Optics Compensation', 'Polar Coordinates', 'Puppet', 'Reshape', 'Ripple', 'Spherize', 'Transform', 'Turbulent Displace', 'Twirl', 'Wave Warp'],
  'Expression Controls': ['Angle Control', 'Checkbox Control', 'Color Control', 'Layer Control', 'Point Control', 'Slider Control', '3D Point Control'],
  'Generate': ['Aurora', 'Cell Pattern', 'Checkerboard', 'Ellipse', 'Fill', 'Fractal', 'Gradient', 'Grid', 'Lens Flare', 'Ramp', 'Scribble', 'Stroke', 'Vegas'],
  'Immersive Video': ['VR Chromatic Aberrations', 'VR Color Gradient', 'VR Contrast', 'VR Digital Glitch', 'VR Denoise', 'VR Fog', 'VR Glow', 'VR Blur', 'VR Rotate Sphere', 'VR Sharpen', 'VR View', 'VR Vignette'],
  'Keying': ['Advanced Spill Suppressor', 'Color Difference Key', 'Color Key', 'Color Range', 'Difference Matte', 'Extract', 'Inner/Outer Key', 'Keylight', 'Linear Color Key', 'Luma Key', 'Spill Suppressor', 'Unmult'],
  'Matte': ['Matte Choker', 'Simple Choker', 'Garbage Matte', 'Track Matte'],
  'Noise & Grain': ['Add Grain', 'Dust & Scratches', 'Fractal Noise', 'Match Grain', 'Median', 'Noise', 'Noise HLS', 'Remove Grain'],
  'Paint': ['Paint Bucket', 'Vector Paint'],
  'Perspective': ['3D Axis', 'Advanced 3D Track', 'Bezier Warp', 'Corner Pin', 'Projector', 'Vanishing Point'],
  'Photoshop Layer Effects': ['Drop Shadow', 'Inner Shadow', 'Outer Glow', 'Inner Glow', 'Bevel and Emboss', 'Satin'],
  'Simulation': ['Ballistic', 'Blast', 'Bubbles', 'Caustics', 'Card Dance', 'Foam', 'Particle Playground', 'Shatter', 'Wave World'],
  'Stylize': ['Brush Strokes', 'Color Emboss', 'Composite', 'Find Edges', 'Glow', 'Mosaic', 'Motion Tile', 'Posterize', 'Repeater', 'Roughen Edges', 'Scatter', 'Strobe Light', 'Texturize'],
  'Text': ['Basic Text', 'Numbers', 'Path Text', 'Timecode'],
  'Time': ['Echo', 'Pixel Motion Blur', 'Posterize Time', 'Time Difference', 'Time Displacement', 'Timewarp'],
  'Track & Stabilize': ['Apply Motion Source', 'Match Property', 'Motion Tracker / Stabilizer', 'Warp Stabilizer VFX'],
  'Transform': ['Transform', 'Transform 3D', 'Corner Pin', 'Crop', 'Flip', 'Position', 'Rotate', 'Scale'],
  'Transition': ['Block Dissolve', 'Card Wipe', 'Gradient Wipe', 'Iris Wipe', 'Linear Wipe', 'Radial Wipe', 'Venetian Blinds', 'Wipe'],
  'Utility': ['Cineon Converter', 'Color Profile Converter', 'Convert to Log', 'Adjustment', 'Solid Fill'],
  'Animation Presets': ['Fade In', 'Fade Out', 'Fade In & Out', 'Bounce', 'Scale In', 'Blur In', 'Slide In', '3D Flip', 'Camera Shake', 'Pulsing', 'Wiggle - position', 'Random Colors', 'Autoscroll - horizontal', 'Dissolve - blobs', 'Inky Dissolve'],
};

/* Preferences categories — EXACT names extracted from AE 2026 MenuID 0160
   (Edit ▸ Preferences). */
export const AE_PREF_CATEGORIES = [
  'General', 'Previews', 'Display', 'Import', 'Output', 'Grids & Guides',
  'Appearance', 'Labels', 'Media & Disk Cache', 'Memory & Performance',
  'Video Preview', 'Video', 'Audio', 'Audio Hardware', 'Audio Output Mapping',
  'Auto-Save', '3D', 'Type', 'Scripting & Expressions', 'Notifications',
  'Composition', 'Project', 'Export', 'Startup & Repair', 'New Project', 'Disk',
];

/* Animation preset folders discovered in AE 2026 Presets/ (with .ffx counts). */
export const AE_PRESET_FOLDERS: Array<{ name: string; count: number; examples: string[] }> = [
  { name: 'Adobe Express', count: 27, examples: ['Title Animation', 'Lower Third', 'Kinetic Text'] },
  { name: 'Backgrounds', count: 24, examples: ['Bokeh', 'Gradient Loop', 'Particles'] },
  { name: 'Behaviors', count: 27, examples: ['Wiggle - position.ffx', 'Autoscroll - horizontal.ffx', 'Random Colors.ffx'] },
  { name: 'Image - Creative', count: 30, examples: ['Sketch', 'Halftone', 'Posterize Time'] },
  { name: 'Image - Special Effects', count: 8, examples: ['Light Sweep', 'Camera Shake'] },
  { name: 'Image - Utilities', count: 14, examples: ['Fit to Comp', 'Grow/Shrink Bounds'] },
  { name: 'Legacy', count: 65, examples: ['Basic 3D', 'Zap'] },
  { name: 'Shapes', count: 58, examples: ['Shape Exit', 'Stroke Growth', 'Bounce Shape'] },
  { name: 'Sound Effects', count: 6, examples: ['Whoosh', 'Impact', 'Click'] },
  { name: 'Synthetics', count: 11, examples: ['Synthetic Video', 'Color Bars'] },
  { name: 'Text', count: 301, examples: ['3D Text', 'Animate In', 'Animate Out', 'Blurs', 'Number Counters', 'Tracking'] },
  { name: 'Transitions - Dissolves', count: 16, examples: ['Dissolve - blobs.ffx', 'Fade - dip to black.ffx', 'Inky Dissolve.ffx'] },
  { name: 'Transitions - Movement', count: 18, examples: ['Push', 'Slide', 'Spin'] },
  { name: 'Transitions - Wipes', count: 17, examples: ['Iris Wipe', 'Radial Wipe', 'Venetian Blinds'] },
];

/* Dockable panel names — recovered from AfterFXLib.dll KB/S sections and
   the core .aex palettes in Support Files/Required/. */
export const AE_PANELS = [
  'Project', 'Composition', 'Timeline', 'Effect Controls', 'Effects & Presets',
  'Properties', 'Layer', 'Character', 'Paragraph', 'Align', 'Info', 'Preview',
  'Audio', 'Time', 'Tracker', 'Paint', 'Brush', 'Motion Sketch', 'Graph Editor',
  'Flowchart', 'Footage', 'Render Queue', 'Metadata', 'Media Browser', 'Library',
  'Expressions and Scripting', 'Tool',
];

/* Workspaces from After Effects. */
export const AE_WORKSPACES = ['Animation', 'Effects', 'Paint', 'Text & Title', 'Color & Finish', 'All Panels'];
