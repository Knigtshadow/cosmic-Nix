import React, { useState } from 'react';
import { AE_PREF_CATEGORIES } from '@/data/aeUiData';
import { applyStoredPreferences } from '@/applyPreferences';
import { useStudioStore } from '@/store/useStudioStore';
import HorizontalBarrelWheelPicker from './ui/HorizontalBarrelWheelPicker';

/* ═══════════════════════════════════════════════════════════════════════
   Preferences — every After Effects 2026 settings category, rendered in
   the Noir design language. Category names are the exact AE 2026 names
   recovered from MenuID 0160 (Edit ▸ Preferences).
   ═══════════════════════════════════════════════════════════════════════ */

interface PrefField {
  key: string;
  label: string;
  kind: 'toggle' | 'select' | 'number' | 'text';
  options?: string[];
  default: string | boolean;
  hint?: string;
}

const toggle = (key: string, label: string, def: boolean, hint?: string): PrefField => ({ key, label, kind: 'toggle', default: def, hint });
const select = (key: string, label: string, options: string[], def: string, hint?: string): PrefField => ({ key, label, kind: 'select', options, default: def, hint });
const num = (key: string, label: string, def: string, hint?: string): PrefField => ({ key, label, kind: 'number', default: def, hint });

const FIELDS: Record<string, PrefField[]> = {
  General: [
    select('uiScale', 'User Interface Scale', ['100%', '125%', '150%', '200%'], '100%', 'Windows only — apply next restart'),
    num('undoLevels', 'Levels of Undo', '32'),
    toggle('welcome', 'Show Welcome Screen', false),
    toggle('toolTips', 'Show Tool Tips', true),
    toggle('confirmDelete', 'Confirm Delete of Layers', false),
    select('workspace', 'Startup Workspace', ['Animation', 'Effects', 'Paint', 'Text & Title', 'Color & Finish'], 'Animation'),
  ],
  Previews: [
    toggle('ramPreview', 'RAM Preview — Use Disk Cache', true),
    select('previewResolution', 'Preview Resolution', ['Full', 'Half', 'Third', 'Quarter'], 'Half'),
    select('fastPreview', 'Fast Previews', ['Off', 'Adaptive Resolution', 'Wireframe', 'Draft'], 'Adaptive Resolution'),
    toggle('motionBlurPreview', 'Motion Blur in Preview', false),
    select('colorManagement', 'Preview Color Management', ['Use Display Color Management', 'Simulate Output'], 'Use Display Color Management'),
  ],
  Display: [
    toggle('gpuCompositing', 'Use GPU Accelerated Compositing', true),
    select('bitDepth', 'Project Color Depth', ['8 bits', '16 bits', '32 bits'], '16 bits'),
    toggle('pixelAspect', 'Show Pixel Aspect Correction', false),
    toggle('guides', 'Show Guides', true),
    toggle('rulers', 'Show Rulers', false),
  ],
  Import: [
    toggle('sequence', 'Import as Sequence', false),
    toggle('linearize', 'Linearize Working Space', true),
    select('interpret', 'Interpret Footage', ['Automatic', 'Ask', 'Preserve'], 'Automatic'),
    toggle('autoReload', 'Auto-Reload Changed Footage', true),
  ],
  Output: [
    select('defaultBitDepth', 'Default Output Bit Depth', ['8 bits', '16 bits', '32 bits'], '8 bits'),
    select('outputFormat', 'Default Output Format', ['H.264', 'QuickTime', 'Image Sequence', 'Lossless'], 'H.264'),
    toggle('audioOutput', 'Include Audio Output', true),
    toggle('colorSpaceTag', 'Embed Color Space Tag', true),
  ],
  'Grids & Guides': [
    select('gridColor', 'Grid Color', ['Light Gray', 'Dark Gray', 'Purple', 'Cyan'], 'Purple'),
    num('gridSpacing', 'Grid Spacing (px)', '80'),
    toggle('snapToGrid', 'Snap to Grid', false),
    toggle('snapToGuides', 'Snap to Guides', true),
    toggle('lockGuides', 'Lock Guides', false),
  ],
  Appearance: [
    select('theme', 'Theme', ['Noir (Dark)', 'Dark', 'Medium Dark', 'Light'], 'Noir (Dark)'),
    select('accent', 'Accent Color', ['Violet', 'Cyan', 'Orange'], 'Violet'),
    select('brightness', 'Brightness', ['-20%', '-10%', '0%', '+10%', '+20%'], '0%'),
    toggle('useLabelColors', 'Use Label Colors', true),
    toggle('graphEditorAuto', 'Auto-Open Graph Editor', false),
  ],
  Labels: [
    select('labelSet', 'Label Set', ['After Effects Default', 'CosmicNEX'], 'After Effects Default'),
    toggle('labelNames', 'Show Label Names', false),
  ],
  'Media & Disk Cache': [
    toggle('diskCache', 'Enable Disk Cache', true),
    num('cacheSize', 'Maximum Disk Cache Size (GB)', '20'),
    select('cacheFolder', 'Cache Folder', ['Default (AppData)', 'Custom…'], 'Default (AppData)'),
    toggle('conform', 'Conform Audio When Imported', true),
  ],
  'Memory & Performance': [
    select('ramReserve', 'RAM Reserved for Other Apps', ['2 GB', '4 GB', '6 GB', '8 GB', '12 GB'], '4 GB'),
    toggle('multiFrame', 'Multi-Frame Rendering', true),
    num('mfrCores', 'CPU Cores for MFR', 'Auto'),
    toggle('gpuEffects', 'GPU Acceleration for Effects', true),
    select('threads', 'Render Threads', ['Auto', '1', '2', '4', '8', '16'], 'Auto'),
    select('priority', 'Process Priority', ['Normal', 'Above Normal', 'High'], 'Normal'),
  ],
  'Video Preview': [
    select('previewDevice', 'Preview Device', ['Desktop Only', 'GPU Accelerated', 'Hardware SDI'], 'GPU Accelerated'),
    select('previewMode', 'Preview Mode', ['Standard', 'High Quality', 'Draft'], 'High Quality'),
    toggle('mercury', 'Mercury GPU Acceleration', true),
  ],
  Video: [
    select('previewScale', 'Video Preview Scale', ['Fit', '100%', '50%', '25%'], 'Fit'),
    toggle('displayColorManagement', 'Display Color Management', true),
    select('workingSpace', 'Working Color Space', ['sRGB IEC61966-2.1', 'Rec.709', 'Display P3', 'ACEScct'], 'Rec.709'),
  ],
  Audio: [
    toggle('audioPreview', 'Enable Audio in Preview', true),
    select('audioSampleRate', 'Sample Rate', ['44.1 kHz', '48 kHz', '96 kHz'], '48 kHz'),
    num('audioLevels', 'Audio Waveform Height', '1.0'),
    toggle('muteOthers', 'Solo Mutes Other Tracks', false),
  ],
  'Audio Hardware': [
    select('audioDevice', 'Output Device', ['System Default', 'Speakers', 'Headphones'], 'System Default'),
    select('bufferSize', 'Buffer Size', ['128', '256', '512', '1024'], '512'),
    toggle('audioHardware', 'Enable Audio Hardware', true),
  ],
  'Audio Output Mapping': [
    select('leftChannel', 'Left Channel Maps To', ['Output 1', 'Output 3', 'Output 5'], 'Output 1'),
    select('rightChannel', 'Right Channel Maps To', ['Output 2', 'Output 4', 'Output 6'], 'Output 2'),
  ],
  'Auto-Save': [
    toggle('autoSave', 'Automatically Save Projects', true),
    select('autoSaveInterval', 'Save Every', ['Off', '5 minutes', '10 minutes', '20 minutes', '30 minutes', '1 hour'], '10 minutes'),
    num('maxVersions', 'Maximum Project Versions', '5'),
  ],
  '3D': [
    toggle('3dGizmo', 'Show 3D Gizmos', true),
    select('rendering', '3D Renderer', ['Mercury 3D', 'Cinema 4D', 'Ray-traced 3D'], 'Mercury 3D'),
    select('gridSize', '3D Grid Size', ['Small', 'Medium', 'Large'], 'Medium'),
  ],
  Type: [
    select('font', 'Default Font', ['Inter', 'Arial', 'Helvetica Neue', 'Roboto'], 'Inter'),
    num('defaultSize', 'Default Font Size (px)', '48'),
    toggle('fauxBold', 'Enable Faux Bold', false),
    toggle('missingFonts', 'Show Missing Fonts Dialog', true),
  ],
  'Scripting & Expressions': [
    toggle('scripting', 'Enable Scripting', true),
    toggle('expressions', 'Enable Expressions', true),
    toggle('allowScriptFile', 'Allow Scripts to Write Files', false),
    select('jsxEngine', 'ExtendScript Engine', ['ExtendScript (ES3)', 'Modern JS'], 'ExtendScript (ES3)'),
  ],
  Notifications: [
    toggle('notifications', 'Enable Notifications', true),
    toggle('renderComplete', 'Notify When Render Completes', true),
    toggle('autoSaveNotify', 'Notify on Auto-Save', false),
    toggle('errorsOnly', 'Errors Only', false),
  ],
  Composition: [
    select('bgColor', 'Composition Background', ['Black', 'Dark Gray', 'Transparent', 'Custom…'], 'Black'),
    select('quality', 'Default Layer Quality', ['Best', 'Draft', 'Wireframe'], 'Best'),
    toggle('missingEffects', 'Show Missing Effects Warning', true),
  ],
  Project: [
    select('projectColorSpace', 'Project Color Space', ['Rec.709', 'sRGB', 'ACEScct', 'Display P3'], 'Rec.709'),
    select('timecode', 'Timecode Base', ['30 fps', '25 fps', '24 fps', '60 fps'], '30 fps'),
    toggle('saveThumbnails', 'Save Project Thumbnails', true),
  ],
  Export: [
    select('defaultPreset', 'Default Output Preset', ['H.264 — Match Source', 'Lossless', 'ProRes 422 HQ', 'QuickTime'], 'H.264 — Match Source'),
    toggle('includeAudio', 'Include Audio', true),
    toggle('openInExplorer', 'Open Output Folder When Done', true),
  ],
  'Startup & Repair': [
    toggle('safeMode', 'Start in Safe Mode', false),
    toggle('resetPrefs', 'Reset Preferences on Next Launch', false),
    toggle('crashReport', 'Send Crash Reports', true),
  ],
  'New Project': [
    select('newProjectPreset', 'New Project Preset', ['Default', 'Broadcast HD', 'Cinema 4K', 'Vertical 9:16'], 'Default'),
    toggle('createComp', 'Create Composition Automatically', true),
  ],
  Disk: [
    num('scratchDisk', 'Scratch Disk Size (GB)', '50'),
    select('scratchFolder', 'Scratch Disk Folder', ['Default (AppData)', 'Custom…'], 'Default (AppData)'),
    toggle('cleanupCache', 'Clean Cache on Exit', false),
  ],
};

const LS_KEY = 'cosmicnex.preferences.v1';

const AePreferences: React.FC<{ onClose: () => void; initialCategory?: string }> = ({ onClose, initialCategory }) => {
  const [category, setCategory] = useState(initialCategory || AE_PREF_CATEGORIES[0]);
  const [values, setValues] = useState<Record<string, string | boolean>>(() => {
    const v: Record<string, string | boolean> = {};
    for (const fields of Object.values(FIELDS)) for (const f of fields) v[f.key] = f.default;
    try {
      const saved = localStorage.getItem(LS_KEY);
      if (saved) Object.assign(v, JSON.parse(saved));
    } catch { /* ignore */ }
    return v;
  });
  const fields = FIELDS[category] || [];

  const setValue = (key: string, value: string | boolean) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const save = () => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(values)); } catch { /* ignore */ }
    applyStoredPreferences();
    const st = useStudioStore.getState();
    const scaleStr = String(values.previewResolution || '');
    if (scaleStr === 'Full') st.setPreviewScale(1);
    else if (scaleStr === 'Quarter') st.setPreviewScale(0.25);
    else if (scaleStr === 'Half' || scaleStr === 'Third') st.setPreviewScale(0.5);
    const ws = String(values.workspace || '');
    if (ws) window.dispatchEvent(new CustomEvent('cx:workspace', { detail: ws }));
    onClose();
  };

  return (
    <div className="ae-modal-backdrop" onClick={onClose}>
      <div className="ae-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ae-modal-head">
          <span>Preferences</span>
          <button className="ae-modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="ae-modal-body">
          <div className="ae-modal-nav">
            {AE_PREF_CATEGORIES.map((c) => (
              <button key={c} className={category === c ? 'is-active' : ''} onClick={() => setCategory(c)}>{c}</button>
            ))}
          </div>
          <div className="ae-modal-content">
            <div style={{ marginBottom: 14 }}>
              <HorizontalBarrelWheelPicker
                ariaLabel="Preference category"
                items={AE_PREF_CATEGORIES}
                value={category}
                height={28}
                itemWidth={106}
                onChange={(_idx, val) => setCategory(val)}
              />
            </div>
            <h3>{category}</h3>
            {fields.length === 0 && <div className="ae-pref-empty">No editable settings in this category.</div>}
            {fields.map((f) => (
              <div key={f.key} className="ae-pref-row">
                <span className="ae-pref-label">
                  {f.label}
                  {f.hint && <em className="ae-pref-hint">{f.hint}</em>}
                </span>
                {f.kind === 'toggle' && (
                  <button
                    className={`noir-toggle ${values[f.key] ? 'is-on' : ''}`}
                    onClick={() => setValue(f.key, !values[f.key])}
                    aria-pressed={!!values[f.key]}
                  />
                )}
                {f.kind === 'select' && f.options && (
                  <div style={{ width: 224, flexShrink: 0 }}>
                    <HorizontalBarrelWheelPicker
                      ariaLabel={f.label}
                      items={f.options}
                      value={String(values[f.key])}
                      height={26}
                      itemWidth={96}
                      onChange={(_idx, val) => setValue(f.key, val)}
                    />
                  </div>
                )}
                {(f.kind === 'number' || f.kind === 'text') && (
                  <input className="noir-input" style={{ width: 120 }} value={String(values[f.key])} onChange={(e) => setValue(f.key, e.target.value)} />
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="ae-modal-foot">
          <button onClick={onClose}>Cancel</button>
          <button className="is-primary" onClick={save}>OK</button>
        </div>
      </div>
    </div>
  );
};

export default AePreferences;
