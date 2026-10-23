import React, { useState } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useAnimationStore } from '@/stores/animationStore.ts';
import { Accordion } from '../shared/Accordion.tsx';
import { ScrubInput } from '../shared/ScrubInput.tsx';
import { Stopwatch } from '../shared/Stopwatch.tsx';

export const AstralInspector: React.FC = () => {
  const { selectedLayerId, layersList, astralLayout: L, setAstralLayout } = useWorkspaceStore();
  const { properties, addOrUpdateKeyframe } = useAnimationStore();

  const [uniformScale, setUniformScale] = useState(true);

  const selectedLayer = layersList.find((l) => l.id === selectedLayerId) || layersList[0];
  const layerId = selectedLayer?.id ?? 1;

  // Local state or animated property values
  const [posX, setPosX] = useState(960);
  const [posY, setPosY] = useState(540);
  const [scaleVal, setScaleVal] = useState(100);
  const [rotVal, setRotVal] = useState(0);
  const [opacityVal, setOpacityVal] = useState(100);
  const [anchorX, setAnchorX] = useState(0);
  const [anchorY, setAnchorY] = useState(0);

  // Shape properties
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(100);

  // Celestial Glow
  const [glowIntensity, setGlowIntensity] = useState(65);
  const [glowRadius, setGlowRadius] = useState(25);

  // Motion blur
  const [shutterAngle, setShutterAngle] = useState(180);

  const toggleSection = (id: string) => {
    const open = L.openSections.includes(id);
    setAstralLayout({
      openSections: open ? L.openSections.filter((s) => s !== id) : [...L.openSections, id],
    });
  };

  return (
    <div className="ast-inspector-body">
      {/* ── Active Layer Header Banner ────────────────────────────── */}
      <div className="ast-insp-layer-banner">
        <i className="fa-solid fa-cube ast-insp-type-icon" />
        <div className="ast-insp-layer-info">
          <span className="ast-insp-layer-title">{selectedLayer?.name || 'No Layer Selected'}</span>
          <span className="ast-insp-layer-sub font-mono">ID: {layerId} · {selectedLayer?.type || 'Layer'}</span>
        </div>
      </div>

      {/* ── Transform Section ─────────────────────────────────────── */}
      <Accordion
        id="transform"
        title="Transform"
        icon="fa-solid fa-up-down-left-right"
        open={L.openSections.includes('transform')}
        onToggle={toggleSection}
      >
        <div className="ast-insp-fields-grid">
          {/* Anchor Point */}
          <div className="ast-insp-row">
            <Stopwatch layerId={layerId} propPath="transform.anchor" currentVal={[anchorX, anchorY]} />
            <span className="ast-insp-label">Anchor Point</span>
            <div className="ast-scrub-pair">
              <ScrubInput label="X" value={anchorX} onChange={setAnchorX} step={1} precision={1} />
              <ScrubInput label="Y" value={anchorY} onChange={setAnchorY} step={1} precision={1} />
            </div>
          </div>

          {/* Position */}
          <div className="ast-insp-row">
            <Stopwatch layerId={layerId} propPath="transform.position" currentVal={[posX, posY]} />
            <span className="ast-insp-label">Position</span>
            <div className="ast-scrub-pair">
              <ScrubInput label="X" value={posX} onChange={setPosX} step={1} precision={1} />
              <ScrubInput label="Y" value={posY} onChange={setPosY} step={1} precision={1} />
            </div>
          </div>

          {/* Scale */}
          <div className="ast-insp-row">
            <Stopwatch layerId={layerId} propPath="transform.scale" currentVal={scaleVal} />
            <div className="flex items-center gap-1.5 flex-1">
              <span className="ast-insp-label">Scale</span>
              <button
                className={`ast-link-btn ${uniformScale ? 'is-linked' : ''}`}
                onClick={() => setUniformScale(!uniformScale)}
                title={uniformScale ? 'Constrain proportions (Linked)' : 'Independent X/Y'}
              >
                <i className={`fa-solid ${uniformScale ? 'fa-link' : 'fa-link-slash'}`} />
              </button>
            </div>
            <ScrubInput value={scaleVal} onChange={setScaleVal} min={0} max={1000} step={1} precision={1} unit="%" />
          </div>

          {/* Rotation */}
          <div className="ast-insp-row">
            <Stopwatch layerId={layerId} propPath="transform.rotation" currentVal={rotVal} />
            <span className="ast-insp-label">Rotation</span>
            <ScrubInput value={rotVal} onChange={setRotVal} step={0.5} precision={1} unit="°" />
          </div>

          {/* Opacity */}
          <div className="ast-insp-row">
            <Stopwatch layerId={layerId} propPath="transform.opacity" currentVal={opacityVal} />
            <span className="ast-insp-label">Opacity</span>
            <ScrubInput value={opacityVal} onChange={setOpacityVal} min={0} max={100} step={1} precision={0} unit="%" />
          </div>
        </div>
      </Accordion>

      {/* ── Shape & Path Section ──────────────────────────────────── */}
      <Accordion
        id="shape"
        title="Shape & Path"
        icon="fa-solid fa-draw-polygon"
        open={L.openSections.includes('shape')}
        onToggle={toggleSection}
      >
        <div className="ast-insp-fields-grid">
          <div className="ast-insp-row">
            <span className="ast-insp-label">Stroke Weight</span>
            <ScrubInput value={strokeWidth} onChange={setStrokeWidth} min={0} max={50} step={0.5} unit="px" />
          </div>
          <div className="ast-insp-row">
            <span className="ast-insp-label">Trim Start</span>
            <ScrubInput value={trimStart} onChange={setTrimStart} min={0} max={100} step={1} unit="%" />
          </div>
          <div className="ast-insp-row">
            <span className="ast-insp-label">Trim End</span>
            <ScrubInput value={trimEnd} onChange={setTrimEnd} min={0} max={100} step={1} unit="%" />
          </div>
        </div>
      </Accordion>

      {/* ── Celestial Glow Section ────────────────────────────────── */}
      <Accordion
        id="glow"
        title="Celestial Glow"
        icon="fa-solid fa-sun"
        open={L.openSections.includes('glow')}
        onToggle={toggleSection}
      >
        <div className="ast-insp-fields-grid">
          <div className="ast-insp-row">
            <span className="ast-insp-label">Intensity</span>
            <ScrubInput value={glowIntensity} onChange={setGlowIntensity} min={0} max={200} step={1} unit="%" />
          </div>
          <div className="ast-insp-row">
            <span className="ast-insp-label">Bloom Radius</span>
            <ScrubInput value={glowRadius} onChange={setGlowRadius} min={0} max={100} step={1} unit="px" />
          </div>
        </div>
      </Accordion>

      {/* ── Motion Blur Section ───────────────────────────────────── */}
      <Accordion
        id="motionblur"
        title="Motion Blur"
        icon="fa-solid fa-wind"
        open={L.openSections.includes('motionblur')}
        onToggle={toggleSection}
      >
        <div className="ast-insp-fields-grid">
          <div className="ast-insp-row">
            <span className="ast-insp-label">Shutter Angle</span>
            <ScrubInput value={shutterAngle} onChange={setShutterAngle} min={0} max={720} step={10} precision={0} unit="°" />
          </div>
        </div>
      </Accordion>
    </div>
  );
};
