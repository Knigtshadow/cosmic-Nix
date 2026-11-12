import React, { useCallback, useEffect, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { MediaSourceMetadata } from '@/types/core';
import { AepProjectImporter } from '@/engine/AepProjectImporter';
import { probeMediaMetadata } from '@/engine/MediaProbe';

export interface MediaItem {
  name: string;
  path: string;
  ext: string;
  sizeBytes: number;
  modifiedAt: number;
  meta?: MediaSourceMetadata;
}

export const FALLBACK_MEDIA_FILES: MediaItem[] = [
  {
    name: 'Deep Space Suite.mp4',
    path: 'backend/uploads/Deep Space Suite.mp4',
    ext: '.mp4',
    sizeBytes: 24_850_112,
    modifiedAt: Date.now() - 3600_000,
  },
  {
    name: 'Main Titles.mov',
    path: 'backend/uploads/Main Titles.mov',
    ext: '.mov',
    sizeBytes: 14_120_448,
    modifiedAt: Date.now() - 7200_000,
  },
  {
    name: 'Nebula Plate 4K.png',
    path: 'backend/uploads/Nebula Plate 4K.png',
    ext: '.png',
    sizeBytes: 6_412_900,
    modifiedAt: Date.now() - 10800_000,
  },
  {
    name: 'Sub-Bass Drone Stem.wav',
    path: 'backend/uploads/Sub-Bass Drone Stem.wav',
    ext: '.wav',
    sizeBytes: 18_920_044,
    modifiedAt: Date.now() - 14400_000,
  },
];

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const AUDIO_EXTS = new Set(['.wav', '.mp3', '.ogg', '.flac', '.aac', '.m4a']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const PROJECT_EXTS = new Set(['.aep', '.aepx', '.cnix']);

function renderMediaBadge(ext: string): React.ReactNode {
  const lower = ext.toLowerCase();
  if (PROJECT_EXTS.has(lower)) {
    return (
      <span className="w-8 h-8 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 flex items-center justify-center text-xs font-mono font-bold shrink-0">
        PRJ
      </span>
    );
  }
  if (AUDIO_EXTS.has(lower)) {
    return (
      <span className="w-8 h-8 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center text-xs font-mono font-bold shrink-0">
        AU
      </span>
    );
  }
  if (IMAGE_EXTS.has(lower)) {
    return (
      <span className="w-8 h-8 rounded bg-purple-500/15 border border-purple-500/30 text-purple-400 flex items-center justify-center text-xs font-mono font-bold shrink-0">
        IM
      </span>
    );
  }
  return (
    <span className="w-8 h-8 rounded bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center text-xs font-mono font-bold shrink-0">
      VD
    </span>
  );
}

type BinTab = 'project' | 'flow';

export const ProjectBin: React.FC = () => {
  const [activeTab, setActiveTab] = useState<BinTab>('project');
  const [directory, setDirectory] = useState<string>('');
  const [dirInput, setDirInput] = useState<string>('');
  const [files, setFiles] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const clips = useStudioStore((s) => s.clips);
  const composition = useStudioStore((s) => s.composition);
  const selectedMediaPath = useStudioStore((s) => s.selectedMediaPath);
  const setSelectedMediaPath = useStudioStore((s) => s.setSelectedMediaPath);
  const addClipToTrack = useStudioStore((s) => s.addClipToTrack);
  const loadImportedProject = useStudioStore((s) => s.loadImportedProject);
  const currentFrame = usePlayheadStore((s) => s.currentFrame);

  const loadDirectory = useCallback(async (targetDir?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (typeof window !== 'undefined' && window.electronAPI?.readDir) {
        const response = await window.electronAPI.readDir(targetDir);
        setDirectory(response.directory);
        setDirInput(response.directory);
        if (response.status === 'error') {
          setErrorMsg(response.message || 'Unable to read directory');
          setFiles(FALLBACK_MEDIA_FILES);
        } else if (response.files.length > 0) {
          setFiles(response.files);
        } else {
          setFiles(FALLBACK_MEDIA_FILES);
        }
      } else {
        const fallbackDir = targetDir || 'backend/uploads';
        setDirectory(fallbackDir);
        setDirInput(fallbackDir);
        setFiles(FALLBACK_MEDIA_FILES);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Directory scan failed');
      setFiles(FALLBACK_MEDIA_FILES);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const handlePathSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadDirectory(dirInput.trim());
  };

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, item: MediaItem) => {
    const payload = JSON.stringify({
      name: item.name,
      path: item.path,
      ext: item.ext,
      meta: item.meta,
    });
    e.dataTransfer.setData('application/x-cosmic-media', payload);
    e.dataTransfer.setData('text/plain', payload);
    e.dataTransfer.effectAllowed = 'copy';
    setSelectedMediaPath(item.path);
  };

  const handleSelectAndProbe = async (item: MediaItem) => {
    setSelectedMediaPath(item.path);
    if (PROJECT_EXTS.has(item.ext.toLowerCase()) || item.meta) return;
    const meta = await probeMediaMetadata(item.path, item.ext, composition.fps);
    if (meta.width || meta.durationFrames) {
      setFiles((prev) => prev.map((f) => (f.path === item.path ? { ...f, meta } : f)));
    }
  };

  const handleImportItem = async (item: MediaItem) => {
    const ext = item.ext.toLowerCase();
    if (PROJECT_EXTS.has(ext) && window.electronAPI?.parseAepProject) {
      const parsed = await window.electronAPI.parseAepProject(item.path);
      if (parsed.status === 'success') {
        try {
          const payload =
            parsed.format === 'aep' && parsed.bytes
              ? AepProjectImporter.parseAepBinary(parsed.bytes, parsed.name)
              : parsed.format === 'aepx' && parsed.text
                ? AepProjectImporter.parseAepxXml(parsed.text, parsed.name)
                : parsed.format === 'cnix' && parsed.text
                  ? AepProjectImporter.parseCnix(parsed.text, parsed.name)
                  : null;
          if (payload) {
            loadImportedProject(payload);
            setStatusMsg(`Imported ${payload.sourceFormat.toUpperCase()}: ${payload.clips.length} layers`);
          }
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to parse project');
        }
      } else {
        setErrorMsg(parsed.message || 'Unable to read project file');
      }
      return;
    }

    const meta = item.meta ?? (await probeMediaMetadata(item.path, item.ext, composition.fps));
    const targetTrack = AUDIO_EXTS.has(ext) ? 'track-a1' : 'track-v1';
    addClipToTrack({ ...item, meta }, targetTrack, currentFrame);
  };

  const handleBrowseFiles = async () => {
    setErrorMsg(null);
    const api = window.electronAPI;
    if (!api?.openMediaOrProject) return;
    const dialogRes = await api.openMediaOrProject();
    if (dialogRes.status !== 'success' || dialogRes.files.length === 0) return;

    const nonProjectFiles: MediaItem[] = [];
    for (const f of dialogRes.files) {
      const ext = f.ext.toLowerCase();
      if (PROJECT_EXTS.has(ext)) {
        await handleImportItem(f);
      } else {
        const meta = await probeMediaMetadata(f.path, f.ext, composition.fps);
        nonProjectFiles.push({ ...f, meta });
      }
    }
    if (nonProjectFiles.length > 0) {
      setFiles((prev) => {
        const existing = new Set(prev.map((x) => x.path));
        return [...nonProjectFiles.filter((x) => !existing.has(x.path)), ...prev];
      });
      setSelectedMediaPath(nonProjectFiles[0].path);
    }
  };

  const selectedItem = files.find((f) => f.path === selectedMediaPath);

  return (
    <aside className="h-full w-full bg-[#121922] border-r border-[#1f2937] flex flex-col select-none overflow-hidden">
      {/* Header + Tabs */}
      <div className="h-11 px-3 border-b border-[#1f2937] flex items-center justify-between gap-2 bg-[#0f151d]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('project')}
            className={`py-1 px-2.5 rounded text-xs font-semibold uppercase tracking-wide transition-colors ${
              activeTab === 'project'
                ? 'bg-sky-500/20 text-cyan-300 border border-sky-500/40'
                : 'text-gray-400 hover:text-gray-200 border border-transparent'
            }`}
          >
            Project
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('flow')}
            className={`py-1 px-2.5 rounded text-xs font-semibold uppercase tracking-wide transition-colors ${
              activeTab === 'flow'
                ? 'bg-sky-500/20 text-cyan-300 border border-sky-500/40'
                : 'text-gray-400 hover:text-gray-200 border border-transparent'
            }`}
          >
            Flow
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadDirectory(directory)}
          title="Refresh Directory"
          aria-label="Refresh Directory"
          className="shrink-0 py-1 px-2.5 text-xs font-medium font-mono rounded bg-[#1a2330] hover:bg-[#243042] text-gray-300 border border-[#2b394d] transition-colors"
        >
          {loading ? '...' : '↻'}
        </button>
      </div>

      {activeTab === 'flow' ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
          <div className="p-2.5 rounded border border-[#1f2937] bg-[#0e141c] space-y-1">
            <div className="text-xs font-semibold uppercase text-cyan-300">{composition.name}</div>
            <div className="font-mono text-gray-300">
              {composition.width}×{composition.height} • {composition.fps}fps • {composition.durationFrames}f
            </div>
          </div>
          <div className="text-xs font-medium text-gray-400 pt-1">Active Layer Dependencies ({clips.length})</div>
          {clips.map((c, idx) => (
            <div
              key={c.id}
              className="p-2 rounded border border-[#1f2937] bg-[#0f1620] flex items-center justify-between gap-2"
            >
              <span className="truncate text-gray-200">
                #{idx + 1} {c.name}
              </span>
              <span className="font-mono text-cyan-300 shrink-0">
                {c.switches?.continuouslyRasterize ? 'TME' : 'MET'}
                {c.parentId ? ' • @' : ''}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Browse + Location Shortcuts */}
          <form onSubmit={handlePathSubmit} className="p-2 space-y-2 border-b border-[#1f2937] bg-[#0d131a]">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => void handleBrowseFiles()}
                title="Open native file picker for media or .aep/.aepx/.cnix projects"
                className="py-1.5 px-2 text-xs font-medium rounded bg-sky-500/20 hover:bg-sky-500/35 text-cyan-300 border border-sky-500/40 transition-colors"
              >
                + Import
              </button>
              <button
                type="button"
                onClick={() => void loadDirectory('')}
                title="Workspace Uploads"
                className="py-1.5 px-2 text-xs font-medium rounded bg-[#1a2330] hover:bg-[#243042] text-gray-200 border border-[#2b394d] transition-colors"
              >
                Workspace
              </button>
              <button
                type="button"
                onClick={() => void loadDirectory('__VIDEOS__')}
                title="OS Videos Directory"
                className="py-1.5 px-2 text-xs font-medium rounded bg-[#1a2330] hover:bg-[#243042] text-gray-200 border border-[#2b394d] transition-colors"
              >
                Videos
              </button>
            </div>
            <div className="flex items-center gap-2 bg-[#151e29] border border-[#263344] rounded px-2.5 py-1.5">
              <span className="text-xs font-medium text-gray-400 shrink-0">Folder</span>
              <input
                type="text"
                value={dirInput}
                onChange={(e) => setDirInput(e.target.value)}
                placeholder="Local directory path..."
                className="w-full bg-transparent text-xs font-mono text-gray-200 placeholder-gray-500 focus:outline-none truncate"
              />
            </div>
            {errorMsg && (
              <p className="text-xs text-amber-400 truncate" title={errorMsg}>
                {errorMsg}
              </p>
            )}
            {statusMsg && !errorMsg && (
              <p className="text-xs text-emerald-300 truncate" title={statusMsg}>
                {statusMsg}
              </p>
            )}
          </form>

          {/* Metadata Header for Selected Asset */}
          {selectedItem && (
            <div className="px-3 py-2 border-b border-[#1f2937] bg-[#101720] text-xs space-y-0.5">
              <div className="font-medium text-gray-200 truncate">{selectedItem.name}</div>
              <div className="font-mono text-cyan-300 truncate">
                {selectedItem.meta?.width && selectedItem.meta?.height
                  ? `${selectedItem.meta.width}×${selectedItem.meta.height} • `
                  : ''}
                {selectedItem.meta?.durationFrames
                  ? `${selectedItem.meta.durationFrames}f (${selectedItem.meta.durationSec?.toFixed(1) ?? ''}s)`
                  : formatFileSize(selectedItem.sizeBytes)}
              </div>
            </div>
          )}

          {/* File Tree List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            <div className="px-2 py-1 text-xs font-medium text-gray-400 flex items-center justify-between gap-2">
              <span className="truncate">Assets ({files.length})</span>
              <span className="shrink-0">Drag / Double-click</span>
            </div>

            {files.map((item) => {
              const isSelected = selectedMediaPath === item.path;
              const isProject = PROJECT_EXTS.has(item.ext.toLowerCase());
              return (
                <div
                  key={item.path}
                  draggable={!isProject}
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => void handleSelectAndProbe(item)}
                  onDoubleClick={() => void handleImportItem(item)}
                  className={`group w-full text-left px-2.5 py-2 rounded flex items-center justify-between gap-2 transition-colors border cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'bg-sky-500/15 border-sky-500/40 text-white'
                      : 'bg-transparent border-transparent hover:bg-[#192330] text-gray-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {renderMediaBadge(item.ext)}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-gray-200 truncate" title={item.name}>
                        {item.name}
                      </div>
                      <div className="text-xs font-mono text-gray-400 truncate">
                        {formatFileSize(item.sizeBytes)} • {item.ext.replace('.', '').toUpperCase()}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleImportItem(item);
                    }}
                    title={isProject ? 'Open Project in Timeline' : 'Add Clip to Timeline at Playhead'}
                    className="py-1.5 px-2.5 text-xs font-medium rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-500/40 shrink-0 transition-colors"
                  >
                    {isProject ? 'Open' : '+ Add'}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Footer Status */}
      <div className="h-9 px-3 border-t border-[#1f2937] bg-[#0f151d] flex items-center justify-between gap-2 text-xs font-mono text-gray-400">
        <span className="truncate" title={directory}>
          {directory ? directory.split(/[\\/]/).pop() || directory : 'local-bin'}
        </span>
        <span className="text-cyan-300 shrink-0">{files.length} items</span>
      </div>
    </aside>
  );
};

export default ProjectBin;
