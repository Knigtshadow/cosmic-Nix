import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import type { Clip } from '@/types/core';
import { AE_LABEL_COLORS } from '../timeline/types';
import { AepProjectImporter } from '@/engine/AepProjectImporter';
import { probeMediaMetadata } from '@/engine/MediaProbe';
import AppLogo from '../AppLogo';

interface ProjectBinFolder {
  id: string;
  name: string;
  custom?: boolean;
}

interface PersistedBinsState {
  folders: ProjectBinFolder[];
  itemFolderMap: Record<string, string>;
  bpc: 8 | 16 | 32;
}

const LS_BINS_KEY = 'cosmicnex.projectBins.v1';

const DEFAULT_FOLDERS: ProjectBinFolder[] = [
  { id: 'bin-comps', name: '01_Compositions' },
  { id: 'bin-footage', name: '02_Footage' },
  { id: 'bin-audio', name: '03_Audio' },
  { id: 'bin-solids', name: '04_Solids & Titles' },
];

function loadBinsState(): PersistedBinsState {
  try {
    const raw = window.localStorage.getItem(LS_BINS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedBinsState>;
      const folders = Array.isArray(parsed.folders) && parsed.folders.length > 0 ? parsed.folders : DEFAULT_FOLDERS;
      const itemFolderMap = parsed.itemFolderMap && typeof parsed.itemFolderMap === 'object' ? parsed.itemFolderMap : {};
      const bpc = parsed.bpc === 16 || parsed.bpc === 32 ? parsed.bpc : 8;
      return { folders, itemFolderMap, bpc };
    }
  } catch {
    /* ignore malformed storage */
  }
  return { folders: DEFAULT_FOLDERS, itemFolderMap: {}, bpc: 8 };
}

function defaultFolderForClip(clip: Clip): string {
  if (clip.type === 'audio') return 'bin-audio';
  if (clip.type === 'text' || clip.type === 'solid' || clip.type === 'shape' || clip.type === 'null' || clip.type === 'adjustment') {
    return 'bin-solids';
  }
  return 'bin-footage';
}

function typeShortLabel(kind: 'comp' | Clip['type']): string {
  switch (kind) {
    case 'comp': return 'COMP';
    case 'video': return 'VID';
    case 'image': return 'IMG';
    case 'audio': return 'AUD';
    case 'text': return 'TXT';
    case 'shape': return 'SHP';
    case 'null': return 'NUL';
    case 'adjustment': return 'ADJ';
    default: return 'SLD';
  }
}

const TinyIcon: React.FC<{ kind: 'folder' | 'comp' | Clip['type']; color?: string }> = ({ kind, color = '#c084fc' }) => {
  if (kind === 'folder') {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.35" aria-hidden="true">
        <path d="M1.8 3.5h4.3l1.4 1.5h6.7v7.5a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1v-9Z" fill="rgba(168,85,247,0.14)" />
      </svg>
    );
  }
  if (kind === 'comp') {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.3" aria-hidden="true">
        <rect x="1.8" y="2.5" width="12.4" height="11" rx="1.6" />
        <path d="M5 6.2h6M5 9.8h6M8 3.2v9.6" strokeOpacity="0.7" />
      </svg>
    );
  }
  if (kind === 'audio') {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.35" aria-hidden="true">
        <path d="M2.5 9.5v-3M5.2 11.8V4.2M8 13.5v-11M10.8 11.4V4.6M13.5 9.5v-3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'text') {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.45" aria-hidden="true">
        <path d="M3 3.5h10M8 3.5v9M5.8 12.5h4.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'solid' || kind === 'shape' || kind === 'null' || kind === 'adjustment') {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.3" aria-hidden="true">
        <rect x="3" y="3" width="10" height="10" rx="1.5" fill={color} fillOpacity="0.22" />
      </svg>
    );
  }
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.3" aria-hidden="true">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M4.8 3v10M11.2 3v10M2 6.3h2.8M2 9.7h2.8M11.2 6.3H14M11.2 9.7H14" strokeOpacity="0.75" />
    </svg>
  );
};

export interface AeProjectTreeItem {
  id: string;
  folderId: string;
  name: string;
  kind: 'comp' | Clip['type'];
  info: string;
  color: string;
  clip?: Clip;
}

export const AeProjectPanel: React.FC = () => {
  const composition = useStudioStore((s) => s.composition);
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const setSelectedClipId = useStudioStore((s) => s.setSelectedClipId);
  const updateClip = useStudioStore((s) => s.updateClip);
  const removeClip = useStudioStore((s) => s.removeClip);
  const addClipToTrack = useStudioStore((s) => s.addClipToTrack);
  const ingestMediaFile = useStudioStore((s) => s.ingestMediaFile);
  const loadImportedProject = useStudioStore((s) => s.loadImportedProject);
  const setNodeParams = useStudioStore((s) => s.setNodeParams);
  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    for (const file of Array.from(fileList)) {
      const lower = file.name.toLowerCase();
      try {
        if (lower.endsWith('.cnix') || lower.endsWith('.json')) {
          const text = await file.text();
          loadImportedProject(AepProjectImporter.parseCnix(text, file.name));
          continue;
        }
        if (lower.endsWith('.aepx')) {
          const text = await file.text();
          loadImportedProject(AepProjectImporter.parseAepxXml(text, file.name));
          continue;
        }
        if (lower.endsWith('.aep')) {
          const buf = await file.arrayBuffer();
          loadImportedProject(AepProjectImporter.parseAepBinary(new Uint8Array(buf), file.name));
          continue;
        }
      } catch {
        /* fallback below if project parse fails */
      }
      const extMatch = file.name.match(/(\.[^.]+)$/);
      const ext = extMatch ? extMatch[1].toLowerCase() : '.mp4';
      const nativePath = (file as unknown as { path?: string }).path;
      const url = nativePath && nativePath.length > 0 ? nativePath : URL.createObjectURL(file);
      const meta = await probeMediaMetadata(url, ext, composition.fps);
      addClipToTrack({ name: file.name, path: url, ext, meta }, undefined, usePlayheadStore.getState().currentFrame);
    }
  };

  const [bins, setBins] = useState<PersistedBinsState>(() => loadBinsState());
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    'bin-comps': true,
    'bin-footage': true,
    'bin-audio': true,
    'bin-solids': true,
  });
  const [selectedNodeId, setSelectedNodeId] = useState<string>(selectedClipId || 'comp-root');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'comp' | 'footage' | 'audio' | 'solid'>('all');
  const [sortAsc, setSortAsc] = useState(true);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropFolderId, setDropFolderId] = useState<string | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedClipId) setSelectedNodeId(selectedClipId);
  }, [selectedClipId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LS_BINS_KEY, JSON.stringify(bins));
    } catch {
      /* ignore storage quota errors */
    }
  }, [bins]);

  useEffect(() => {
    if (renamingFolderId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingFolderId]);

  const fps = Math.max(1, composition.fps);

  const items = useMemo<AeProjectTreeItem[]>(() => {
    const validFolderIds = new Set(bins.folders.map((f) => f.id));
    const compFolder = validFolderIds.has(bins.itemFolderMap['comp-root'])
      ? bins.itemFolderMap['comp-root']
      : 'bin-comps';

    const compItem: AeProjectTreeItem = {
      id: 'comp-root',
      folderId: compFolder,
      name: composition.name,
      kind: 'comp',
      info: `${composition.width}×${composition.height}`,
      color: '#a855f7',
    };

    const clipItems: AeProjectTreeItem[] = clips.map((c) => {
      const assigned = bins.itemFolderMap[c.id];
      const fallback = defaultFolderForClip(c);
      const folderId = validFolderIds.has(assigned) ? assigned : (validFolderIds.has(fallback) ? fallback : bins.folders[0].id);
      return {
        id: c.id,
        folderId,
        name: c.name,
        kind: c.type,
        info: `${(c.durationFrames / fps).toFixed(1)}s`,
        color: c.labelColor || '#a855f7',
        clip: c,
      };
    });

    const q = searchQuery.trim().toLowerCase();
    const filtered = [compItem, ...clipItems].filter((item) => {
      if (q && !item.name.toLowerCase().includes(q) && !typeShortLabel(item.kind).toLowerCase().includes(q)) {
        return false;
      }
      if (typeFilter === 'comp') return item.kind === 'comp';
      if (typeFilter === 'footage') return item.kind === 'video' || item.kind === 'image';
      if (typeFilter === 'audio') return item.kind === 'audio';
      if (typeFilter === 'solid') return item.kind === 'text' || item.kind === 'solid' || item.kind === 'shape' || item.kind === 'null' || item.kind === 'adjustment';
      return true;
    });

    filtered.sort((a, b) => {
      const cmp = a.name.localeCompare(b.name);
      return sortAsc ? cmp : -cmp;
    });
    return filtered;
  }, [bins.folders, bins.itemFolderMap, composition.name, composition.width, composition.height, clips, fps, searchQuery, typeFilter, sortAsc]);

  const activeItem = items.find((i) => i.id === selectedNodeId) ?? items.find((i) => i.id === selectedClipId) ?? items[0] ?? null;
  const activeFolder = bins.folders.find((f) => f.id === selectedNodeId) ?? null;

  const createNewFolder = () => {
    const id = `bin-custom-${Date.now().toString(36)}`;
    const num = bins.folders.filter((f) => f.custom).length + 1;
    const name = `Folder_${num}`;
    setBins((prev) => ({
      ...prev,
      folders: [...prev.folders, { id, name, custom: true }],
    }));
    setExpanded((prev) => ({ ...prev, [id]: true }));
    setSelectedNodeId(id);
    setRenamingFolderId(id);
    setRenameDraft(name);
  };

  const commitFolderRename = () => {
    if (!renamingFolderId) return;
    const clean = renameDraft.trim();
    if (clean) {
      setBins((prev) => ({
        ...prev,
        folders: prev.folders.map((f) => (f.id === renamingFolderId ? { ...f, name: clean } : f)),
      }));
    }
    setRenamingFolderId(null);
  };

  const moveItemToFolder = (itemId: string, folderId: string) => {
    setBins((prev) => ({
      ...prev,
      itemFolderMap: { ...prev.itemFolderMap, [itemId]: folderId },
    }));
    setExpanded((prev) => ({ ...prev, [folderId]: true }));
  };

  const cycleLabelColor = (clip: Clip) => {
    const cur = (clip.labelColor || '').toLowerCase();
    const idx = AE_LABEL_COLORS.findIndex((c) => c.hex === cur);
    const next = AE_LABEL_COLORS[(idx + 1) % AE_LABEL_COLORS.length];
    updateClip(clip.id, { labelColor: next.hex });
  };

  const cycleBpc = () => {
    const next = bins.bpc === 8 ? 16 : bins.bpc === 16 ? 32 : 8;
    setBins((prev) => ({ ...prev, bpc: next }));
    setNodeParams({ bitDepth: next });
  };

  const handleDeleteSelected = () => {
    if (activeFolder?.custom) {
      setBins((prev) => {
        const cleanedMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(prev.itemFolderMap)) {
          if (v !== activeFolder.id) cleanedMap[k] = v;
        }
        return {
          ...prev,
          folders: prev.folders.filter((f) => f.id !== activeFolder.id),
          itemFolderMap: cleanedMap,
        };
      });
      setSelectedNodeId('comp-root');
      return;
    }
    if (activeItem?.clip) {
      removeClip(activeItem.clip.id);
      setSelectedNodeId('comp-root');
    }
  };

  return (
    <div className="ae-proj-panel">
      {/* 1. Compact Poster Thumbnail & Metadata Header (AE Project Top Preview) */}
      <div className="ae-proj-preview">
        <div
          className="ae-proj-thumb"
          style={{
            background: activeFolder
              ? 'rgba(168,85,247,0.14)'
              : activeItem?.kind === 'comp'
                ? 'radial-gradient(circle at 35% 30%, #6d28d9, #120d22)'
                : `linear-gradient(135deg, ${activeItem?.color || '#a855f7'}33, #0b0d14)`,
            borderColor: `${activeFolder ? '#a855f7' : (activeItem?.color || '#a855f7')}55`,
          }}
        >
          {activeItem?.kind === 'comp' ? (
            <AppLogo size={18} gradientId="cxProjPreviewLogo" />
          ) : (
            <TinyIcon
              kind={activeFolder ? 'folder' : (activeItem?.kind ?? 'comp')}
              color={activeFolder ? '#c084fc' : (activeItem?.color || '#c084fc')}
            />
          )}
        </div>
        <div className="ae-proj-meta">
          <div className="ae-proj-meta-name" title={activeFolder ? activeFolder.name : activeItem?.name}>
            {activeFolder ? activeFolder.name : (activeItem?.name || composition.name)}
          </div>
          <div className="ae-proj-meta-sub">
            {activeFolder
              ? `${items.filter((i) => i.folderId === activeFolder.id).length} items · Bin`
              : activeItem?.kind === 'comp'
                ? `${composition.width}×${composition.height} · ${composition.fps} fps · ${(composition.durationFrames / fps).toFixed(1)}s`
                : activeItem?.clip
                  ? `${typeShortLabel(activeItem.kind)} · ${activeItem.info} · @${activeItem.clip.startFrame}f`
                  : 'Empty'}
          </div>
        </div>
      </div>

      {/* 2. Search & Compact Type Filter Chips */}
      <div className="ae-proj-toolbar">
        <input
          type="text"
          className="ae-proj-search"
          placeholder="Search bins, comps, footage…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <div className="ae-proj-filters">
          {([
            ['all', 'All'],
            ['comp', 'Comp'],
            ['footage', 'Foot'],
            ['audio', 'Aud'],
            ['solid', 'Type'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`ae-proj-filter-btn ${typeFilter === key ? 'is-on' : ''}`}
              onClick={() => setTypeFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Column Headings + Scrollable Hierarchical Folder/File Browser */}
      <div className="ae-proj-tree">
        <div className="ae-proj-colhead">
          <span className="ae-proj-col-lbl" title="Label Color">▪</span>
          <button
            type="button"
            className="ae-proj-col-name"
            onClick={() => setSortAsc((v) => !v)}
            title="Sort by Name"
          >
            Name {sortAsc ? '▴' : '▾'}
          </button>
          <span className="ae-proj-col-type">Type</span>
          <span className="ae-proj-col-info">Info</span>
        </div>

        <div className="ae-proj-rows">
          {bins.folders.map((folder) => {
            const folderItems = items.filter((i) => i.folderId === folder.id);
            const isOpen = Boolean(expanded[folder.id]) || searchQuery.trim().length > 0;
            const isDrop = dropFolderId === folder.id;
            const isSel = selectedNodeId === folder.id;

            return (
              <React.Fragment key={folder.id}>
                <div
                  className={`ae-proj-row ae-proj-row--folder ${isSel ? 'is-selected' : ''} ${isDrop ? 'is-drop-target' : ''}`}
                  onClick={() => setSelectedNodeId(folder.id)}
                  onDoubleClick={() => {
                    if (folder.custom) {
                      setRenamingFolderId(folder.id);
                      setRenameDraft(folder.name);
                    } else {
                      setExpanded((prev) => ({ ...prev, [folder.id]: !isOpen }));
                    }
                  }}
                  onDragOver={(e) => {
                    if (!draggingId) return;
                    e.preventDefault();
                    if (dropFolderId !== folder.id) setDropFolderId(folder.id);
                  }}
                  onDragLeave={() => {
                    if (dropFolderId === folder.id) setDropFolderId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.getData('text/plain') || draggingId;
                    if (dropped) moveItemToFolder(dropped, folder.id);
                    setDropFolderId(null);
                    setDraggingId(null);
                  }}
                >
                  <button
                    type="button"
                    className="ae-proj-caret"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpanded((prev) => ({ ...prev, [folder.id]: !isOpen }));
                    }}
                  >
                    {isOpen ? '▾' : '▸'}
                  </button>
                  <TinyIcon kind="folder" color="#c084fc" />
                  {renamingFolderId === folder.id ? (
                    <input
                      ref={renameInputRef}
                      className="ae-proj-rename"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={commitFolderRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitFolderRename();
                        if (e.key === 'Escape') setRenamingFolderId(null);
                      }}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <span className="ae-proj-name">{folder.name}</span>
                  )}
                  <span className="ae-proj-count">{folderItems.length}</span>
                </div>

                {isOpen &&
                  folderItems.map((item) => {
                    const rowSel =
                      item.kind === 'comp'
                        ? selectedNodeId === item.id
                        : selectedClipId === item.id || selectedNodeId === item.id;
                    return (
                      <div
                        key={item.id}
                        draggable
                        className={`ae-proj-row ae-proj-row--item ${rowSel ? 'is-selected' : ''}`}
                        onDragStart={(e) => {
                          setDraggingId(item.id);
                          e.dataTransfer.setData('text/plain', item.id);
                        }}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDropFolderId(null);
                        }}
                        onClick={() => {
                          setSelectedNodeId(item.id);
                          if (item.clip) setSelectedClipId(item.clip.id);
                        }}
                        onDoubleClick={() => {
                          if (item.kind === 'comp') {
                            window.dispatchEvent(new CustomEvent('cx:home', { detail: 'new-comp' }));
                          } else if (item.clip) {
                            setSelectedClipId(item.clip.id);
                            setCurrentFrame(item.clip.startFrame);
                          }
                        }}
                      >
                        <button
                          type="button"
                          className="ae-proj-swatch"
                          style={{ backgroundColor: item.color }}
                          title={item.clip ? 'Click to cycle label color' : 'Composition label'}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (item.clip) cycleLabelColor(item.clip);
                          }}
                        />
                        <TinyIcon kind={item.kind} color={item.color} />
                        <span className="ae-proj-name" title={item.name}>{item.name}</span>
                        <span className="ae-proj-type">{typeShortLabel(item.kind)}</span>
                        <span className="ae-proj-info">{item.info}</span>
                      </div>
                    );
                  })}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* 4. Bottom After Effects Action Footer (New Folder, New Comp, Import, bpc, Delete) */}
      <div className="ae-proj-footer">
        <button type="button" className="ae-proj-foot-btn" title="Create a New Folder" onClick={createNewFolder}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35">
            <path d="M1.8 3.5h4l1.3 1.4h6.9v7.6a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1v-9Z" />
            <path d="M8 7v4M6 9h4" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          className="ae-proj-foot-btn"
          title="Create a New Composition (Ctrl+N)"
          onClick={() => window.dispatchEvent(new CustomEvent('cx:home', { detail: 'new-comp' }))}
        >
          <TinyIcon kind="comp" color="currentColor" />
        </button>
        <input
          ref={importInputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          accept=".mp4,.mov,.webm,.mkv,.avi,.wav,.mp3,.ogg,.png,.jpg,.jpeg,.webp,.svg,.aep,.aepx,.cnix,.json"
          onChange={(e) => {
            void handleImportFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="ae-proj-foot-btn"
          title="Import Media / .aep / .cnix (Ctrl+I)"
          onClick={() => importInputRef.current?.click()}
          onContextMenu={(e) => {
            e.preventDefault();
            window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'media-browser' }));
          }}
        >
          ↑
        </button>

        <button
          type="button"
          className="ae-proj-bpc"
          title="Project Color Depth — Click to cycle 8 / 16 / 32 bpc"
          onClick={cycleBpc}
        >
          {bins.bpc} bpc
        </button>

        <button
          type="button"
          className="ae-proj-foot-btn is-danger"
          style={{ marginLeft: 'auto' }}
          disabled={!activeFolder?.custom && !activeItem?.clip}
          title={activeFolder?.custom ? 'Delete Selected Custom Folder' : 'Delete Selected Layer / Footage'}
          onClick={handleDeleteSelected}
        >
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M3 4.5h10M6 4.5V3h4v1.5M5 4.5v8.5h6V4.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
};

export default AeProjectPanel;
