import React, { useState, useMemo, useCallback } from 'react';
import { useStudioStore } from '@/store/useStudioStore.ts';
import { getAudioWaveformPeaks, formatTimecodeSMPTENonDrop } from '@/engines/aeTimelineEngine.ts';

/* ── Cosmic Nix v5.0 — Prototype Tester & Auto-Router Lab ──────────────────
   Gatekeeper sandbox for testing any After Effects C++ (TDB / BEE / TLW)
   or studio implementation in isolation before routing to the Main Project.
   Once approved, changes are automatically promoted into the live composition.
   ────────────────────────────────────────────────────────────────────────── */

export const PrototypeTesterModal: React.FC = React.memo(() => {
  const {
    showPrototypeTester,
    setShowPrototypeTester,
    prototypes,
    selectedPrototypeId,
    setSelectedPrototypeId,
    updatePrototypeSensitivity,
    stageCustomPrototype,
    runPrototypeTests,
    approveAndRoutePrototype,
    rollbackPrototype,
    workAreaEndFrame,
    fps,
    selectedLayerId,
    layers,
  } = useStudioStore();

  const totalFrames = workAreaEndFrame || 300;

  const [isTesting, setIsTesting] = useState(false);
  const [routeBanner, setRouteBanner] = useState<string | null>(null);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState('Custom Camera Shake & Split');
  const [customSymbol, setCustomSymbol] = useState('TDB_ParamLayerStream + SplitLayer_2158');
  const [customDesc, setCustomDesc] = useState(
    'Stages a custom frame split and scale impulse keyframe on the active layer.'
  );
  const [customFrame, setCustomFrame] = useState(120);
  const [customScale, setCustomScale] = useState(124);

  const selectedProto = useMemo(
    () => prototypes.find((p) => p.id === selectedPrototypeId) || prototypes[0],
    [prototypes, selectedPrototypeId]
  );

  const waveformPeaks = useMemo(() => Array.from(getAudioWaveformPeaks('clip-audio-401', 96)), []);

  const selectedLayerName = useMemo(
    () => layers.find((l) => l.id === selectedLayerId)?.name || 'Layer #3',
    [layers, selectedLayerId]
  );

  const handleRunTests = useCallback(async () => {
    if (!selectedProto) return;
    setIsTesting(true);
    setRouteBanner(null);
    await runPrototypeTests(selectedProto.id);
    setIsTesting(false);
  }, [selectedProto, runPrototypeTests]);

  const handleApproveAndRoute = useCallback(async () => {
    if (!selectedProto) return;
    setIsTesting(true);
    const ok = await approveAndRoutePrototype(selectedProto.id);
    setIsTesting(false);
    if (ok) {
      setRouteBanner(
        `Approved & Automatically Routed "${selectedProto.title}" to Main Project Timeline!`
      );
    }
  }, [selectedProto, approveAndRoutePrototype]);

  const handleRollback = useCallback(() => {
    if (!selectedProto) return;
    rollbackPrototype(selectedProto.id);
    setRouteBanner(`Rolled back "${selectedProto.title}" from Main Project.`);
  }, [selectedProto, rollbackPrototype]);

  const handleCreateCustom = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      stageCustomPrototype(customTitle, customSymbol, customDesc, customFrame, customScale);
      setShowCustomForm(false);
      setRouteBanner(`Staged "${customTitle}" in Sandbox and executed 5-stage verification.`);
    },
    [stageCustomPrototype, customTitle, customSymbol, customDesc, customFrame, customScale]
  );

  if (!showPrototypeTester || !selectedProto) return null;

  const allChecksPassed = selectedProto.checks.every((c) => c.passed);
  const routedCount = prototypes.filter((p) => p.status === 'routed').length;

  return (
    <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 select-none">
      <div className="w-full max-w-5xl h-[82vh] bg-[#0b0d13] border border-emerald-500/35 rounded-lg shadow-[0_0_50px_rgba(16,185,129,0.18)] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="h-9 px-3.5 bg-[#07090e] border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400 text-[10px]">
              <i className="fa-solid fa-flask-vial"></i>
            </span>
            <span className="text-xs font-bold tracking-wide text-white">
              PROTOTYPE TESTER LAB &amp; MAIN PROJECT AUTO-ROUTER
            </span>
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              {routedCount}/{prototypes.length} Routed to Main Project
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCustomForm((prev) => !prev)}
              className="px-2 py-0.5 rounded bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-[10px] font-semibold cursor-pointer flex items-center gap-1"
            >
              <i className="fa-solid fa-plus text-[8px]"></i>
              <span>Stage Custom Implementation</span>
            </button>
            <button
              onClick={() => setShowPrototypeTester(false)}
              className="w-6 h-6 rounded hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer text-xs"
              title="Close Prototype Tester"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Status Notification Banner */}
        {routeBanner && (
          <div className="px-3.5 py-1.5 bg-emerald-500/15 border-b border-emerald-500/30 flex items-center justify-between text-[11px] text-emerald-200">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-circle-check text-emerald-400"></i>
              <span className="font-mono">{routeBanner}</span>
            </div>
            <button
              onClick={() => setRouteBanner(null)}
              className="text-emerald-300 hover:text-white text-[10px] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Optional Custom Prototype Stager Drawer */}
        {showCustomForm && (
          <form
            onSubmit={handleCreateCustom}
            className="p-3 bg-[#10141d] border-b border-indigo-500/30 grid grid-cols-12 gap-2 items-end text-[10px]"
          >
            <div className="col-span-3">
              <label className="block text-slate-400 mb-0.5 font-mono">Prototype Title</label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full px-2 py-1 rounded bg-[#07090e] border border-white/15 text-white text-[10px]"
              />
            </div>
            <div className="col-span-3">
              <label className="block text-slate-400 mb-0.5 font-mono">AE C++ Symbol / Hook</label>
              <input
                type="text"
                value={customSymbol}
                onChange={(e) => setCustomSymbol(e.target.value)}
                className="w-full px-2 py-1 rounded bg-[#07090e] border border-white/15 text-sky-300 font-mono text-[10px]"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-slate-400 mb-0.5 font-mono">Target Frame (0..{totalFrames})</label>
              <input
                type="number"
                min={1}
                max={totalFrames - 1}
                value={customFrame}
                onChange={(e) => setCustomFrame(Number(e.target.value))}
                className="w-full px-2 py-1 rounded bg-[#07090e] border border-white/15 text-white font-mono text-[10px]"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-slate-400 mb-0.5 font-mono">Scale Impulse (%)</label>
              <input
                type="number"
                min={10}
                max={300}
                value={customScale}
                onChange={(e) => setCustomScale(Number(e.target.value))}
                className="w-full px-2 py-1 rounded bg-[#07090e] border border-white/15 text-white font-mono text-[10px]"
              />
            </div>
            <div className="col-span-2 flex gap-1">
              <button
                type="submit"
                className="flex-1 py-1 px-2 rounded bg-emerald-500 text-slate-950 font-bold cursor-pointer hover:brightness-110"
              >
                Stage &amp; Test
              </button>
              <button
                type="button"
                onClick={() => setShowCustomForm(false)}
                className="py-1 px-2 rounded bg-white/5 text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Main Split Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Column: Staged Prototypes List */}
          <div className="w-72 border-r border-white/10 bg-[#080a0f] flex flex-col min-h-0 shrink-0">
            <div className="px-3 py-2 border-b border-white/5 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
              <span>Staged Implementations ({prototypes.length})</span>
              <span className="text-sky-400">AE 2026</span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/5">
              {prototypes.map((proto) => {
                const isSelected = proto.id === selectedProto.id;
                const badgeColor =
                  proto.status === 'routed'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : proto.status === 'verified'
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                    : proto.status === 'failed'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40';

                return (
                  <button
                    key={proto.id}
                    onClick={() => {
                      setSelectedPrototypeId(proto.id);
                      setRouteBanner(null);
                    }}
                    className={`w-full text-left p-2.5 transition-all cursor-pointer block ${
                      isSelected
                        ? 'bg-indigo-500/15 border-l-2 border-l-emerald-400'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-[9px] font-mono text-indigo-300 truncate">
                        {proto.category}
                      </span>
                      <span
                        className={`text-[8px] font-mono uppercase px-1.5 py-0.2 rounded border ${badgeColor}`}
                      >
                        {proto.status}
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-white leading-snug mb-1">
                      {proto.title}
                    </div>
                    <div className="text-[9px] font-mono text-slate-400 truncate">
                      {proto.aeSymbol}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Interactive Sandbox Preview + Verification Suite + Auto-Router */}
          <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-4 space-y-3.5 bg-[#0b0d13]">
            {/* Prototype Metadata Card */}
            <div className="p-3 rounded-lg bg-[#10141c] border border-white/10 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white">{selectedProto.title}</span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                    {selectedProto.aeSourceBinary}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-emerald-400">
                  C++ Symbol: {selectedProto.aeSymbol}
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed max-w-2xl">
                  {selectedProto.description}
                </p>
              </div>

              <div className="text-right shrink-0 space-y-1">
                <div className="text-[9px] font-mono uppercase text-slate-400">Target Layer</div>
                <div className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 border border-white/10 text-indigo-300">
                  {selectedLayerName}
                </div>
                {selectedProto.routedAt && (
                  <div className="text-[9px] font-mono text-emerald-400">
                    ✓ {selectedProto.routedAt}
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Sandbox Preview Canvas */}
            <div className="p-3 rounded-lg bg-[#07090e] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-sky-400 font-bold">
                    Isolated Sandbox Timeline Preview
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    ({selectedProto.previewSummary})
                  </span>
                </div>

                {/* Interactive Sensitivity Parameter Slider */}
                {(selectedProto.id === 'proto-beat-markers' ||
                  selectedProto.id === 'proto-shot-cut' ||
                  selectedProto.id === 'proto-speed-ramp') && (
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="text-slate-400">Threshold / Sensitivity:</span>
                    <input
                      type="range"
                      min={0.2}
                      max={0.95}
                      step={0.05}
                      value={selectedProto.sensitivity}
                      onChange={(e) =>
                        updatePrototypeSensitivity(selectedProto.id, parseFloat(e.target.value))
                      }
                      className="w-24 accent-emerald-400 cursor-pointer"
                    />
                    <span className="text-emerald-300 w-9 text-right">
                      {Math.round(selectedProto.sensitivity * 100)}%
                    </span>
                  </div>
                )}
              </div>

              {/* Visual Sandbox Ruler + Waveform + Staged Markers/Splits/Keyframes */}
              <div className="relative h-28 rounded bg-[#0c0f17] border border-white/10 overflow-hidden p-2 flex flex-col justify-between">
                {/* Frame Ruler ticks */}
                <div className="flex justify-between text-[8px] font-mono text-slate-500 border-b border-white/10 pb-1">
                  {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300].map((f) => (
                    <span key={f}>{formatTimecodeSMPTENonDrop(f, fps)}</span>
                  ))}
                </div>

                {/* Audio Waveform & Split Bars */}
                <div className="relative flex-1 flex items-center gap-[2px] my-1">
                  {waveformPeaks.map((pk, idx) => (
                    <div
                      key={idx}
                      className="flex-1 bg-emerald-500/25 rounded-full"
                      style={{ height: `${Math.max(12, Math.round(pk * 95))}%` }}
                    />
                  ))}

                  {/* Staged Markers Overlay */}
                  {selectedProto.stagedMarkers.map((m) => {
                    const leftPct = Math.min(98, Math.max(1, (m.frame / totalFrames) * 100));
                    return (
                      <div
                        key={m.id}
                        style={{ left: `${leftPct}%` }}
                        className="absolute top-0 bottom-0 w-[2px] bg-amber-400/90 pointer-events-none"
                      >
                        <span
                          style={{ backgroundColor: m.color }}
                          className="absolute -top-0.5 -translate-x-1/2 px-1 py-0.2 rounded text-[7px] font-mono font-bold text-slate-950 whitespace-nowrap"
                        >
                          {m.frame}f
                        </span>
                      </div>
                    );
                  })}

                  {/* Staged Shot-Cut Split Lines */}
                  {selectedProto.stagedSplits.map((sp, i) => {
                    const leftPct = Math.min(98, Math.max(1, (sp.frame / totalFrames) * 100));
                    return (
                      <div
                        key={`${sp.frame}-${i}`}
                        style={{ left: `${leftPct}%` }}
                        className="absolute top-0 bottom-0 border-l-2 border-dashed border-rose-500 pointer-events-none"
                      >
                        <span className="absolute bottom-0 -translate-x-1/2 px-1 rounded bg-rose-500 text-white text-[7px] font-mono">
                          ✂ {sp.frame}f
                        </span>
                      </div>
                    );
                  })}

                  {/* Staged Keyframe Diamonds */}
                  {selectedProto.stagedKeyframes.map((kf, i) => {
                    const leftPct = Math.min(98, Math.max(1, (kf.frame / totalFrames) * 100));
                    return (
                      <div
                        key={`${kf.property}-${kf.frame}-${i}`}
                        style={{ left: `${leftPct}%` }}
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-sky-400 border border-slate-950 shadow-[0_0_6px_#38bdf8]"
                        title={`${kf.property}: ${kf.value} @ ${kf.frame}f`}
                      />
                    );
                  })}
                </div>

                {/* Sandbox Legend Footer */}
                <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 pt-1 border-t border-white/5">
                  <div className="flex items-center gap-3">
                    <span className="text-amber-300">
                      ◆ Staged Markers: {selectedProto.stagedMarkers.length}
                    </span>
                    <span className="text-rose-400">
                      ✂ Staged Layer Splits: {selectedProto.stagedSplits.length}
                    </span>
                    <span className="text-sky-300">
                      ◇ Staged TDB Keyframes: {selectedProto.stagedKeyframes.length}
                    </span>
                  </div>
                  <span className="text-emerald-400">
                    Sandbox Isolation: Main Project untouched until Approved
                  </span>
                </div>
              </div>
            </div>

            {/* 5-Stage Automated C++ / TDB / BEE / TLW Verification Suite */}
            <div className="p-3 rounded-lg bg-[#10141c] border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 font-bold">
                  Automated 5-Stage Verification Suite (Pre-Route Gatekeeper)
                </span>
                <button
                  onClick={handleRunTests}
                  disabled={isTesting}
                  className="px-2.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-300 text-[10px] font-mono font-semibold cursor-pointer"
                >
                  {isTesting ? 'Running Checks...' : '↻ Re-Run Verification Suite'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {selectedProto.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className="px-2.5 py-1.5 rounded bg-[#07090e] border border-white/5 flex items-center justify-between text-[10px]"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold ${
                          chk.passed
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                            : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                        }`}
                      >
                        {chk.passed ? '✓' : '✕'}
                      </span>
                      <span className="font-mono px-1.5 py-0.2 rounded bg-white/5 text-indigo-300 text-[9px]">
                        {chk.subsystem}
                      </span>
                      <span className="text-white font-medium">{chk.name}</span>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-[9px]">
                      <span className="text-slate-400">{chk.detail}</span>
                      <span className="text-emerald-400 w-14 text-right">{chk.durationMs} ms</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom Approval & Auto-Route Bar */}
            <div className="pt-1 flex items-center justify-between gap-3">
              <div className="text-[10px] font-mono text-slate-400">
                {allChecksPassed ? (
                  <span className="text-emerald-400">
                    ✓ All 5 verification stages passed. Ready to route automatically to Main Project.
                  </span>
                ) : (
                  <span className="text-rose-400">
                    ⚠ Verification checks failed. Fix parameters before routing to Main Project.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {selectedProto.status === 'routed' && selectedProto.id !== 'proto-ae-timeline-core' && (
                  <button
                    onClick={handleRollback}
                    className="px-3 py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                  >
                    <i className="fa-solid fa-rotate-left text-[10px]"></i>
                    <span>Rollback from Main Project</span>
                  </button>
                )}

                <button
                  onClick={handleApproveAndRoute}
                  disabled={!allChecksPassed || isTesting}
                  className={`px-4 py-1.5 rounded font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                    allChecksPassed
                      ? 'bg-gradient-to-r from-emerald-400 to-sky-400 text-slate-950 hover:brightness-110 shadow-[0_0_20px_rgba(16,185,129,0.35)]'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <i className="fa-solid fa-route text-[10px]"></i>
                  <span>
                    {selectedProto.status === 'routed'
                      ? 'Re-Sync & Route to Main Project'
                      : 'Approve & Route to Main Project'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

PrototypeTesterModal.displayName = 'PrototypeTesterModal';
export default PrototypeTesterModal;
