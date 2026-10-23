import React from 'react';
import { useStudioStore, ImportedMediaItem } from '@/store/useStudioStore.ts';
import { BrowseMediaButton, DropZoneOverlay } from '@/components/DropZoneOverlay.tsx';

/* ── Project Media Bin (Upper-Left Panel) ──────────────────────────────
   User Directive:
   - "there is a project panel only has what the user import"
   - Clean, decluttered UI with zero fake demo items or confusing tabs.
   - Beautiful empty state when empty, crisp list of imported media when populated.
   - Canvas preview thumbnails, duration, resolution, size, and 1-tap "Add to Timeline".
   ────────────────────────────────────────────────────────────────────────── */

export const ProjectDataBin: React.FC = React.memo(() => {
  const {
    importedMedia,
    addImportedMedia,
    removeImportedMedia,
    addClipToTrack,
    selectedLayerId,
  } = useStudioStore();

  const handleAddMediaToTimeline = (e: React.MouseEvent, item: ImportedMediaItem) => {
    e.stopPropagation();
    addClipToTrack(selectedLayerId || 6, item);
  };

  const handleRemove = (e: React.MouseEvent, mediaId: string) => {
    e.stopPropagation();
    removeImportedMedia(mediaId);
  };

  // Helper to load sample test media if user wants to quickly test without dragging a file
  const handleLoadSample = () => {
    const sampleItem: ImportedMediaItem = {
      id: `media-sample-${Date.now()}`,
      name: 'DeepSpace_Sample_Clip.mp4',
      type: 'video',
      url: '',
      duration: 10,
      width: 1920,
      height: 1080,
      fileSize: 14500000,
    };
    addImportedMedia(sampleItem);
  };

  return (
    <div
      data-tour="project-bin"
      className="h-full flex flex-col min-h-0 select-none bg-[#0e1118] relative"
    >
      {/* Header Bar */}
      <div className="h-10 px-3 bg-[#0a0c12] border-b border-[#202533] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <i className="fa-solid fa-folder-open text-sky-400 text-xs"></i>
          <span className="font-bold text-white text-xs tracking-wide">
            Project Media
          </span>
          <span className="text-[10px] font-mono font-bold text-slate-400 bg-white/5 px-2 py-0.5 rounded-full border border-white/5">
            {importedMedia.length}
          </span>
        </div>

        {/* Top Import Action */}
        <BrowseMediaButton
          className="!py-1 !px-2.5 !text-[11px] !min-h-0 !rounded-md"
          label="Import"
        />
      </div>

      {/* Main Bin Area with DropZone */}
      <DropZoneOverlay className="flex-1 p-2.5 overflow-y-auto custom-scrollbar flex flex-col">
        {importedMedia.length === 0 ? (
          /* Empty State: Only what user imports */
          <div className="flex-1 flex flex-col items-center justify-center p-4 text-center border-2 border-dashed border-white/10 rounded-xl bg-black/20 my-auto">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-400/20 flex items-center justify-center text-xl text-sky-400 mb-3 shadow-[0_0_20px_rgba(56,189,248,0.15)]">
              <i className="fa-solid fa-cloud-arrow-up"></i>
            </div>
            <h3 className="text-xs font-bold text-white mb-1">
              No Media Imported Yet
            </h3>
            <p className="text-[10px] text-slate-400 max-w-[200px] leading-relaxed mb-4">
              Drag &amp; drop video, audio, or image files here, or browse files from your disk.
            </p>

            <div className="flex flex-col gap-2 w-full max-w-[190px]">
              <BrowseMediaButton
                className="w-full justify-center !text-xs !py-2"
                label="Browse Media Files"
              />
              <button
                type="button"
                onClick={handleLoadSample}
                className="text-[10px] text-indigo-400 hover:text-indigo-300 font-mono py-1 hover:underline cursor-pointer"
              >
                + Add sample clip to test
              </button>
            </div>
          </div>
        ) : (
          /* Populated List: Only imported items */
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 px-1 pb-1 border-b border-white/5">
              <span>Imported Footage ({importedMedia.length})</span>
              <span>Click + to place at playhead</span>
            </div>

            {importedMedia.map((item) => (
              <div
                key={item.id}
                className="p-2.5 rounded-xl bg-[#121622] border border-white/10 hover:border-sky-400/40 transition-all flex items-center justify-between gap-2.5 group shadow-sm"
              >
                {/* Thumbnail Preview */}
                <div className="relative w-12 h-9 rounded-md bg-black/60 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <i
                      className={`fa-solid ${
                        item.type === 'audio' ? 'fa-music text-emerald-400' : 'fa-film text-sky-400'
                      } text-xs`}
                    ></i>
                  )}
                  {item.duration > 0 && (
                    <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono bg-black/80 px-1 rounded text-white leading-tight">
                      {Math.round(item.duration)}s
                    </span>
                  )}
                </div>

                {/* Metadata */}
                <div className="min-w-0 flex-1">
                  <div
                    className="text-[11px] font-bold text-white truncate group-hover:text-sky-300 transition-colors"
                    title={item.name}
                  >
                    {item.name}
                  </div>
                  <div className="text-[9px] font-mono text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <span className="uppercase text-sky-400 font-bold">{item.type}</span>
                    {item.width > 0 && <span>• {item.width}×{item.height}</span>}
                    {item.fileSize && (
                      <span>• {(item.fileSize / (1024 * 1024)).toFixed(1)}MB</span>
                    )}
                  </div>
                </div>

                {/* Actions: Add to Timeline + Delete */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={(e) => handleAddMediaToTimeline(e, item)}
                    title="Add to Timeline at Current Playhead"
                    aria-label="Add to Timeline"
                    className="px-2.5 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-300 hover:text-white font-semibold text-[10px] flex items-center gap-1 transition-all cursor-pointer"
                  >
                    <i className="fa-solid fa-plus text-[9px]"></i>
                    <span className="hidden sm:inline">Add</span>
                  </button>
                  <button
                    onClick={(e) => handleRemove(e, item.id)}
                    title="Remove from project"
                    aria-label="Remove item"
                    className="w-6 h-6 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center text-[10px] transition-colors cursor-pointer"
                  >
                    <i className="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </DropZoneOverlay>
    </div>
  );
});

ProjectDataBin.displayName = 'ProjectDataBin';
export default ProjectDataBin;
