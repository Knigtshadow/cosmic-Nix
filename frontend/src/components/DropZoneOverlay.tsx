import React, { useRef, useEffect, useCallback } from 'react';
import { useStudioStore, ImportedMediaItem } from '@/store/useStudioStore.ts';

/* ── Video Ingestion Engine (Browse & Drag-and-Drop) ──────────────────────
   Features:
   - Window & container dragover/dragleave/drop detection.
   - Animated glowing cyan dashed border overlay during drag.
   - File extraction, URL.createObjectURL, HTML5 video duration/dimensions parse,
     and HTML5 Canvas preview thumbnail generation.
   - Automatic push to Project Bin & instant one-tap Add to Timeline.
   ────────────────────────────────────────────────────────────────────────── */

/** Extracts thumbnail, duration, and dimensions from an uploaded File. */
export async function processIngestedMediaFile(file: File): Promise<ImportedMediaItem> {
  const url = URL.createObjectURL(file);
  const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const isVideo = file.type.startsWith('video') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name);
  const isAudio = file.type.startsWith('audio') || /\.(mp3|wav|ogg|aac|flac)$/i.test(file.name);
  const isImage = file.type.startsWith('image') || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name);

  if (isVideo) {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.src = url;

      const timeout = setTimeout(() => {
        resolve({
          id,
          name: file.name,
          type: 'video',
          url,
          duration: 10,
          width: 1920,
          height: 1080,
          fileSize: file.size,
        });
      }, 3500);

      video.onloadeddata = () => {
        const seekTarget = Math.min(1.0, (video.duration || 5) * 0.15);
        video.currentTime = seekTarget;
      };

      video.onseeked = () => {
        clearTimeout(timeout);
        try {
          const canvas = document.createElement('canvas');
          const targetW = 280;
          const aspect = (video.videoHeight || 1080) / (video.videoWidth || 1920);
          canvas.width = targetW;
          canvas.height = Math.round(targetW * aspect);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const thumbnail = canvas.toDataURL('image/jpeg', 0.85);
            resolve({
              id,
              name: file.name,
              type: 'video',
              url,
              duration: video.duration || 10,
              width: video.videoWidth || 1920,
              height: video.videoHeight || 1080,
              thumbnail,
              fileSize: file.size,
            });
            return;
          }
        } catch {
          // fallback without thumb
        }
        resolve({
          id,
          name: file.name,
          type: 'video',
          url,
          duration: video.duration || 10,
          width: video.videoWidth || 1920,
          height: video.videoHeight || 1080,
          fileSize: file.size,
        });
      };

      video.onerror = () => {
        clearTimeout(timeout);
        resolve({
          id,
          name: file.name,
          type: 'video',
          url,
          duration: 10,
          width: 1920,
          height: 1080,
          fileSize: file.size,
        });
      };
    });
  }

  if (isImage) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const targetW = 280;
        const aspect = (img.naturalHeight || 1080) / (img.naturalWidth || 1920);
        canvas.width = targetW;
        canvas.height = Math.round(targetW * aspect);
        const ctx = canvas.getContext('2d');
        let thumbnail = url;
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          thumbnail = canvas.toDataURL('image/jpeg', 0.85);
        }
        resolve({
          id,
          name: file.name,
          type: 'image',
          url,
          duration: 5,
          width: img.naturalWidth || 1920,
          height: img.naturalHeight || 1080,
          thumbnail,
          fileSize: file.size,
        });
      };
      img.onerror = () => {
        resolve({
          id,
          name: file.name,
          type: 'image',
          url,
          duration: 5,
          width: 1920,
          height: 1080,
          fileSize: file.size,
        });
      };
      img.src = url;
    });
  }

  // Audio or generic file
  return {
    id,
    name: file.name,
    type: isAudio ? 'audio' : 'video',
    url,
    duration: 15,
    width: 0,
    height: 0,
    fileSize: file.size,
  };
}

export const BrowseMediaButton: React.FC<{
  className?: string;
  label?: string;
  onIngested?: (item: ImportedMediaItem) => void;
}> = React.memo(({ className, label = 'Browse Media', onIngested }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { addImportedMedia, addClipToTrack, selectedLayerId } = useStudioStore();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const mediaItem = await processIngestedMediaFile(file);
      addImportedMedia(mediaItem);
      // Auto place onto selected layer or layer 6 (video footage)
      addClipToTrack(selectedLayerId || 6, mediaItem);
      onIngested?.(mediaItem);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,image/*,.mov,.mp4,.webm,.wav,.mp3,.png,.jpg,.jpeg"
        className="hidden"
        onChange={handleFileChange}
      />
      <button
        onClick={() => fileInputRef.current?.click()}
        type="button"
        className={`touch-target px-4 py-2.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-sky-500/20 to-indigo-500/20 hover:from-sky-500/35 hover:to-indigo-500/35 border border-sky-400/40 text-sky-200 hover:text-white shadow-[0_0_15px_rgba(56,189,248,0.25)] flex items-center gap-2 cursor-pointer transition-all ${
          className || ''
        }`}
      >
        <i className="fa-solid fa-file-video text-sky-400"></i>
        <span>{label}</span>
      </button>
    </>
  );
});
BrowseMediaButton.displayName = 'BrowseMediaButton';

export const DropZoneOverlay: React.FC<{
  children?: React.ReactNode;
  className?: string;
  containerOnly?: boolean;
}> = React.memo(({ children, className, containerOnly = false }) => {
  const {
    isDraggingOverWindow,
    setIsDraggingOverWindow,
    addImportedMedia,
    addClipToTrack,
    selectedLayerId,
  } = useStudioStore();

  const dragCounter = useRef(0);

  const handleFiles = useCallback(
    async (files: FileList) => {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const mediaItem = await processIngestedMediaFile(file);
        addImportedMedia(mediaItem);
        // Add to timeline on selected layer or layer 6
        addClipToTrack(selectedLayerId || 6, mediaItem);
      }
    },
    [addImportedMedia, addClipToTrack, selectedLayerId]
  );

  // Global window drag detection
  useEffect(() => {
    if (containerOnly) return;

    const handleWindowDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current += 1;
      if (e.dataTransfer && e.dataTransfer.types.includes('Files')) {
        setIsDraggingOverWindow(true);
      }
    };

    const handleWindowDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current -= 1;
      if (dragCounter.current <= 0) {
        dragCounter.current = 0;
        setIsDraggingOverWindow(false);
      }
    };

    const handleWindowDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const handleWindowDrop = async (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current = 0;
      setIsDraggingOverWindow(false);
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        await handleFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', handleWindowDragEnter);
    window.addEventListener('dragleave', handleWindowDragLeave);
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('drop', handleWindowDrop);

    return () => {
      window.removeEventListener('dragenter', handleWindowDragEnter);
      window.removeEventListener('dragleave', handleWindowDragLeave);
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('drop', handleWindowDrop);
    };
  }, [containerOnly, handleFiles, setIsDraggingOverWindow]);

  return (
    <div className={`relative ${className || ''}`}>
      {children}

      {/* Animated Glowing Cyan Dashed Border Overlay */}
      {isDraggingOverWindow && (
        <div className="dropzone-overlay-glowing flex flex-col items-center justify-center pointer-events-none p-6 text-center select-none">
          <div className="w-16 h-16 rounded-2xl bg-sky-500/20 border-2 border-sky-400 flex items-center justify-center text-3xl text-sky-300 mb-3 shadow-[0_0_30px_rgba(56,189,248,0.7)] animate-bounce">
            <i className="fa-solid fa-cloud-arrow-up"></i>
          </div>
          <div className="text-lg font-bold text-white tracking-wide drop-shadow-md">
            Drop Footage to Ingest
          </div>
          <div className="text-xs text-sky-200/90 font-mono mt-1 max-w-sm">
            Automatic WebCodecs parsing, thumbnail generation &amp; immediate timeline placement
          </div>
        </div>
      )}
    </div>
  );
});

DropZoneOverlay.displayName = 'DropZoneOverlay';
export default DropZoneOverlay;
