import React, { useState } from 'react';

interface RestApiTesterModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RestApiTesterModal: React.FC<RestApiTesterModalProps> = ({ isOpen, onClose }) => {
  const [endpoint, setEndpoint] = useState('/api/projects/current');
  const [method, setMethod] = useState<'GET' | 'POST' | 'PUT' | 'DELETE'>('GET');
  const [requestBody, setRequestBody] = useState('{\n  "mode": "benchmark"\n}');
  const [isLoading, setIsLoading] = useState(false);
  const [response, setResponse] = useState<{ status: number; ms: number; data: string } | null>(null);

  if (!isOpen) return null;

  const handleSend = async () => {
    setIsLoading(true);
    setResponse(null);
    const t0 = performance.now();
    try {
      const options: RequestInit = {
        method,
        headers: { 'Content-Type': 'application/json' },
      };
      if (method !== 'GET') {
        options.body = requestBody;
      }
      const res = await fetch(endpoint, options);
      const ms = Math.round(performance.now() - t0);
      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Keep text as-is
      }
      setResponse({
        status: res.status,
        ms,
        data: formatted,
      });
    } catch (err: unknown) {
      const ms = Math.round(performance.now() - t0);
      setResponse({
        status: 500,
        ms,
        data: `Request Failed: ${String(err)}`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const presetRoutes = [
    { label: 'Current Project', method: 'GET', url: '/api/projects/current' },
    { label: 'Prototypes List', method: 'GET', url: '/api/prototypes' },
    { label: 'Evaluate Timeline (C++)', method: 'POST', url: '/api/timeline/evaluate', body: '{\n  "keys": [\n    {"time": 0.0, "value": 0.0, "out_tan_x": 0.33, "out_tan_y": 0.0},\n    {"time": 2.0, "value": 100.0, "in_tan_x": 1.67, "in_tan_y": 100.0}\n  ],\n  "time": 1.0\n}' },
    { label: 'Health Check', method: 'GET', url: '/api/health' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-[#0b0e15] border border-white/20 rounded-xl p-5 space-y-4 shadow-2xl text-xs">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-400">
              <i className="fa-solid fa-network-wired text-[11px]"></i>
            </div>
            <div>
              <span className="font-bold text-white text-sm">Flask REST API Live Mock Tester</span>
              <p className="text-[10px] text-slate-400 font-mono">Backend Target: http://127.0.0.1:5000</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer text-sm"
          >
            ✕
          </button>
        </div>

        {/* Quick Route Presets */}
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9px]">
          <span className="text-slate-500 mr-1">Presets:</span>
          {presetRoutes.map((p) => (
            <button
              key={p.url}
              onClick={() => {
                setEndpoint(p.url);
                setMethod(p.method as any);
                if (p.body) setRequestBody(p.body);
              }}
              className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white cursor-pointer transition-all"
            >
              <span className="text-sky-400 font-bold mr-1">{p.method}</span>
              <span>{p.label}</span>
            </button>
          ))}
        </div>

        {/* Request Input Bar */}
        <div className="flex items-center gap-2">
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as any)}
            className="bg-[#05070a] border border-white/15 rounded px-2.5 py-1.5 text-white font-mono font-bold outline-none cursor-pointer"
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
            <option value="DELETE">DELETE</option>
          </select>

          <input
            type="text"
            value={endpoint}
            onChange={(e) => setEndpoint(e.target.value)}
            className="flex-1 bg-[#05070a] border border-white/15 rounded px-3 py-1.5 text-sky-300 font-mono text-xs outline-none"
            placeholder="/api/..."
          />

          <button
            onClick={handleSend}
            disabled={isLoading}
            className="px-4 py-1.5 rounded bg-gradient-to-r from-indigo-500 to-sky-400 text-slate-950 font-bold font-sans cursor-pointer hover:brightness-110 flex items-center gap-1.5 shadow-md"
          >
            <i className="fa-solid fa-bolt text-[10px]"></i>
            <span>{isLoading ? 'Firing...' : 'Send Request'}</span>
          </button>
        </div>

        {/* Body (if not GET) */}
        {method !== 'GET' && (
          <div>
            <label className="text-slate-400 block text-[10px] font-mono mb-1">
              JSON Request Payload:
            </label>
            <textarea
              rows={4}
              value={requestBody}
              onChange={(e) => setRequestBody(e.target.value)}
              className="w-full bg-[#05070a] border border-white/15 rounded p-2 text-slate-300 font-mono text-[10px] outline-none"
            />
          </div>
        )}

        {/* Response Panel */}
        {response && (
          <div className="p-3 rounded-lg bg-[#05070a] border border-white/10 space-y-2 font-mono">
            <div className="flex items-center justify-between text-[10px]">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded font-bold ${
                    response.status < 400
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                  }`}
                >
                  HTTP {response.status}
                </span>
                <span className="text-slate-400">{response.ms} ms latency</span>
              </div>
              <button
                onClick={() => navigator.clipboard.writeText(response.data)}
                className="hover:text-white text-slate-400 text-[9px] cursor-pointer"
              >
                Copy Response
              </button>
            </div>

            <pre className="p-2.5 rounded bg-[#020406] border border-white/5 text-[9px] text-emerald-300 max-h-56 overflow-y-auto leading-relaxed">
              {response.data}
            </pre>
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-white/10">
          <button
            onClick={onClose}
            className="px-4 py-1 rounded bg-white/10 text-white hover:bg-white/20 cursor-pointer font-sans"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
