import React, { useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import {
  DEFAULT_PHYSICS_CONFIG,
  PhysicsSimulationEngine,
} from '@/engine/PhysicsSimulationEngine';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';
import type { Clip, Composition, LayerPhysicsConfig } from '@/types/core';

const PHYSICS_PRESETS: Array<{ label: string; patch: Partial<LayerPhysicsConfig> }> = [
  {
    label: 'Drop & Bounce',
    patch: { enabled: true, bodyType: 'dynamic', gravityX: 0, gravityY: 1100, bounce: 0.72, friction: 0.18, airDrag: 0.015, initialVx: 90, initialVy: -120, angularVelocity: 45, collideFloor: true, collideLayers: true },
  },
  {
    label: 'Zero-G Drift',
    patch: { enabled: true, bodyType: 'dynamic', gravityX: 0, gravityY: 0, bounce: 0.9, friction: 0.02, airDrag: 0.005, initialVx: 65, initialVy: -40, angularVelocity: 22, collideFloor: false, collideLayers: true },
  },
  {
    label: 'Heavy Impact',
    patch: { enabled: true, bodyType: 'dynamic', mass: 4.5, gravityX: 0, gravityY: 1950, bounce: 0.25, friction: 0.55, airDrag: 0.03, initialVx: 0, initialVy: 150, angularVelocity: 0, collideFloor: true, collideLayers: true },
  },
  {
    label: 'Static Floor',
    patch: { enabled: true, bodyType: 'static', mass: 10, gravityY: 0, bounce: 0.8, friction: 0.4, collideFloor: false, collideLayers: true },
  },
];

const PhysicsSolverReadout: React.FC<{
  clips: Clip[];
  selectedClip: Clip;
  composition: Composition;
}> = React.memo(({ clips, selectedClip, composition }) => {
  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  const liveOffset = selectedClip.physics?.enabled
    ? PhysicsSimulationEngine.evaluateLayerPhysicsOffset(clips, composition, currentFrame).get(selectedClip.id)
    : undefined;

  return (
    <div className="ae-fx-kv">
      <span>Frame Offset</span>
      <b>{liveOffset ? `Δ(${liveOffset.dx.toFixed(1)}, ${liveOffset.dy.toFixed(1)}) · ${liveOffset.dRotZ.toFixed(1)}°` : 'Disabled'}</b>
    </div>
  );
});

const AePhysicsPanelInner: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const composition = useStudioStore((s) => s.composition);
  const updateClipPhysics = useStudioStore((s) => s.updateClipPhysics);
  const applyBakedPhysicsKeyframes = useStudioStore((s) => s.applyBakedPhysicsKeyframes);

  const [bakeStatus, setBakeStatus] = useState<string>('');
  const selected = clips.find((c) => c.id === selectedClipId) ?? null;
  const cfg: LayerPhysicsConfig = { ...DEFAULT_PHYSICS_CONFIG, ...(selected?.physics ?? {}) };

  const patch = (next: Partial<LayerPhysicsConfig>) => {
    if (!selected) return;
    updateClipPhysics(selected.id, next);
  };

  const handleBake = () => {
    if (!selected) return;
    const samples = PhysicsSimulationEngine.bakePhysicsToKeyframes(
      clips,
      composition,
      selected.id,
      selected.startFrame,
      selected.startFrame + selected.durationFrames,
      2
    );
    applyBakedPhysicsKeyframes(selected.id, samples);
    setBakeStatus(`Baked ${samples.length} keyframes (Position + Rotation) & disabled live sim.`);
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">2D Rigid-Body Physics Simulation</div>

      {!selected ? (
        <div className="noir-empty-hint">Select a layer in the timeline to attach rigid-body dynamics.</div>
      ) : (
        <>
          <div className="ae-fx-card">
            <div className="ae-fx-card-head">
              <span className="ae-fx-card-dot" />
              {selected.name}
            </div>
            <div className="ae-check-row" style={{ marginBottom: 8 }}>
              <label>
                <input
                  type="checkbox"
                  checked={cfg.enabled}
                  onChange={(e) => patch({ enabled: e.target.checked })}
                />{' '}
                Enable Physics Dynamics
              </label>
            </div>
            <div className="ae-panel-field">
              <span>Body Type</span>
              <HorizontalBarrelWheelPicker<'dynamic' | 'static' | 'kinematic'>
                ariaLabel="Physics Body Type"
                items={[
                  { value: 'dynamic', label: 'Dynamic' },
                  { value: 'static', label: 'Static Obstacle' },
                  { value: 'kinematic', label: 'Kinematic' },
                ]}
                value={cfg.bodyType}
                height={26}
                itemWidth={92}
                onChange={(_i, val) => patch({ bodyType: val, enabled: true })}
              />
            </div>
          </div>

          <div className="ae-fx-card">
            <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Quick Presets</div>
            <div className="ae-grid-2">
              {PHYSICS_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="ae-mini-btn"
                  onClick={() => patch(p.patch)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ae-fx-card">
            <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Forces &amp; Material</div>
            <label className="ae-panel-field">
              <span>Gravity Y ({cfg.gravityY} px/s²)</span>
              <input type="range" className="noir-slider" min={-2000} max={2500} step={20} value={cfg.gravityY} onChange={(e) => patch({ gravityY: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Gravity X ({cfg.gravityX} px/s²)</span>
              <input type="range" className="noir-slider" min={-1500} max={1500} step={20} value={cfg.gravityX} onChange={(e) => patch({ gravityX: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Mass ({cfg.mass.toFixed(1)} kg)</span>
              <input type="range" className="noir-slider" min={0.2} max={15} step={0.1} value={cfg.mass} onChange={(e) => patch({ mass: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Bounce ({Math.round(cfg.bounce * 100)}%)</span>
              <input type="range" className="noir-slider" min={0} max={1} step={0.02} value={cfg.bounce} onChange={(e) => patch({ bounce: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Friction ({Math.round(cfg.friction * 100)}%)</span>
              <input type="range" className="noir-slider" min={0} max={1} step={0.02} value={cfg.friction} onChange={(e) => patch({ friction: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Air Drag ({cfg.airDrag.toFixed(3)})</span>
              <input type="range" className="noir-slider" min={0} max={0.25} step={0.005} value={cfg.airDrag} onChange={(e) => patch({ airDrag: Number(e.target.value) })} />
            </label>
          </div>

          <div className="ae-fx-card">
            <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Initial Velocity &amp; Collisions</div>
            <label className="ae-panel-field">
              <span>Initial Vx ({cfg.initialVx} px/s)</span>
              <input type="range" className="noir-slider" min={-1200} max={1200} step={10} value={cfg.initialVx} onChange={(e) => patch({ initialVx: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Initial Vy ({cfg.initialVy} px/s)</span>
              <input type="range" className="noir-slider" min={-1200} max={1200} step={10} value={cfg.initialVy} onChange={(e) => patch({ initialVy: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Angular Spin ({cfg.angularVelocity} °/s)</span>
              <input type="range" className="noir-slider" min={-720} max={720} step={5} value={cfg.angularVelocity} onChange={(e) => patch({ angularVelocity: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Floor Plane Y ({cfg.floorY} px)</span>
              <input type="range" className="noir-slider" min={0} max={600} step={5} value={cfg.floorY} onChange={(e) => patch({ floorY: Number(e.target.value) })} />
            </label>
            <div className="ae-check-row" style={{ gap: 12 }}>
              <label>
                <input type="checkbox" checked={cfg.collideFloor} onChange={(e) => patch({ collideFloor: e.target.checked })} /> Floor Collision
              </label>
              <label>
                <input type="checkbox" checked={cfg.collideLayers} onChange={(e) => patch({ collideLayers: e.target.checked })} /> Layer-to-Layer
              </label>
            </div>
          </div>

          <div className="ae-fx-card">
            <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Solver Readout &amp; Bake</div>
            <PhysicsSolverReadout clips={clips} selectedClip={selected} composition={composition} />
            <div className="ae-grid-2" style={{ marginTop: 8 }}>
              <button type="button" className="ae-mini-btn is-primary" disabled={!cfg.enabled} onClick={handleBake}>
                Bake to Keyframes
              </button>
              <button
                type="button"
                className="ae-mini-btn"
                onClick={() => {
                  PhysicsSimulationEngine.clearCache();
                  patch({ ...DEFAULT_PHYSICS_CONFIG, enabled: cfg.enabled });
                }}
              >
                Reset Params
              </button>
            </div>
            {bakeStatus && <div className="ae-status-line" style={{ marginTop: 6 }}>{bakeStatus}</div>}
          </div>
        </>
      )}
    </div>
  );
};

export const AePhysicsPanel = React.memo(AePhysicsPanelInner);
export default AePhysicsPanel;
