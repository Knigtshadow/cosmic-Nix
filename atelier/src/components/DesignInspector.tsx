import React, { useState, useMemo, useCallback } from 'react';
import { useAtelierStore } from '../stores/atelierStore.ts';

export const DesignInspector: React.FC = () => {
  const { elements, selectedElementId, updateElement } = useAtelierStore();

  const [activeTab, setActiveTab] = useState<'design' | 'backend'>('design');
  const [copiedCode, setCopiedCode] = useState(false);

  // Live Test Endpoint State
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ status: number; ms: number; data: string } | null>(null);

  const selectedEl = useMemo(
    () => elements.find((el) => el.id === selectedElementId) || null,
    [elements, selectedElementId]
  );

  const handleTestEndpoint = async (endpoint?: string, method?: string) => {
    const url = endpoint || '/api/projects/current';
    setIsTesting(true);
    setTestResult(null);
    const t0 = performance.now();
    try {
      const res = await fetch(url, {
        method: method || 'GET',
        headers: { 'Content-Type': 'application/json' },
      });
      const ms = Math.round(performance.now() - t0);
      const json = await res.json();
      setTestResult({
        status: res.status,
        ms,
        data: JSON.stringify(json, null, 2),
      });
    } catch (err: unknown) {
      const ms = Math.round(performance.now() - t0);
      setTestResult({
        status: 500,
        ms,
        data: String(err),
      });
    } finally {
      setIsTesting(false);
    }
  };

  // Generate TSX Code
  const generatedCode = useMemo(() => {
    if (!selectedEl) {
      return '// Select an element or frame to generate production React/Tailwind code.';
    }

    const { type, name, fill, stroke, strokeWidth, borderRadius, opacity, textContent, fontSize, textColor, fontFamily, backendEndpoint, backendMethod } = selectedEl;
    const borderCls = strokeWidth > 0 ? `border border-[${stroke}]` : '';
    const fontCls = fontFamily === 'mono' ? 'font-mono' : 'font-sans';
    const radiusCls = borderRadius >= 8 ? 'rounded-lg' : borderRadius >= 4 ? 'rounded' : 'rounded-none';

    return `import React from 'react';

/* ── Generated Component: ${name} (${type.toUpperCase()}) ──
   Backend Route: ${backendMethod || 'GET'} ${backendEndpoint || '/api/action'}
   ────────────────────────────────────────────────────────── */
export const ${name.replace(/[^a-zA-Z0-9]/g, '') || 'CustomWidget'}: React.FC = () => {
  const handleClick = async () => {
    ${backendEndpoint ? `try {
      const res = await fetch('${backendEndpoint}', { method: '${backendMethod || 'POST'}' });
      const data = await res.json();
      console.log('Backend response:', data);
    } catch (err) {
      console.error(err);
    }` : `console.log('Action triggered on ${name}');`}
  };

  return (
    <div
      style={{
        width: '${selectedEl.width}px',
        height: '${selectedEl.height}px',
        backgroundColor: '${fill}',
        opacity: ${opacity},
      }}
      className="${radiusCls} ${borderCls} ${fontCls} p-2 flex items-center justify-between text-[${fontSize || 12}px] text-[${textColor || '#f8fafc'}] shadow-lg"
    >
      ${type === 'button' ? `<button onClick={handleClick} className="w-full h-full font-bold cursor-pointer hover:brightness-110">
        ${textContent || 'Action'}
      </button>` : type === 'input' ? `<input
        type="text"
        placeholder="${textContent || 'Enter text...'}"
        className="w-full h-full bg-transparent outline-none text-white text-[11px]"
      />` : `<span>${textContent || name}</span>`}
    </div>
  );
};`;
  }, [selectedEl]);

  const handleCopyCode = useCallback(() => {
    navigator.clipboard.writeText(generatedCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }, [generatedCode]);

  const handleDownloadTsx = () => {
    if (!selectedEl) return;
    const blob = new Blob([generatedCode], { type: 'text/typescript' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedEl.name.replace(/[^a-zA-Z0-9]/g, '') || 'Widget'}.tsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="w-72 bg-[#090c12] border-l border-white/[0.08] flex flex-col shrink-0 min-h-0 text-xs select-none">
      {/* Header Tabs */}
      <div className="h-8 border-b border-white/[0.08] flex items-center bg-[#06080d] shrink-0 text-[10px] font-semibold">
        <button
          onClick={() => setActiveTab('design')}
          className={`flex-1 h-full border-b-2 cursor-pointer transition-all ${
            activeTab === 'design'
              ? 'border-sky-400 text-white font-bold bg-white/5'
              : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Design &amp; Layout
        </button>
        <button
          onClick={() => setActiveTab('backend')}
          className={`flex-1 h-full border-b-2 cursor-pointer transition-all ${
            activeTab === 'backend'
              ? 'border-indigo-400 text-white font-bold bg-white/5'
              : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Backend &amp; Vision
        </button>
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 font-mono text-[10px]">
        {selectedEl ? (
          activeTab === 'design' ? (
            <>
              {/* Geometry */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-slate-400 uppercase tracking-wider text-[9px] font-bold">
                  <span>Transform &amp; Geometry</span>
                  <span className="text-sky-400">{selectedEl.type.toUpperCase()}</span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="text-slate-500 block">X (px)</label>
                    <input
                      type="number"
                      value={Math.round(selectedEl.x)}
                      onChange={(e) => updateElement(selectedEl.id, { x: Number(e.target.value) })}
                      className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500 block">Y (px)</label>
                    <input
                      type="number"
                      value={Math.round(selectedEl.y)}
                      onChange={(e) => updateElement(selectedEl.id, { y: Number(e.target.value) })}
                      className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500 block">Width (W)</label>
                    <input
                      type="number"
                      value={Math.round(selectedEl.width)}
                      onChange={(e) => updateElement(selectedEl.id, { width: Number(e.target.value) })}
                      className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500 block">Height (H)</label>
                    <input
                      type="number"
                      value={Math.round(selectedEl.height)}
                      onChange={(e) => updateElement(selectedEl.id, { height: Number(e.target.value) })}
                      className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Layout Token Binding */}
              <div className="space-y-1.5 pt-2 border-t border-white/5">
                <span className="text-slate-400 uppercase tracking-wider text-[9px] font-bold block">
                  Layout Token Binding
                </span>
                <select
                  value={selectedEl.tokenBinding || ''}
                  onChange={(e) =>
                    updateElement(selectedEl.id, {
                      tokenBinding: (e.target.value || null) as any,
                    })
                  }
                  className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-sky-300 font-mono"
                >
                  <option value="">None (Custom Element)</option>
                  <option value="binWidth">Left Bin Width (binWidth)</option>
                  <option value="propsWidth">Right Inspector Width (propsWidth)</option>
                  <option value="timelineHeight">Bottom Timeline Height (timelineHeight)</option>
                  <option value="headerHeight">Global Header Height (headerHeight)</option>
                  <option value="accentColor">Primary Accent Color (accentColor)</option>
                </select>
                <p className="text-[8px] text-slate-500 font-sans">
                  Binding maps this element's dimensions directly to Cosmic Nix when clicking Save Design.
                </p>
              </div>

              {/* Appearance */}
              <div className="space-y-1.5 pt-2 border-t border-white/5">
                <span className="text-slate-400 uppercase tracking-wider text-[9px] font-bold block">
                  Appearance &amp; Colors
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="text-slate-500 block">Corner Radius</label>
                    <input
                      type="number"
                      value={selectedEl.borderRadius}
                      onChange={(e) => updateElement(selectedEl.id, { borderRadius: Number(e.target.value) })}
                      className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500 block">Opacity</label>
                    <input
                      type="number"
                      step={0.05}
                      min={0.05}
                      max={1}
                      value={selectedEl.opacity}
                      onChange={(e) => updateElement(selectedEl.id, { opacity: Number(e.target.value) })}
                      className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-slate-500 block">Fill Color</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={selectedEl.fill.startsWith('#') && selectedEl.fill.length === 7 ? selectedEl.fill : '#0b0d13'}
                      onChange={(e) => updateElement(selectedEl.id, { fill: e.target.value })}
                      className="w-7 h-7 rounded border border-white/20 cursor-pointer bg-transparent"
                    />
                    <input
                      type="text"
                      value={selectedEl.fill}
                      onChange={(e) => updateElement(selectedEl.id, { fill: e.target.value })}
                      className="flex-1 bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-slate-500 block">Stroke / Border Color</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={selectedEl.stroke.startsWith('#') && selectedEl.stroke.length === 7 ? selectedEl.stroke : '#242933'}
                      onChange={(e) => updateElement(selectedEl.id, { stroke: e.target.value })}
                      className="w-7 h-7 rounded border border-white/20 cursor-pointer bg-transparent"
                    />
                    <input
                      type="text"
                      value={selectedEl.stroke}
                      onChange={(e) => updateElement(selectedEl.id, { stroke: e.target.value })}
                      className="flex-1 bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Typography */}
              {(selectedEl.type === 'text' || selectedEl.type === 'button' || selectedEl.type === 'input') && (
                <div className="space-y-1.5 pt-2 border-t border-white/5">
                  <span className="text-slate-400 uppercase tracking-wider text-[9px] font-bold block">
                    Typography
                  </span>
                  <div>
                    <label className="text-slate-500 block">Text Content</label>
                    <input
                      type="text"
                      value={selectedEl.textContent || ''}
                      onChange={(e) => updateElement(selectedEl.id, { textContent: e.target.value })}
                      className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="text-slate-500 block">Font Size</label>
                      <input
                        type="number"
                        value={selectedEl.fontSize || 12}
                        onChange={(e) => updateElement(selectedEl.id, { fontSize: Number(e.target.value) })}
                        className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-500 block">Font Family</label>
                      <select
                        value={selectedEl.fontFamily || 'sans'}
                        onChange={(e) => updateElement(selectedEl.id, { fontFamily: e.target.value as any })}
                        className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                      >
                        <option value="sans">Sans-Serif (Inter)</option>
                        <option value="mono">Monospace (Fira)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Backend Vision Tab */
            <div className="space-y-3">
              <div className="p-2 rounded bg-indigo-500/10 border border-indigo-400/20 text-indigo-300">
                <i className="fa-solid fa-network-wired mr-1.5"></i>
                <span>Direct Flask Backend API Mapping &amp; Live Verification</span>
              </div>

              <div>
                <label className="text-slate-500 block">Backend Endpoint</label>
                <input
                  type="text"
                  value={selectedEl.backendEndpoint || '/api/projects'}
                  onChange={(e) => updateElement(selectedEl.id, { backendEndpoint: e.target.value })}
                  placeholder="/api/timeline/evaluate"
                  className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-sky-300 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="text-slate-500 block">HTTP Method</label>
                  <select
                    value={selectedEl.backendMethod || 'POST'}
                    onChange={(e) =>
                      updateElement(selectedEl.id, { backendMethod: e.target.value as any })
                    }
                    className="w-full bg-[#05070a] border border-white/15 rounded px-2 py-1 text-white"
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                    <option value="DELETE">DELETE</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-500 block">State</label>
                  <div className="px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-center">
                    BOUND
                  </div>
                </div>
              </div>

              <div>
                <label className="text-slate-500 block">Payload / Vision Specification</label>
                <textarea
                  rows={2}
                  value={selectedEl.backendPayloadDesc || ''}
                  onChange={(e) => updateElement(selectedEl.id, { backendPayloadDesc: e.target.value })}
                  placeholder="e.g. Dispatches timeline Bezier parameters to C++ acceleration engine"
                  className="w-full bg-[#05070a] border border-white/15 rounded p-2 text-slate-300 text-[10px]"
                />
              </div>

              {/* Live Test Fire */}
              <div className="p-2 rounded bg-[#070a10] border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">
                    Live Backend Verification
                  </span>
                  <button
                    onClick={() => handleTestEndpoint(selectedEl.backendEndpoint, selectedEl.backendMethod)}
                    disabled={isTesting}
                    className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 text-[9px] font-bold cursor-pointer"
                  >
                    {isTesting ? 'Sending...' : '⚡ Test Fire'}
                  </button>
                </div>

                {testResult && (
                  <div className="space-y-1 text-[9px]">
                    <div className="flex items-center justify-between">
                      <span className={testResult.status < 400 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        Status: {testResult.status} ({testResult.ms} ms)
                      </span>
                    </div>
                    <pre className="p-1.5 rounded bg-[#040608] border border-white/5 text-[8px] text-emerald-300 max-h-28 overflow-y-auto">
                      {testResult.data}
                    </pre>
                  </div>
                )}
              </div>

              {/* Generated TSX */}
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">
                    Generated React / TSX
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={handleDownloadTsx}
                      title="Save as Component File (.tsx)"
                      className="px-1.5 py-0.5 rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 text-[9px] font-bold cursor-pointer"
                    >
                      <i className="fa-solid fa-download mr-1"></i>.tsx
                    </button>
                    <button
                      onClick={handleCopyCode}
                      className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-[9px] font-bold cursor-pointer"
                    >
                      {copiedCode ? '✓ Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <pre className="p-2 rounded bg-[#05070a] border border-white/10 text-[9px] text-slate-300 overflow-x-auto max-h-36">
                  {generatedCode}
                </pre>
              </div>
            </div>
          )
        ) : (
          <div className="text-center py-8 text-slate-500 space-y-2">
            <i className="fa-solid fa-arrow-pointer text-2xl text-slate-600 block"></i>
            <p>Select any frame or component to inspect and configure properties.</p>
          </div>
        )}
      </div>
    </aside>
  );
};
