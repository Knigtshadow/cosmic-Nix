import React from 'react';
import { useStudioStore, ImportedMediaItem } from '@/store/useStudioStore.ts';
import { BrowseMediaButton, DropZoneOverlay } from '@/components/DropZoneOverlay.tsx';

/* ── Project Media Bin (Compact Pro Upper-Left Panel) ────────────────────
   Clean, compact UI showing only user-imported media items with micro
   thumbnails, resolution/duration tags, and 1-click "Add to Timeline".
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
      className="h-full flex flex-col min-h-0 select-none bg-[#0b0e15] relative"
    >
      {/* Compact 28px Header Bar */}
      <div className="h-7 px-2 bg-[#080a10] border-b border-[#1e2330] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <i className="fa-solid fa-folder-open text-sky-400 text-[10px]"></i>
          <span className="font-bold text-white text-[10px] tracking-wide">
            Project Media
          </span>
          <span className="text-[9px] font-mono font-bold text-slate-400 bg-white/5 px-1.5 py-0 rounded border border-white/5">
            {importedMedia.length}
          </span>
        </div>

        <BrowseMediaButton
          className="!py-0.5 !px-2 !text-[9px] !min-h-0 !rounded"
          label="Import"
        />
      </div>

      {/* Main Bin Area */}
      <DropZoneOverlay className="flex-1 p-1.5 overflow-y-auto custom-scrollbar flex flex-col">
        {importedMedia.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-3 text-center border border-dashed border-white/10 rounded-lg bg-black/20 my-auto">
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-400/20 flex items-center justify-center text-sm text-sky-400 mb-2">
              <i className="fa-solid fa-cloud-arrow-up"></i>
            </div>
            <h3 className="text-[10px] font-bold text-white mb-0.5">
              No Media Imported
            </h3>
            <p className="text-[9px] text-slate-400 max-w-[175px] leading-snug mb-2.5">
              Drop video, audio, or image files here, or browse disk.
            </p>

            <div className="flex flex-col gap-1.5 w-full max-w-[155px]">
              <BrowseMediaButton
                className="w-full justify-center !text-[10px] !py-1 !min-h-0"
                label="Browse Files"
              />
              <button
                type="button"
                onClick={handleLoadSample}
                className="text-[9px] text-indigo-400 hover:text-indigo-300 font-mono py-0.5 hover:underline cursor-pointer"
              >
                + Load sample clip
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            {importedMedia.map((item) => (
              <div
                key={item.id}
                className="p-1.5 rounded-md bg-[#111520] border border-white/10 hover:border-sky-400/40 transition-all flex items-center justify-between gap-1.5 group"
              >
                <div className="relative w-8 h-6 rounded bg-black/60 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <i
                      className={`fa-solid ${
                        item.type === 'audio'
                          ? 'fa-music text-emerald-400'
                          : 'fa-film text-sky-400'
                      } text-[10px]`}
                    ></i>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div
                    className="text-[10px] font-semibold text-white truncate group-hover:text-sky-300"
                    title={item.name}
                  >
                    {item.name}
                  </div>
                  <div className="text-[8px] font-mono text-slate-400 flex items-center gap-1">
                    <span className="uppercase text-sky-400">{item.type}</span>
                    {item.width > 0 && <span>• {item.width}×{item.height}</span>}
                    {item.duration > 0 && <span>• {Math.round(item.duration)}s</span>}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={(e) => handleAddMediaToTimeline(e, item)}
                    title="Add to Timeline at Current Playhead"
                    aria-label="Add to Timeline"
                    className="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-300 font-semibold text-[9px] cursor-pointer"
                  >
                    +Add
                  </button>
                  <button
                    onClick={(e) => handleRemove(e, item.id)}
                    title="Remove from project"
                    aria-label="Remove item"
                    className="w-5 h-5 rounded text-slate-500 hover:text-rose-400 flex items-center justify-center text-[9px] cursor-pointer"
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
