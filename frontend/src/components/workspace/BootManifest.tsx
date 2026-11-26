import React from 'react';
import type { BootItem } from '@/hooks/useBootManifest';

/* After-Effects-style live boot console: every engine / tool / effect / model
   streams in with its real readiness state while the app loads in background. */

const STATUS_GLYPH: Record<BootItem['status'], string> = {
  loading: '◌',
  ready: '●',
  partial: '◐',
  missing: '○',
};

const STATUS_WORD: Record<BootItem['status'], string> = {
  loading: 'LOADING',
  ready: 'READY',
  partial: 'PARTIAL',
  missing: 'OFFLINE',
};

export const BootManifest: React.FC<{ items: BootItem[] }> = ({ items }) => {
  const groups = React.useMemo(() => {
    const map = new Map<string, BootItem[]>();
    for (const it of items) {
      const arr = map.get(it.group) || [];
      arr.push(it);
      map.set(it.group, arr);
    }
    return Array.from(map.entries());
  }, [items]);

  return (
    <div className="cx-boot-manifest" role="log" aria-live="polite" aria-label="Boot manifest">
      {groups.map(([group, rows]) => (
        <div key={group} className="cx-boot-group">
          <div className="cx-boot-group-head">{group}</div>
          {rows.map((it) => (
            <div key={it.id} className={`cx-boot-row is-${it.status}`}>
              <span className="cx-boot-glyph">{STATUS_GLYPH[it.status]}</span>
              <span className="cx-boot-label">{it.label}</span>
              <span className="cx-boot-detail">{it.detail}</span>
              <span className="cx-boot-status">{STATUS_WORD[it.status]}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

export default BootManifest;
