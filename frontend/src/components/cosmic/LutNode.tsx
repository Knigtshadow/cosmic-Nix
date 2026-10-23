import React, { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon.tsx';
import { apiClient, type LutInfo } from '@/api/api-client.ts';
import { parseCube, parse3dl } from '@/color/cube-lut.ts';
import type { Compositor } from '@/rendering/compositor.ts';

/* ── LUT Grade Node ─────────────────────────────────────────────────────
   Color-grading node that applies a .cube/.3dl LUT from the library to the
   composited frame as a full-screen post-process pass (resolve colour
   pipeline: input transform → grade → output transform). Input (blue) →
   Output (blue).
   ────────────────────────────────────────────────────────────────────────

   Drives the compositor's LutStage (`setLut` + `setLutIntensity`) for the
   selected LUT. Pass the compositor instance to wire it; without one the
   node stays inert (standalone style, same as LumetriNode).
   ──────────────────────────────────────────────────────────────────────── */

export interface LutNodeProps {
  /** The compositor whose LutStage this node drives. */
  compositor?: Compositor;
}

/** Map the 0-100 UI intensity to the 0-1 compositor value. */
export function toCompositorIntensity(intensity: number): number {
  return Math.min(1, Math.max(0, intensity / 100));
}

export const LutNode: React.FC<LutNodeProps> = ({ compositor }) => {
  const [luts, setLuts] = useState<LutInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>('none');
  const [intensity, setIntensity] = useState(60);

  // Load the LUT library once on mount (GET /api/lut/library).
  useEffect(() => {
    setLoading(true);
    setError(null);
    apiClient
      .listLuts()
      .then((res) => {
        if (res.success) setLuts(res.luts ?? []);
        else setError('LUT library unavailable');
      })
      .catch(() => setError('Could not load LUT library'))
      .finally(() => setLoading(false));
  }, []);

  const selectedLut = luts.find((lut) => lut.name === selected) ?? null;

  /** Apply (or clear) the selected LUT through the compositor's LutStage. */
  const applyLut = async (lut: LutInfo | null) => {
    if (compositor) {
      if (lut) {
        try {
          // Fetch the raw LUT text, then parse it into a CubeLut so
          // setLut() can build the GPU texture.
          const text = await apiClient.fetchLutText(lut.path);
          const cubeLut = lut.format === '3dl' ? parse3dl(text) : parseCube(text);
          compositor.setLut(cubeLut);
          compositor.setLutIntensity(toCompositorIntensity(intensity));
        } catch {
          setError('Could not parse the selected LUT');
        }
      } else {
        compositor.setLut(null);
        compositor.setLutIntensity(0);
      }
    } else {
      setError(lut ? undefined : 'No compositor wired');
    }
  };

  const pickLut = (name: string) => {
    setSelected(name);
    applyLut(name === 'none' ? null : luts.find((lut) => lut.name === name) ?? null);
  };

  const onChangeIntensity = (value: number) => {
    setIntensity(value);
    if (compositor && selectedLut) {
      compositor.setLutIntensity(toCompositorIntensity(value));
    }
  };

  return (
    <div className="node" style={{ left: '1000px', top: '620px', width: '280px' }}>
      <div className="node-glow-top glow-blue" />
      <div className="node-header">
        <div className="flex items-center gap-2">
          <Icon name="droplet" size={14} className="text-blue-400" />
          LUT Grade
        </div>
      </div>
      <div className="px-1.5 pb-1.5">
        {/* In/Out bar */}
        <div className="bg-[#1C1C1C] border-y border-[#282828] px-3 py-2.5 flex items-center justify-between relative">
          <div className="flex items-center gap-2">
            <div className="node-dot dot-blue" />
            <span className="text-[10px] text-[#888]">in</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-[#888]">out</span>
            <div className="node-dot dot-blue" />
          </div>
          <div id="port-in-fx" className="port port-in dot-blue" style={{ top: '50%' }} />
          <div id="port-out-fx" className="port port-out dot-blue" style={{ top: '50%' }} />
        </div>

        {/* LUT library picker */}
        <div className="p-3">
          <div className="mb-2">
            <label className="text-[8px] text-[#777] block mb-1">LUT</label>
            <select
              value={selected}
              onChange={(e) => pickLut(e.target.value)}
              disabled={loading}
              className="w-full bg-[#0d0f12] border border-[#282828] rounded px-2 py-1.5 text-[11px] text-white outline-none focus:border-[#6366f1] cursor-pointer"
            >
              <option value="none">None</option>
              {luts.map((lut) => (
                <option key={lut.name} value={lut.name}>
                  {lut.title ?? lut.name} ({lut.size ?? '?'})
                </option>
              ))}
            </select>
            {loading && <div className="text-[8px] text-[#777] mt-1">Loading library…</div>}
          </div>

          {/* Intensity */}
          <div className="flex items-center gap-2 mt-2">
            <span className="text-[8px] text-[#777] w-10">Intensity</span>
            <input
              type="range"
              min={0}
              max={100}
              value={intensity}
              onChange={(e) => onChangeIntensity(Number(e.target.value))}
              className="flex-1"
            />
            <span className="font-mono text-[9px] text-[#94a3b8] w-12 text-right">
              {intensity}
            </span>
          </div>

          {/* Actions */}
          <div className="flex gap-2 mt-2">
            <button
              onClick={() => applyLut(null)}
              disabled={!selectedLut}
              className="flex-1 py-1 rounded border border-[#282828] text-[9px] text-[#94a3b8] hover:text-white hover:border-[#6366f1] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Clear
            </button>
            <button
              onClick={() => applyLut(selectedLut)}
              disabled={!selectedLut}
              className="flex-1 py-1 rounded border border-[#282828] text-[9px] text-[#94a3b8] hover:text-white hover:border-green-500 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
      {error && <div className="text-[8px] text-red-400 mt-1">{error}</div>}
    </div>
  );
};
