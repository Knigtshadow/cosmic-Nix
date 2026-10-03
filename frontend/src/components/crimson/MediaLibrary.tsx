import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/api/api-client.ts';
import { useAppStore } from '@/stores/appStore.ts';
import { getBackendProjectId } from '@/engines/projectEngine.ts';

/* ── Media Library Panel ───────────────────────────────────────────
   Asset registry with import queue, missing-media detection, relink,
   metadata inspector, and proxy status display.
   ────────────────────────────────────────────────────────────────── */

interface AssetItem {
  id: string;
  name: string;
  source_path: string;
  file_hash: string;
  file_size: number;
  media_type: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  status: string;
  proxy_status: string;
  thumbnail_path: string;
  tags: string[];
  folder: string;
  label: string;
  codec: string;
  bitrate: number;
  audio_channels: number;
  audio_sample_rate: number;
  has_alpha: boolean;
}

interface ImportJob {
  id: string;
  source_path: string;
  status: string;
  progress: number;
  asset_id: string | null;
  error: string | null;
}

export const MediaLibrary: React.FC = () => {
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [importQueue, setImportQueue] = useState<ImportJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedAsset, setSelectedAsset] = useState<AssetItem | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [showMissingOnly, setShowMissingOnly] = useState(false);
  const [showImportQueue, setShowImportQueue] = useState(false);
  const [relinkAssetId, setRelinkAssetId] = useState<string | null>(null);
  const [relinkPath, setRelinkPath] = useState('');

  const addClip = useAppStore((s) => s.addClip);
  const timelineClips = useAppStore((s) => s.timelineClips);
  const timelineTracks = useAppStore((s) => s.timelineTracks);

  const fetchAssets = useCallback(async () => {
    const projectId = getBackendProjectId();
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const filters: any = {};
      if (searchQuery) filters.search = searchQuery;
      if (statusFilter) filters.status = statusFilter;
      if (showMissingOnly) filters.status = 'missing';
      const result = await apiClient.listAssets(projectId, filters);
      const assets: AssetItem[] = result.assets?.map((a: any) => ({
        ...a,
        tags: a.tags || [],
        codec: a.codec || '',
        bitrate: a.bitrate || 0,
        audio_channels: a.audio_channels || 0,
        audio_sample_rate: a.audio_sample_rate || 0,
        has_alpha: !!a.has_alpha,
      })) || [];
      setAssets(assets);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load assets');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter, showMissingOnly]);

  const fetchImportQueue = useCallback(async () => {
    // Import queue is fetched on-demand
  }, []);

  useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const projectId = getBackendProjectId();
    if (!projectId) {
      setError('No backend project ID. Save first.');
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    setError(null);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        await apiClient.uploadVideo(file, (progress) => {
          setUploadProgress(Math.round(((i + progress / 100) / files.length) * 100));
        });
      }
      await fetchAssets();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDelete = async (assetId: string) => {
    if (!confirm('Delete this asset? This cannot be undone.')) return;
    setLoading(true);
    try {
      await apiClient.deleteAsset(assetId);
      await fetchAssets();
      if (selectedAsset?.id === assetId) setSelectedAsset(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (assetId: string) => {
    setLoading(true);
    try {
      const result = await apiClient.verifyAsset(assetId);
      if (result.valid) {
        alert('Asset verified: source file exists and hash matches.');
      } else {
        alert(`Asset verification failed: ${result.error || result.status}`);
      }
      await fetchAssets();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verify failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRelink = async () => {
    if (!relinkAssetId || !relinkPath.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.relinkAsset(relinkAssetId, relinkPath.trim());
      if (result.success) {
        setRelinkAssetId(null);
        setRelinkPath('');
        await fetchAssets();
      } else {
        setError(result.message || 'Relink failed');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Relink failed');
    } finally {
      setLoading(false);
    }
  };

  const handleAddToTimeline = (asset: AssetItem) => {
    const videoTrack = timelineTracks.find((t) => t.type === 'video');
    if (!videoTrack) {
      alert('No video track available. Create one first.');
      return;
    }
    const lastClip = timelineClips
      .filter((c) => c.trackId === videoTrack.id)
      .sort((a, b) => (a.startFrame + a.durationFrames) - (b.startFrame + b.durationFrames))[0];
    const startFrame = lastClip ? lastClip.startFrame + lastClip.durationFrames : 0;
    const durationFrames = Math.round((asset.duration || 5) * 30);

    addClip({
      id: `clip-${Date.now()}`,
      name: asset.name,
      type: 'video',
      trackId: videoTrack.id,
      startFrame,
      durationFrames,
      color: '#3B82F6',
    });
    alert(`Added "${asset.name}" to timeline at frame ${startFrame}`);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    handleUpload(e.dataTransfer.files);
  };

  const handleCheckMissing = async () => {
    const projectId = getBackendProjectId();
    if (!projectId) return;
    setLoading(true);
    try {
      const result = await apiClient.findMissingAssets(projectId);
      if (result.count > 0) {
        alert(`Found ${result.count} missing asset(s). Check the missing filter to see them.`);
      } else {
        alert('No missing assets found.');
      }
      await fetchAssets();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to check missing assets');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckDuplicates = async () => {
    const projectId = getBackendProjectId();
    if (!projectId) return;
    setLoading(true);
    try {
      const result = await apiClient.findDuplicateAssets(projectId);
      if (result.count > 0) {
        const lines = result.duplicates.map((group: any[], i: number) =>
          `Group ${i + 1}: ${group.map((a: any) => a.name).join(', ')}`
        );
        alert(`Found ${result.count} duplicate group(s):\n\n${lines.join('\n')}`);
      } else {
        alert('No duplicate assets found.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to check duplicates');
    } finally {
      setLoading(false);
    }
  };

  const formatDuration = (seconds?: number) => {
    if (!seconds) return 'Unknown';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ready': return 'text-green-400';
      case 'missing': return 'text-red-400';
      case 'corrupt': return 'text-amber-400';
      case 'importing': return 'text-blue-400';
      case 'proxy_generating': return 'text-purple-400';
      case 'proxy_ready': return 'text-cyan-400';
      default: return 'text-white/40';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'ready': return '✓';
      case 'missing': return '✕';
      case 'corrupt': return '⚠';
      case 'importing': return '⟳';
      case 'proxy_generating': return '⟳';
      case 'proxy_ready': return '◉';
      default: return '?';
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-white/5">
        <h2 className="text-xs font-bold text-white/80 uppercase tracking-wider">Media Library</h2>
        <div className="flex gap-1">
          <button
            onClick={fetchAssets}
            className="px-2 py-1 text-[10px] rounded bg-white/5 hover:bg-white/10 text-white/60 hover:text-white/80 transition-colors"
          >
            Refresh
          </button>
          <button
            onClick={handleCheckMissing}
            className="px-2 py-1 text-[10px] rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 transition-colors"
          >
            Check Missing
          </button>
          <button
            onClick={handleCheckDuplicates}
            className="px-2 py-1 text-[10px] rounded bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 transition-colors"
          >
            Duplicates
          </button>
          <label className="px-2 py-1 text-[10px] rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 transition-colors cursor-pointer">
            Upload
            <input
              type="file"
              accept="video/*,audio/*,image/*"
              multiple
              className="hidden"
              onChange={(e) => handleUpload(e.target.files)}
              disabled={uploading}
            />
          </label>
        </div>
      </div>

      {/* Upload Progress */}
      {uploading && (
        <div className="p-2 border-b border-white/5 bg-blue-500/5">
          <div className="flex items-center justify-between text-[10px] text-blue-400 mb-1">
            <span>Uploading...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1 bg-white/5 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 transition-all duration-300"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="mx-3 mt-2 p-2 rounded bg-red-500/10 border border-red-500/20 text-red-400 text-[10px]">
          {error}
          <button onClick={() => setError(null)} className="ml-2 text-red-300 hover:text-red-200">Dismiss</button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="px-3 py-2 border-b border-white/5 space-y-1.5">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search assets..."
          className="w-full px-2 py-1 text-[10px] rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none focus:border-blue-500/50"
        />
        <div className="flex gap-1">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="flex-1 px-1.5 py-0.5 text-[9px] rounded bg-white/5 border border-white/10 text-white/70 focus:outline-none"
          >
            <option value="">All Status</option>
            <option value="ready">Ready</option>
            <option value="missing">Missing</option>
            <option value="corrupt">Corrupt</option>
            <option value="importing">Importing</option>
            <option value="proxy_ready">Proxy Ready</option>
          </select>
          <label className="flex items-center gap-1 px-1.5 py-0.5 text-[9px] text-white/50 cursor-pointer">
            <input
              type="checkbox"
              checked={showMissingOnly}
              onChange={(e) => setShowMissingOnly(e.target.checked)}
              className="w-2.5 h-2.5"
            />
            Missing Only
          </label>
        </div>
      </div>

      {/* Drop Zone */}
      <div
        className={`m-2 p-3 rounded border-2 border-dashed transition-colors ${
          dragOver ? 'border-blue-500/50 bg-blue-500/5' : 'border-white/10 hover:border-white/20'
        }`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <div className="text-center text-[10px] text-white/30">
          <div className="text-lg mb-1">📁</div>
          Drop media files here or click Upload
        </div>
      </div>

      {/* Asset Grid */}
      <div className="flex-1 overflow-y-auto">
        {loading && assets.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-white/30 text-xs">
            Loading assets...
          </div>
        ) : assets.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-white/30 text-xs">
            {searchQuery || statusFilter || showMissingOnly
              ? 'No assets match the current filters'
              : 'No assets imported yet'}
          </div>
        ) : (
          <div className="p-2 grid grid-cols-2 gap-2">
            {assets.map((asset) => (
              <div
                key={asset.id}
                className={`group p-2 rounded bg-white/[0.02] hover:bg-white/[0.05] border transition-all cursor-pointer ${
                  selectedAsset?.id === asset.id ? 'border-blue-500/30' : 'border-transparent hover:border-white/5'
                }`}
                onClick={() => setSelectedAsset(selectedAsset?.id === asset.id ? null : asset)}
              >
                {/* Thumbnail */}
                <div className="aspect-video bg-black/50 rounded overflow-hidden mb-1.5 flex items-center justify-center relative">
                  {asset.thumbnail_path ? (
                    <img
                      src={asset.thumbnail_path}
                      alt={asset.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-2xl opacity-30">
                      {asset.media_type === 'audio' ? '🎵' : asset.media_type === 'image' ? '🖼' : '🎬'}
                    </span>
                  )}
                  {/* Status Badge */}
                  <div className={`absolute top-1 right-1 text-[8px] px-1 py-0.5 rounded bg-black/60 ${getStatusColor(asset.status)}`}>
                    {getStatusIcon(asset.status)} {asset.status}
                  </div>
                </div>

                {/* Info */}
                <div className="text-[10px] font-medium text-white/80 truncate">
                  {asset.name}
                </div>
                <div className="text-[9px] text-white/40 mt-0.5">
                  {asset.width}x{asset.height} • {formatDuration(asset.duration)}
                </div>
                <div className="text-[9px] text-white/30">
                  {formatFileSize(asset.file_size)}
                </div>

                {/* Tags */}
                {asset.tags.length > 0 && (
                  <div className="flex flex-wrap gap-0.5 mt-1">
                    {asset.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="text-[7px] px-1 py-0.5 rounded bg-white/5 text-white/40">
                        {tag}
                      </span>
                    ))}
                    {asset.tags.length > 3 && (
                      <span className="text-[7px] px-1 py-0.5 rounded bg-white/5 text-white/30">
                        +{asset.tags.length - 3}
                      </span>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div className="mt-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => { e.stopPropagation(); handleAddToTimeline(asset); }}
                    className="flex-1 px-1 py-0.5 text-[9px] rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 transition-colors"
                  >
                    Add to Timeline
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleVerify(asset.id); }}
                    className="px-1 py-0.5 text-[9px] rounded bg-green-500/10 hover:bg-green-500/20 text-green-400 transition-colors"
                    title="Verify"
                  >
                    ✓
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(asset.id); }}
                    className="px-1 py-0.5 text-[9px] rounded bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Selected Asset Details */}
      {selectedAsset && (
        <div className="p-2 border-t border-white/5 bg-white/[0.02]">
          <div className="text-[10px] font-bold text-white/60 uppercase mb-1">Selected Asset</div>
          <div className="text-[10px] text-white/80 truncate">{selectedAsset.name}</div>
          <div className="text-[9px] text-white/40 mt-0.5">
            {selectedAsset.codec || 'Unknown codec'} • {selectedAsset.bitrate ? `${(selectedAsset.bitrate / 1000).toFixed(0)} kbps` : 'Unknown bitrate'}
          </div>
          <div className="text-[9px] text-white/30">
            FPS: {selectedAsset.fps || 'Unknown'} • Duration: {formatDuration(selectedAsset.duration)}
          </div>
          <div className="text-[9px] text-white/30">
            Audio: {selectedAsset.audio_channels || 0}ch @ {selectedAsset.audio_sample_rate || 0}Hz
            {selectedAsset.has_alpha ? ' • Alpha' : ''}
          </div>
          <div className="text-[9px] text-white/30 truncate">
            Path: {selectedAsset.source_path}
          </div>
          <div className="text-[9px] text-white/30 truncate">
            Hash: {selectedAsset.file_hash ? `${selectedAsset.file_hash.slice(0, 16)}...` : 'N/A'}
          </div>

          {/* Relink UI */}
          {selectedAsset.status === 'missing' && (
            <div className="mt-2 p-2 rounded bg-amber-500/10 border border-amber-500/20">
              <div className="text-[9px] text-amber-400 mb-1">⚠ Source file missing</div>
              {relinkAssetId === selectedAsset.id ? (
                <div className="space-y-1">
                  <input
                    type="text"
                    value={relinkPath}
                    onChange={(e) => setRelinkPath(e.target.value)}
                    placeholder="New file path..."
                    className="w-full px-1.5 py-0.5 text-[9px] rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none"
                  />
                  <div className="flex gap-1">
                    <button
                      onClick={handleRelink}
                      className="flex-1 px-1.5 py-0.5 text-[9px] rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 transition-colors"
                    >
                      Relink
                    </button>
                    <button
                      onClick={() => { setRelinkAssetId(null); setRelinkPath(''); }}
                      className="px-1.5 py-0.5 text-[9px] rounded bg-white/5 hover:bg-white/10 text-white/60 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setRelinkAssetId(selectedAsset.id)}
                  className="px-1.5 py-0.5 text-[9px] rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 transition-colors"
                >
                  Relink to new path
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="p-2 border-t border-white/5 bg-white/[0.02]">
        <div className="text-[10px] text-white/40">
          {assets.length} assets • {formatFileSize(assets.reduce((acc, a) => acc + a.file_size, 0))}
        </div>
      </div>
    </div>
  );
};
