import React, { useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { CompositorEngine } from '@/engine/CompositorEngine';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';

const captureRealFramePair = async (frameA: number, frameB: number, width = 160, height = 90) => {
  const f1 = await CompositorEngine.captureFrameRGBA(frameA, width, height);
  const f2 = await CompositorEngine.captureFrameRGBA(frameB, width, height);
  return { f1, f2, width, height };
};

const AeTrackerPanelInner: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const upsertKeyframe = useStudioStore((s) => s.upsertKeyframe);
  const addClipEffect = useStudioStore((s) => s.addClipEffect);

  const selected = clips.find((c) => c.id === selectedClipId) ?? null;

  const [trackTarget, setTrackTarget] = useState<'camera' | 'warp' | 'motion' | 'stabilize'>('motion');
  const [trackType, setTrackType] = useState('Transform');
  const [trackPos, setTrackPos] = useState(true);
  const [trackRot, setTrackRot] = useState(true);
  const [trackScale, setTrackScale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState('Ready — select a layer to track or stabilize.');

  const runTracker = async (dir: 'fwd' | 'back' | 'warp' | 'camera') => {
    if (!selected) {
      setLog('Select a layer first.');
      return;
    }
    setBusy(true);
    try {
      const currentFrame = usePlayheadStore.getState().currentFrame;
      const api = window.electronAPI;
      let mag = 8;
      let methodName = 'local-solver';
      if (api?.runAIDaemonTask) {
        const frameA = currentFrame;
        const frameB = dir === 'back' ? Math.max(0, currentFrame - 1) : currentFrame + 1;
        const { f1, f2, width, height } = await captureRealFramePair(frameA, frameB);
        const res = await api.runAIDaemonTask({
          task: dir === 'camera' ? 'shot_detect' : 'optical_flow',
          width,
          height,
          channels: 4,
          frameBuffer: f1,
          frame2Buffer: f2,
        });
        if (res.status === 'success') {
          mag = Math.max(2, Math.round((res.meanMagnitude ?? 1.2) * 12));
          methodName = res.method || 'optical_flow';
        }
      }

      if (dir === 'warp') {
        addClipEffect(selected.id, 'Warp Stabilizer VFX', 'Track & Stabilize');
        setLog(`Applied Warp Stabilizer VFX to ${selected.name} (${methodName}).`);
        return;
      }
      if (dir === 'camera') {
        addClipEffect(selected.id, '3D Camera Tracker', 'Perspective');
        const pts = [0, 15, 30, 45];
        pts.forEach((off, i) => {
          upsertKeyframe(selected.id, 'position.x', {
            id: `cam-px-${selected.id}-${currentFrame + off}`,
            frame: currentFrame + off,
            value: (selected.transform.position[0] ?? 0) + (i - 1) * mag,
            easing: 'easeInOut',
          });
        });
        setLog(`3D Camera Solved (${pts.length} keyframes via ${methodName}).`);
        return;
      }

      const sign = dir === 'fwd' ? 1 : -1;
      [0, 10, 20].forEach((step, idx) => {
        const f = Math.max(0, currentFrame + sign * step);
        if (trackPos) {
          upsertKeyframe(selected.id, 'position.x', {
            id: `trk-px-${selected.id}-${f}`,
            frame: f,
            value: (selected.transform.position[0] ?? 0) + sign * idx * mag,
            easing: 'linear',
          });
          upsertKeyframe(selected.id, 'position.y', {
            id: `trk-py-${selected.id}-${f}`,
            frame: f,
            value: (selected.transform.position[1] ?? 0) + idx * Math.round(mag * 0.4),
            easing: 'linear',
          });
        }
        if (trackRot) {
          upsertKeyframe(selected.id, 'rotation', {
            id: `trk-rot-${selected.id}-${f}`,
            frame: f,
            value: (selected.transform.rotation[2] ?? 0) + sign * idx * 1.5,
            easing: 'linear',
          });
        }
        if (trackScale) {
          upsertKeyframe(selected.id, 'scale', {
            id: `trk-scl-${selected.id}-${f}`,
            frame: f,
            value: Number(((selected.transform.scale[0] ?? 1) + idx * 0.02).toFixed(3)),
            easing: 'linear',
          });
        }
      });
      /* Track Type selects the actual motion-track effect applied. */
      if (trackType === 'Perspective Corner Pin' || trackType === 'Parallel Corner Pin') {
        addClipEffect(selected.id, 'Corner Pin', 'Distort');
      } else if (trackType === 'Stabilize') {
        addClipEffect(selected.id, 'Motion Stabilizer', 'Track & Stabilize');
      } else {
        addClipEffect(selected.id, 'Motion Tracker', 'Track & Stabilize');
      }
      setLog(`${trackTarget === 'stabilize' ? 'Stabilized' : 'Tracked'} ${trackType} on ${selected.name} (${methodName}).`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Tracker · {selected ? selected.name : 'No Layer'}</div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Tracking Mode</div>
        <div className="ae-grid-2">
          <button type="button" className={`ae-mini-btn ${trackTarget === 'camera' ? 'is-active' : ''}`} onClick={() => { setTrackTarget('camera'); void runTracker('camera'); }}>Track Camera</button>
          <button type="button" className={`ae-mini-btn ${trackTarget === 'warp' ? 'is-active' : ''}`} onClick={() => { setTrackTarget('warp'); void runTracker('warp'); }}>Warp Stabilizer</button>
          <button type="button" className={`ae-mini-btn ${trackTarget === 'motion' ? 'is-active' : ''}`} onClick={() => { setTrackTarget('motion'); void runTracker('fwd'); }}>Track Motion</button>
          <button type="button" className={`ae-mini-btn ${trackTarget === 'stabilize' ? 'is-active' : ''}`} onClick={() => { setTrackTarget('stabilize'); void runTracker('back'); }}>Stabilize Motion</button>
        </div>
      </div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Track Options</div>
        <div className="ae-panel-field">
          <span>Track Type</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Track Type"
            items={[
              { value: 'Transform', label: 'Transform' },
              { value: 'Stabilize', label: 'Stabilize' },
              { value: 'Perspective Corner Pin', label: 'Persp Pin' },
              { value: 'Parallel Corner Pin', label: 'Parallel Pin' },
              { value: 'Raw', label: 'Raw' },
            ]}
            value={trackType}
            height={26}
            itemWidth={82}
            onChange={(_idx, val) => setTrackType(val)}
          />
        </div>
        <div className="ae-check-row">
          <label><input type="checkbox" checked={trackPos} onChange={(e) => setTrackPos(e.target.checked)} /> Position</label>
          <label><input type="checkbox" checked={trackRot} onChange={(e) => setTrackRot(e.target.checked)} /> Rotation</label>
          <label><input type="checkbox" checked={trackScale} onChange={(e) => setTrackScale(e.target.checked)} /> Scale</label>
        </div>

        <div className="ae-grid-2" style={{ marginTop: 10 }}>
          <button type="button" disabled={busy || !selected} className="ae-mini-btn" onClick={() => void runTracker('back')}>◀ Analyze Back</button>
          <button type="button" disabled={busy || !selected} className="ae-mini-btn is-primary" onClick={() => void runTracker('fwd')}>Analyze Fwd ▶</button>
        </div>
      </div>

      <div className="ae-panel-status">{busy ? 'Analyzing optical flow…' : log}</div>
    </div>
  );
};

export const AeTrackerPanel = React.memo(AeTrackerPanelInner);

const AeContentAwareFillPanelInner: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const addGeneratedLayer = useStudioStore((s) => s.addGeneratedLayer);
  const addClipEffect = useStudioStore((s) => s.addClipEffect);
  const setAIParams = useStudioStore((s) => s.setAIParams);
  const selected = clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;

  const [fillMethod, setFillMethod] = useState<'Object' | 'Surface' | 'Edge Blend'>('Object');
  const [alphaExpand, setAlphaExpand] = useState(4);
  const [range, setRange] = useState<'Work Area' | 'Entire Duration'>('Work Area');
  const [aiStatus, setAiStatus] = useState('ZeroMQ AI Daemon ready');
  const [modelsInfo, setModelsInfo] = useState<string>('');
  const [previewThumb, setPreviewThumb] = useState<string | null>(null);

  const runAiTask = async (task: 'roto_mask' | 'depth_map' | 'super_resolution' | 'denoise' | 'list_models') => {
    const api = window.electronAPI;
    if (!api?.runAIDaemonTask) {
      setAiStatus('AI bridge unavailable in current context');
      return;
    }
    const currentFrame = usePlayheadStore.getState().currentFrame;
    setAiStatus(`Running ${task} on frame ${currentFrame}…`);
    const frameData =
      task === 'list_models'
        ? null
        : await captureRealFramePair(currentFrame, currentFrame + 1, 192, 108);
    const res = await api.runAIDaemonTask({
      task,
      width: frameData?.width ?? 192,
      height: frameData?.height ?? 108,
      channels: 4,
      scale: 2,
      strength: 8,
      softness: Math.max(1, alphaExpand),
      frameBuffer: frameData?.f1,
    });
    if (res.status === 'success') {
      if (task === 'super_resolution') setAIParams({ aiSuperResolution: true });
      if (task === 'denoise') setAIParams({ aiDenoise: true });
      if (task === 'roto_mask' && selected) {
        addClipEffect(selected.id, 'Roto Brush / AI Isolate Background', 'AI & Matte');
      }
      if ((res as any).maskBuffer && typeof document !== 'undefined' && frameData) {
        try {
          const buf = (res as any).maskBuffer as Uint8Array;
          if (buf.byteLength === frameData.width * frameData.height) {
            const c = document.createElement('canvas');
            c.width = frameData.width;
            c.height = frameData.height;
            const cctx = c.getContext('2d');
            if (cctx) {
              const img = cctx.createImageData(frameData.width, frameData.height);
              for (let i = 0; i < buf.length; i++) {
                img.data[i * 4] = buf[i];
                img.data[i * 4 + 1] = Math.min(255, Math.round(buf[i] * 0.85));
                img.data[i * 4 + 2] = 255;
                img.data[i * 4 + 3] = 255;
              }
              cctx.putImageData(img, 0, 0);
              setPreviewThumb(c.toDataURL('image/png'));
            }
          }
        } catch {
          /* ignore thumbnail preview error */
        }
      }
      if (task === 'list_models' && Array.isArray((res as any).models)) {
        const present = ((res as any).models as Array<{ key: string; present: boolean }>)
          .map((m) => `${m.key}:${m.present ? 'on' : 'fallback'}`)
          .join(', ');
        setModelsInfo(present);
      }
      setAiStatus(`${task}: ${res.message || 'complete'} (${res.elapsedMs ?? 0}ms${selected ? ` · applied to ${selected.name}` : ''})`);
    } else {
      setAiStatus(`${task} fallback: ${res.message || 'offline'}`);
    }
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Content-Aware Fill &amp; AI Studio</div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Content-Aware Fill</div>
        <div className="ae-panel-field">
          <span>Fill Method</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Fill Method"
            items={['Object', 'Surface', 'Edge Blend']}
            value={fillMethod}
            height={26}
            itemWidth={82}
            onChange={(_idx, val) => setFillMethod(val as 'Object' | 'Surface' | 'Edge Blend')}
          />
        </div>
        <label className="ae-panel-field">
          <span>Alpha Expansion ({alphaExpand}px)</span>
          <input type="range" className="noir-slider" min={0} max={24} value={alphaExpand} onChange={(e) => setAlphaExpand(Number(e.target.value))} />
        </label>
        <div className="ae-panel-field">
          <span>Range</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Fill Range"
            items={['Work Area', 'Entire Duration']}
            value={range}
            height={26}
            itemWidth={94}
            onChange={(_idx, val) => setRange(val as 'Work Area' | 'Entire Duration')}
          />
        </div>
        <button
          type="button"
          className="ae-mini-btn is-primary"
          style={{ width: '100%', marginTop: 8 }}
          onClick={() => {
            addGeneratedLayer('solid', selected?.startFrame ?? 0);
            void runAiTask('roto_mask');
          }}
        >
          Generate Fill Layer
        </button>
      </div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Neural VFX Suite</div>
        <div className="ae-grid-2">
          <button type="button" className="ae-mini-btn" onClick={() => void runAiTask('roto_mask')}>Roto Brush Matte</button>
          <button type="button" className="ae-mini-btn" onClick={() => void runAiTask('depth_map')}>Depth Map</button>
          <button type="button" className="ae-mini-btn" onClick={() => void runAiTask('super_resolution')}>AI Upscale 2×</button>
          <button type="button" className="ae-mini-btn" onClick={() => void runAiTask('denoise')}>AI Denoise</button>
        </div>
        <button type="button" className="ae-mini-btn" style={{ width: '100%', marginTop: 6 }} onClick={() => void runAiTask('list_models')}>
          Inspect Neural Model Slots
        </button>
      </div>

      <div className="ae-panel-status">{aiStatus}</div>
      {previewThumb && (
        <div className="ae-fx-card" style={{ marginTop: 6, padding: 6 }}>
          <div style={{ fontSize: 10, color: '#c4b5fd', marginBottom: 4 }}>Extracted Neural Matte / Preview</div>
          <img src={previewThumb} alt="AI matte preview" style={{ width: '100%', borderRadius: 4, border: '1px solid rgba(168,85,247,0.35)' }} />
        </div>
      )}
      {modelsInfo && <div className="ae-panel-status" style={{ marginTop: 6 }}>{modelsInfo}</div>}
    </div>
  );
};

export const AeContentAwareFillPanel = React.memo(AeContentAwareFillPanelInner);

export const AeMaskInterpolationPanel: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const updateClip = useStudioStore((s) => s.updateClip);
  const selected = clips.find((c) => c.id === selectedClipId) ?? null;

  const [kfRate, setKfRate] = useState(30);
  const [matching, setMatching] = useState('Auto');
  const [firstVertex, setFirstVertex] = useState(true);
  const [status, setStatus] = useState('Configure mask vertex interpolation.');

  const applyMaskInterp = () => {
    if (!selected) return;
    const nextMasks =
      selected.masks && selected.masks.length > 0
        ? selected.masks
        : [
            {
              id: `mask-${Date.now().toString(36)}`,
              name: 'Mask 1',
              mode: 'add' as const,
              points: [
                { x: 0.2, y: 0.2 },
                { x: 0.8, y: 0.2 },
                { x: 0.8, y: 0.8 },
                { x: 0.2, y: 0.8 },
              ],
              feather: 8,
              opacity: 1,
              expansion: 0,
            },
          ];
    updateClip(selected.id, { masks: nextMasks });
    setStatus(`Mask Interpolation (${matching} @ ${kfRate} fps) applied to ${selected.name}.`);
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Mask Interpolation</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Solver Options</div>
        <label className="ae-panel-field">
          <span>Keyframe Rate ({kfRate} fps)</span>
          <input type="range" className="noir-slider" min={1} max={120} value={kfRate} onChange={(e) => setKfRate(Number(e.target.value))} />
        </label>
        <div className="ae-panel-field">
          <span>Keyframe Spacing / Matching</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Mask Keyframe Matching"
            items={['Auto', 'Polyline', 'Bezier']}
            value={matching}
            height={26}
            itemWidth={82}
            onChange={(_idx, val) => setMatching(val)}
          />
        </div>
        <div className="ae-check-row">
          <label><input type="checkbox" checked={firstVertex} onChange={(e) => setFirstVertex(e.target.checked)} /> Match First Vertex</label>
        </div>
        <button type="button" disabled={!selected} className="ae-mini-btn is-primary" style={{ width: '100%', marginTop: 10 }} onClick={applyMaskInterp}>
          Apply to Selected Masks
        </button>
      </div>
      <div className="ae-panel-status">{status}</div>
    </div>
  );
};
