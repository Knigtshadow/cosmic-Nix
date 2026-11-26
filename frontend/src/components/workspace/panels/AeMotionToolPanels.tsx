import React, { useEffect, useRef, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { DAGScheduler } from '@/engine/DAGScheduler';
import { AudioEngine } from '@/engine/AudioEngine';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';

export const AePreviewPanel: React.FC = () => {
  const isPlaying = usePlayheadStore((s) => s.isPlaying);
  const togglePlay = usePlayheadStore((s) => s.togglePlay);
  const stepForward = usePlayheadStore((s) => s.stepForward);
  const stepBackward = usePlayheadStore((s) => s.stepBackward);
  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);
  const loopWorkArea = usePlayheadStore((s) => s.loopWorkArea);
  const setLoopWorkArea = usePlayheadStore((s) => s.setLoopWorkArea);
  const totalFrames = usePlayheadStore((s) => s.totalFrames);
  const playbackFps = usePlayheadStore((s) => s.playbackFps);
  const ramPrebaking = usePlayheadStore((s) => s.ramPrebaking);
  const ramCacheRevision = usePlayheadStore((s) => s.ramCacheRevision);
  const bumpRamCacheRevision = usePlayheadStore((s) => s.bumpRamCacheRevision);

  const previewScale = useStudioStore((s) => s.previewScale);
  const setPreviewScale = useStudioStore((s) => s.setPreviewScale);
  const composition = useStudioStore((s) => s.composition);
  const setComposition = useStudioStore((s) => s.setComposition);

  const cacheStats = React.useMemo(() => DAGScheduler.getStats(), [ramCacheRevision]);

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Preview &amp; RAM Playback</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Transport</div>
        <div className="ae-grid-5">
          <button type="button" className="ae-mini-btn" onClick={() => setCurrentFrame(0)}>|◀</button>
          <button type="button" className="ae-mini-btn" onClick={() => stepBackward(1)}>◀</button>
          <button type="button" className="ae-mini-btn is-primary" onClick={togglePlay}>{isPlaying ? '❚❚' : '▶'}</button>
          <button type="button" className="ae-mini-btn" onClick={() => stepForward(1)}>▶</button>
          <button type="button" className="ae-mini-btn" onClick={() => setCurrentFrame(totalFrames)}>▶|</button>
        </div>
        <div className="ae-check-row" style={{ marginTop: 10 }}>
          <label><input type="checkbox" checked={loopWorkArea} onChange={(e) => setLoopWorkArea(e.target.checked)} /> Loop Work Area</label>
        </div>
      </div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />RAM Preview Cache</div>
        <div className="ae-fx-kv"><span>Cached Frames</span><b>{cacheStats.size} / {cacheStats.maxSize} ({cacheStats.hits} hits)</b></div>
        <div className="ae-fx-kv"><span>Delivered Rate</span><b>{isPlaying && playbackFps > 0 ? `${playbackFps} fps` : 'Paused'}</b></div>
        <div className="ae-grid-2" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="ae-mini-btn is-primary"
            onClick={() => window.dispatchEvent(new CustomEvent('cx:ram-preview'))}
          >
            {ramPrebaking ? 'Stop Cache' : '⚡ Build RAM Preview'}
          </button>
          <button
            type="button"
            className="ae-mini-btn"
            onClick={() => {
              DAGScheduler.clearCache();
              bumpRamCacheRevision();
            }}
          >
            Purge Cache
          </button>
        </div>
      </div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Playback Options</div>
        <div className="ae-panel-field">
          <span>Resolution Scale</span>
          <HorizontalBarrelWheelPicker<number>
            ariaLabel="Preview resolution scale"
            items={[
              { value: 1, label: 'Full (100%)' },
              { value: 0.5, label: 'Half (50%)' },
              { value: 0.25, label: 'Quarter (25%)' },
            ]}
            value={previewScale}
            height={26}
            itemWidth={90}
            onChange={(_idx, val) => setPreviewScale(val as 1 | 0.5 | 0.25)}
          />
        </div>
        <div className="ae-panel-field" style={{ marginTop: 8 }}>
          <span>Frame Rate</span>
          <HorizontalBarrelWheelPicker<number>
            ariaLabel="Composition FPS"
            items={[24, 25, 30, 60, 120].map((f) => ({ value: f, label: `${f} fps` }))}
            value={composition.fps}
            height={26}
            itemWidth={78}
            onChange={(_idx, val) => setComposition({ fps: val })}
          />
        </div>
      </div>
    </div>
  );
};

export const AeAudioPanel: React.FC = () => {
  const audioMix = useStudioStore((s) => s.audioMix);
  const setAudioGain = useStudioStore((s) => s.setAudioGain);
  const resetAudioMix = useStudioStore((s) => s.resetAudioMix);
  const [status, setStatus] = useState('48kHz 32-bit float bus');
  const [vu, setVu] = useState({ leftPct: 4, rightPct: 4, peakDb: -60, active: false });

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const lv = AudioEngine.getInstance().getLevels();
      const dbToPct = (db: number) => Math.max(3, Math.min(100, Math.round(((db + 60) / 66) * 100)));
      const gainBias = lv.active ? 1 : 0;
      const idleFloor = Math.max(3, Math.min(18, Math.round(((audioMix.master + 60) / 66) * 14)));
      setVu({
        leftPct: lv.active ? dbToPct(lv.leftDb) : idleFloor,
        rightPct: lv.active ? dbToPct(lv.rightDb) : Math.max(3, idleFloor - gainBias),
        peakDb: Math.round(lv.peakDb * 10) / 10,
        active: lv.active,
      });
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [audioMix.master]);

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Audio Levels &amp; Stems</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head">
          <span className="ae-fx-card-dot" />
          Stereo VU Meter
          <span style={{ marginLeft: 'auto', opacity: 0.7 }}>{vu.active ? `${vu.peakDb} dBFS` : 'IDLE'}</span>
        </div>
        <div className="ae-vu-wrap">
          <div className="ae-vu-row"><span>L</span><div className="ae-vu-bar"><div className="ae-vu-fill" style={{ width: `${vu.leftPct}%` }} /></div></div>
          <div className="ae-vu-row"><span>R</span><div className="ae-vu-bar"><div className="ae-vu-fill" style={{ width: `${vu.rightPct}%` }} /></div></div>
        </div>
        {(['master', 'voice', 'music', 'sfx'] as const).map((ch) => (
          <label key={ch} className="ae-panel-field" style={{ marginTop: 6 }}>
            <span>{ch.toUpperCase()} ({audioMix[ch]} dB)</span>
            <input type="range" className="noir-slider" min={-60} max={6} step={1} value={audioMix[ch]} onChange={(e) => setAudioGain(ch, Number(e.target.value))} />
          </label>
        ))}
        <button type="button" className="ae-mini-btn" style={{ width: '100%', marginTop: 8 }} onClick={() => { resetAudioMix(); setStatus('Reset levels to 0 dB'); }}>
          Reset Mix
        </button>
      </div>
      <div className="ae-panel-status">{status}</div>
    </div>
  );
};

const AeMotionSketchPanelInner: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const upsertKeyframe = useStudioStore((s) => s.upsertKeyframe);
  const selected = clips.find((c) => c.id === selectedClipId) ?? null;

  const [recording, setRecording] = useState(false);
  const [smoothing, setSmoothing] = useState(4);
  const [points, setPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [status, setStatus] = useState('Click "Capture Path" then drag inside the pad.');
  const stepRef = useRef(0);
  const startFrameRef = useRef(0);

  const handlePadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!recording || !selected) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    const f = startFrameRef.current + stepRef.current * Math.max(1, smoothing);
    stepRef.current += 1;
    upsertKeyframe(selected.id, 'position.x', {
      id: `ms-px-${selected.id}-${f}`,
      frame: f,
      value: Math.round(nx * 640),
      easing: 'easeInOut',
    });
    upsertKeyframe(selected.id, 'position.y', {
      id: `ms-py-${selected.id}-${f}`,
      frame: f,
      value: Math.round(ny * 360),
      easing: 'easeInOut',
    });
    setPoints((prev) => [...prev.slice(-36), { x: (nx + 0.5) * 100, y: (ny + 0.5) * 100 }]);
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Motion Sketch</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Real-Time Path Recorder</div>
        <label className="ae-panel-field">
          <span>Keyframe Stride / Smoothing ({smoothing}f)</span>
          <input type="range" className="noir-slider" min={1} max={12} value={smoothing} onChange={(e) => setSmoothing(Number(e.target.value))} />
        </label>
        <div
          className={`ae-sketch-pad ${recording ? 'is-recording' : ''}`}
          onPointerDown={() => {
            if (!selected) return;
            stepRef.current = 0;
            startFrameRef.current = usePlayheadStore.getState().currentFrame;
            setPoints([]);
            setRecording(true);
            setStatus('Recording freehand motion keyframes…');
          }}
          onPointerMove={handlePadMove}
          onPointerUp={() => {
            if (recording) {
              setRecording(false);
              setStatus(`Recorded ${stepRef.current} path keyframes to ${selected?.name}.`);
            }
          }}
        >
          {points.map((pt, i) => (
            <span key={i} className="ae-sketch-dot" style={{ left: `${pt.x}%`, top: `${pt.y}%` }} />
          ))}
          <span className="ae-sketch-hint">{selected ? (recording ? 'Recording… release to stop' : 'Drag here to draw Position path') : 'Select a layer first'}</span>
        </div>
      </div>
      <div className="ae-panel-status">{status}</div>
    </div>
  );
};

export const AeMotionSketchPanel = React.memo(AeMotionSketchPanelInner);

export const AeSmootherPanel: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const updateClip = useStudioStore((s) => s.updateClip);
  const selected = clips.find((c) => c.id === selectedClipId) ?? null;
  const [tolerance, setTolerance] = useState(5);
  const [status, setStatus] = useState('Simplifies dense keyframes on selected layer.');

  const applySmoother = () => {
    if (!selected?.keyframes) return;
    const nextKfs: NonNullable<typeof selected.keyframes> = {};
    let removed = 0;
    for (const [key, list] of Object.entries(selected.keyframes)) {
      const sorted = [...list].sort((a, b) => a.frame - b.frame);
      if (sorted.length <= 2) {
        nextKfs[key] = sorted;
        continue;
      }
      const kept = [sorted[0]];
      for (let i = 1; i < sorted.length - 1; i++) {
        if (Math.abs(sorted[i].value - kept[kept.length - 1].value) >= tolerance * 0.25) {
          kept.push(sorted[i]);
        } else {
          removed++;
        }
      }
      kept.push(sorted[sorted.length - 1]);
      nextKfs[key] = kept;
    }
    updateClip(selected.id, { keyframes: nextKfs });
    setStatus(`Smoother simplified keyframes (removed ${removed} redundant points).`);
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Smoother</div>
      <div className="ae-fx-card">
        <label className="ae-panel-field">
          <span>Tolerance ({tolerance})</span>
          <input type="range" className="noir-slider" min={1} max={50} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} />
        </label>
        <button type="button" disabled={!selected} className="ae-mini-btn is-primary" style={{ width: '100%', marginTop: 8 }} onClick={applySmoother}>
          Apply Smoother
        </button>
      </div>
      <div className="ae-panel-status">{status}</div>
    </div>
  );
};

export const AeWigglerPanel: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const setClipExpression = useStudioStore((s) => s.setClipExpression);
  const selected = clips.find((c) => c.id === selectedClipId) ?? null;

  const [propKey, setPropKey] = useState('position.x');
  const [freq, setFreq] = useState(2.5);
  const [mag, setMag] = useState(25);
  const [noise, setNoise] = useState<'Smooth' | 'Jagged'>('Smooth');
  const [status, setStatus] = useState('Procedural wiggle generator');

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">The Wiggler</div>
      <div className="ae-fx-card">
        <div className="ae-panel-field">
          <span>Target Property</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Wiggler target property"
            items={[
              { value: 'position.x', label: 'Position X' },
              { value: 'position.y', label: 'Position Y' },
              { value: 'rotation', label: 'Rotation' },
              { value: 'scale', label: 'Scale' },
              { value: 'opacity', label: 'Opacity' },
            ]}
            value={propKey}
            height={26}
            itemWidth={82}
            onChange={(_idx, val) => setPropKey(val)}
          />
        </div>
        <div className="ae-panel-field" style={{ marginTop: 6 }}>
          <span>Noise Type</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Wiggler noise type"
            items={['Smooth', 'Jagged']}
            value={noise}
            height={26}
            itemWidth={90}
            onChange={(_idx, val) => setNoise(val as 'Smooth' | 'Jagged')}
          />
        </div>
        <label className="ae-panel-field" style={{ marginTop: 6 }}>
          <span>Frequency ({freq} /sec)</span>
          <input type="range" className="noir-slider" min={0.5} max={20} step={0.5} value={freq} onChange={(e) => setFreq(Number(e.target.value))} />
        </label>
        <label className="ae-panel-field">
          <span>Magnitude ({mag})</span>
          <input type="range" className="noir-slider" min={1} max={200} value={mag} onChange={(e) => setMag(Number(e.target.value))} />
        </label>
        <button
          type="button"
          disabled={!selected}
          className="ae-mini-btn is-primary"
          style={{ width: '100%', marginTop: 8 }}
          onClick={() => {
            if (!selected) return;
            /* AE wiggle(freq, amp, octaves, ampMult, type, time): type 1 = jagged. */
            const expr = `wiggle(${freq}, ${mag}, 1, 0.5, ${noise === 'Jagged' ? 1 : 0}, time)`;
            setClipExpression(selected.id, propKey, expr);
            setStatus(`Applied ${expr} (${noise}) to ${selected.name} · ${propKey}`);
          }}
        >
          Apply Wiggle Expression
        </button>
      </div>
      <div className="ae-panel-status">{status}</div>
    </div>
  );
};

export const AeExpressionsPanel: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const setClipExpression = useStudioStore((s) => s.setClipExpression);
  const selected = clips.find((c) => c.id === selectedClipId) ?? null;

  const [propKey, setPropKey] = useState('position.x');
  const [code, setCode] = useState('wiggle(2, 30)');
  const [status, setStatus] = useState('AE JavaScript expression editor');

  const SNIPPETS = ['wiggle(2, 30)', 'time * 45', 'loopOut("cycle")', 'Math.sin(time * 3) * 60'];

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Expressions &amp; Scripting</div>
      <div className="ae-fx-card">
        <div className="ae-panel-field">
          <span>Property</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Expression target property"
            items={[
              { value: 'position.x', label: 'Position X' },
              { value: 'position.y', label: 'Position Y' },
              { value: 'rotation', label: 'Rotation' },
              { value: 'scale', label: 'Scale' },
              { value: 'opacity', label: 'Opacity' },
            ]}
            value={propKey}
            height={26}
            itemWidth={82}
            onChange={(_idx, val) => setPropKey(val)}
          />
        </div>
        <textarea
          className="ae-expr-textarea"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="wiggle(2, 20)"
        />
        <div className="ae-grid-2" style={{ marginTop: 6 }}>
          {SNIPPETS.map((s) => (
            <button key={s} type="button" className="ae-mini-btn" onClick={() => setCode(s)}>{s}</button>
          ))}
        </div>
        <div className="ae-grid-2" style={{ marginTop: 8 }}>
          <button
            type="button"
            disabled={!selected}
            className="ae-mini-btn is-primary"
            onClick={() => {
              if (!selected) return;
              setClipExpression(selected.id, propKey, code);
              setStatus(`Expression bound to ${selected.name} · ${propKey}`);
            }}
          >Apply</button>
          <button
            type="button"
            disabled={!selected}
            className="ae-mini-btn"
            onClick={() => {
              if (!selected) return;
              setClipExpression(selected.id, propKey, '');
              setStatus(`Cleared expression on ${propKey}`);
            }}
          >Clear</button>
        </div>
      </div>
      <div className="ae-panel-status">{status}</div>
    </div>
  );
};
