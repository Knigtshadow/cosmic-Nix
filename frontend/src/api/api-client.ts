/**
 * Cosmic Nix API Client
 *
 * Connects frontend to Flask backend REST API.
 * Replaces localStorage-only operations with real API calls.
 */

const API_BASE = '';

export interface Project {
  id: number;
  name: string;
  description: string;
  created_at: string;
  modified_at: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  settings: string;
  thumbnail_path: string;
}

export interface Track {
  id: number;
  project_id: number;
  name: string;
  track_type: 'video' | 'audio' | 'fx';
  index: number;
  muted: number;
  locked: number;
  visible: number;
}

export interface Clip {
  id: number;
  track_id: number;
  name: string;
  clip_type: string;
  start_frame: number;
  duration_frames: number;
  in_point: number;
  out_point: number;
  source_path: string;
  color: string;
  metadata: string;
}

export interface Keyframe {
  id: number;
  clip_id: number;
  property_name: string;
  frame: number;
  value: string;
  interpolation: string;
}

export interface Marker {
  id: number;
  project_id: number;
  name: string;
  frame: number;
  color: string;
  note: string;
}

export interface Effect {
  id: number;
  clip_id: number;
  effect_name: string;
  effect_type: string;
  parameters: string;
  order_index: number;
}

export interface RenderJob {
  id: number;
  project_id: number;
  status: string;
  progress: number;
  output_path: string;
  format: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  error_message: string;
  created_at: string;
  completed_at: string;
}

/** Metadata for a stored LUT, as returned by /api/lut/*. */
export interface LutInfo {
  name: string;
  format: 'cube' | '3dl';
  kind: '1d' | '3d' | 'unknown';
  size: number;
  title: string;
  domain_min: number[];
  domain_max: number[];
  path: string;
  size_bytes: number;
  error?: string;
}

// ── Audio System (Phase 11) ─────────────────────────────────────────
export interface AudioTrack {
  id: number;
  project_id: number;
  name: string;
  volume: number;
  pan: number;
  muted: number;
  solo: number;
}

export interface AudioMeter {
  track_id: number;
  peak_l: number;
  peak_r: number;
  rms_l: number;
  rms_r: number;
}

export interface AudioEffect {
  id: number;
  name: string;
  category: string;
  parameters: Record<string, number | string | boolean>;
}

class APIClient {
  private baseUrl: string;

  constructor(baseUrl = API_BASE) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const url = this.baseUrl + endpoint;
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(error.error || `API ${endpoint} returned ${res.status}`);
    }
    return res.json() as Promise<T>;
  }

  // ── Projects ──────────────────────────────────────────────────

  async listProjects(): Promise<{ success: boolean; projects: Project[]; count: number }> {
    return this.request('/api/project');
  }

  async getProject(id: number): Promise<{ success: boolean; project: Project; tracks: Track[]; clips: Clip[]; transitions: unknown[] }> {
    return this.request(`/api/project/${id}`);
  }

  async createProject(data: {
    name: string;
    width?: number;
    height?: number;
    fps?: number;
    description?: string;
    preset?: string;
  }): Promise<{ success: boolean; project_id: number; message: string }> {
    return this.request('/api/project', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateProject(id: number, data: Partial<Project>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/project/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteProject(id: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/project/${id}`, { method: 'DELETE' });
  }

  // ── Tracks ────────────────────────────────────────────────────

  async createTrack(projectId: number, name: string, trackType: string, index: number): Promise<{ success: boolean; track_id: number }> {
    return this.request(`/api/project/${projectId}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ name, track_type: trackType, index }),
    });
  }

  async getTrack(trackId: number): Promise<{ success: boolean; track: Track }> {
    return this.request(`/api/track/${trackId}`);
  }

  async updateTrack(trackId: number, data: Partial<Track>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/track/${trackId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteTrack(trackId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/track/${trackId}`, { method: 'DELETE' });
  }

  // ── Clips ─────────────────────────────────────────────────────

  async createClip(trackId: number, data: {
    name: string;
    clip_type: string;
    start_frame: number;
    duration_frames: number;
    in_point?: number;
    out_point?: number;
    source_path?: string;
    color?: string;
  }): Promise<{ success: boolean; clip_id: number }> {
    return this.request(`/api/track/${trackId}/clips`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getClip(clipId: number): Promise<{ success: boolean; clip: Clip }> {
    return this.request(`/api/clip/${clipId}`);
  }

  async updateClip(clipId: number, data: Partial<Clip>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/clip/${clipId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteClip(clipId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/clip/${clipId}`, { method: 'DELETE' });
  }

  async moveClip(clipId: number, newTrackId: number, newStartFrame: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/clip/${clipId}/move`, {
      method: 'POST',
      body: JSON.stringify({ track_id: newTrackId, start_frame: newStartFrame }),
    });
  }

  // ── Keyframes ─────────────────────────────────────────────────

  async addKeyframe(clipId: number, data: {
    property_name: string;
    frame: number;
    value: string;
    interpolation?: string;
  }): Promise<{ success: boolean; keyframe_id: number }> {
    return this.request(`/api/clip/${clipId}/keyframes`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getKeyframes(clipId: number): Promise<{ success: boolean; keyframes: Keyframe[] }> {
    return this.request(`/api/clip/${clipId}/keyframes`);
  }

  async updateKeyframe(clipId: number, keyframeId: number, data: Partial<Keyframe>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/clip/${clipId}/keyframes/${keyframeId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteKeyframe(clipId: number, keyframeId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/clip/${clipId}/keyframes/${keyframeId}`, { method: 'DELETE' });
  }

  // ── Markers ───────────────────────────────────────────────────

  async addMarker(projectId: number, data: {
    name: string;
    frame: number;
    color?: string;
    note?: string;
  }): Promise<{ success: boolean; marker_id: number }> {
    return this.request(`/api/project/${projectId}/markers`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getMarkers(projectId: number): Promise<{ success: boolean; markers: Marker[] }> {
    return this.request(`/api/project/${projectId}/markers`);
  }

  // ── Effects ───────────────────────────────────────────────────

  async listEffects(): Promise<{ success: boolean; effects: unknown[] }> {
    return this.request('/api/effects/list');
  }

  async addEffect(clipId: number, data: {
    effect_name: string;
    effect_type: string;
    parameters?: string;
    order_index?: number;
  }): Promise<{ success: boolean; effect_id: number }> {
    return this.request(`/api/clip/${clipId}/effects`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateEffect(clipId: number, effectIndex: number, data: { parameters: string }): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/clip/${clipId}/effects/${effectIndex}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteEffect(clipId: number, effectIndex: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/clip/${clipId}/effects/${effectIndex}`, { method: 'DELETE' });
  }

  // ── Render ────────────────────────────────────────────────────

  async getRenderCapabilities(): Promise<{ success: boolean; capabilities: unknown }> {
    return this.request('/api/render/capabilities');
  }

  async startRender(data: {
    project_id: number;
    format?: string;
    width?: number;
    height?: number;
    fps?: number;
    start_frame?: number;
    end_frame?: number;
    quality?: string;
  }): Promise<{ success: boolean; job_id: number; message: string }> {
    return this.request('/api/render', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getRenderStatus(jobId: number): Promise<{ success: boolean; job: RenderJob }> {
    return this.request(`/api/render/${jobId}/status`);
  }

  async listRenderJobs(): Promise<{ success: boolean; jobs: RenderJob[] }> {
    return this.request('/api/render-jobs');
  }

  // ── LUTs (Colour) ───────────────────────────────────────────────

  async uploadLut(file: File, onProgress?: (progress: number) => void): Promise<{ success: boolean; lut: LutInfo; url: string; message: string }> {
    const formData = new FormData();
    formData.append('file', file);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/lut/upload');
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress((e.loaded / e.total) * 100);
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          const err = JSON.parse(xhr.responseText || '{}');
          reject(new Error(err.error || `Upload failed: ${xhr.statusText}`));
        }
      };
      xhr.onerror = () => reject(new Error('Upload failed'));
      xhr.send(formData);
    });
  }

  async listLuts(): Promise<{ success: boolean; luts: LutInfo[]; count: number }> {
    return this.request('/api/lut/library');
  }

  async getLut(name: string): Promise<{ success: boolean; lut: LutInfo; url: string }> {
    return this.request(`/api/lut/${encodeURIComponent(name)}`);
  }

  async deleteLut(name: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/lut/${encodeURIComponent(name)}`, { method: 'DELETE' });
  }

  /** Fetch the raw LUT text so the frontend parser can build the GPU texture. */
  async fetchLutText(url: string): Promise<string> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch LUT: ${res.statusText}`);
    return res.text();
  }

  // ── Video ─────────────────────────────────────────────────────

  async uploadVideo(file: File, onProgress?: (progress: number) => void): Promise<{ success: boolean; path: string; metadata: unknown }> {
    const formData = new FormData();
    formData.append('video', file);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/video/upload');
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress((e.loaded / e.total) * 100);
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          reject(new Error(`Upload failed: ${xhr.statusText}`));
        }
      };
      xhr.onerror = () => reject(new Error('Upload failed'));
      xhr.send(formData);
    });
  }

  async getVideoMetadata(path: string): Promise<{ success: boolean; metadata: unknown }> {
    return this.request('/api/video/metadata', {
      method: 'POST',
      body: JSON.stringify({ path }),
    });
  }

  async getVideoLibrary(): Promise<{ success: boolean; videos: unknown[] }> {
    return this.request('/api/video/library');
  }

  async deleteVideo(path: string): Promise<{ success: boolean; message: string }> {
    return this.request('/api/video/delete', {
      method: 'POST',
      body: JSON.stringify({ path }),
    });
  }

  async generateThumbnail(path: string, frame?: number): Promise<{ success: boolean; thumbnail_path: string }> {
    return this.request('/api/video/thumbnail', {
      method: 'POST',
      body: JSON.stringify({ path, frame }),
    });
  }

  // ── Audio System (Phase 11) ─────────────────────────────────────────

  async initAudioMixer(projectId?: number): Promise<{ success: boolean; mixer_id: string; tracks: AudioTrack[] }> {
    return this.request('/api/audio/mixer/init', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId ?? 1 }),
    });
  }

  async setAudioTrack(trackId: number, data: { volume?: number; pan?: number; muted?: boolean; solo?: boolean }): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/audio/mixer/track/${trackId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getAudioMeters(): Promise<{ success: boolean; meters: AudioMeter[] }> {
    return this.request('/api/audio/mixer/meters');
  }

  async getLoudness(trackId: number): Promise<{ success: boolean; integrated: number; momentary: number; short_term: number }> {
    return this.request(`/api/audio/mixer/loudness`, {
      method: 'POST',
      body: JSON.stringify({ track_id: trackId }),
    });
  }

  async normalizeAudio(trackId: number, targetDb: number = -3): Promise<{ success: boolean; message: string }> {
    return this.request('/api/audio/mixer/normalize', {
      method: 'POST',
      body: JSON.stringify({ track_id: trackId, target_lufs: targetDb }),
    });
  }

  async setAudioPan(trackId: number, pan: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/audio/mixer/pan', {
      method: 'POST',
      body: JSON.stringify({ track_id: trackId, pan }),
    });
  }

  async getAudioTrack(trackId: number): Promise<{ success: boolean; track: unknown }> {
    return this.request(`/api/audio/mixer/track/${trackId}`);
  }

  async getClipEffects(clipId: number, effectIndex?: number): Promise<{ success: boolean; effects: unknown[] }> {
    const query = effectIndex !== undefined ? `?effect_index=${effectIndex}` : '';
    return this.request(`/api/clip/${clipId}/effects${query}`);
  }

  async getClipKeyframes(clipId: number, keyframeId?: number): Promise<{ success: boolean; keyframes: unknown[] }> {
    const query = keyframeId !== undefined ? `?keyframe_id=${keyframeId}` : '';
    return this.request(`/api/clip/${clipId}/keyframes${query}`);
  }

  async setAudioEQ(trackId: number, eq: { frequency: number; gain: number; q: number }): Promise<{ success: boolean; message: string }> {
    return this.request('/api/audio/mixer/eq', {
      method: 'POST',
      body: JSON.stringify({ track_id: trackId, ...eq }),
    });
  }

  async setAudioDuck(trackId: number, threshold: number, reduction: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/audio/mixer/duck', {
      method: 'POST',
      body: JSON.stringify({ track_id: trackId, threshold, reduction }),
    });
  }

  // ── Timeline ───────────────────────────────────────────────────

  async getTimeline(projectId: number): Promise<{ success: boolean; timeline: unknown }> {
    return this.request(`/api/timeline/${projectId}`);
  }

  async addTimelineTrack(projectId: number, data: { name: string; track_type: string; index: number }): Promise<{ success: boolean; track_id: number }> {
    return this.request(`/api/timeline/${projectId}/track`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deleteTimelineTrack(projectId: number, trackId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/track/${trackId}`, { method: 'DELETE' });
  }

  async addTimelineClip(projectId: number, data: { track_id: number; name: string; start_frame: number; duration_frames: number; in_point?: number; out_point?: number; source_path?: string }): Promise<{ success: boolean; clip_id: number }> {
    return this.request(`/api/timeline/${projectId}/clip`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateTimelineClip(projectId: number, clipId: number, data: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/clip/${clipId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteTimelineClip(projectId: number, clipId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/clip/${clipId}`, { method: 'DELETE' });
  }

  async splitTimelineClip(projectId: number, clipId: number, frame: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/clip/${clipId}/split`, {
      method: 'POST',
      body: JSON.stringify({ frame }),
    });
  }

  async rippleDelete(projectId: number, trackId: number, startFrame: number, durationFrames: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/edit/ripple-delete`, {
      method: 'POST',
      body: JSON.stringify({ track_id: trackId, start_frame: startFrame, duration_frames: durationFrames }),
    });
  }

  async slipClip(projectId: number, clipId: number, deltaFrames: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/edit/slip`, {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, delta_frames: deltaFrames }),
    });
  }

  async slideClip(projectId: number, clipId: number, deltaFrames: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/edit/slide`, {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, delta_frames: deltaFrames }),
    });
  }

  async setPlayhead(projectId: number, frame: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/playhead`, {
      method: 'PUT',
      body: JSON.stringify({ frame }),
    });
  }

  async getPlayhead(projectId: number): Promise<{ success: boolean; frame: number }> {
    return this.request(`/api/timeline/${projectId}/playhead`);
  }

  async playTimeline(projectId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/play`, { method: 'POST' });
  }

  async pauseTimeline(projectId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/pause`, { method: 'POST' });
  }

  async stopTimeline(projectId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/stop`, { method: 'POST' });
  }

  async stepTimeline(projectId: number, frames: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/timeline/${projectId}/step`, {
      method: 'POST',
      body: JSON.stringify({ frames }),
    });
  }

  async addTimelineMarker(projectId: number, data: { name: string; frame: number; color?: string; note?: string }): Promise<{ success: boolean; marker_id: number }> {
    return this.request(`/api/timeline/${projectId}/marker`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getTimelineMarkers(projectId: number): Promise<{ success: boolean; markers: Marker[] }> {
    return this.request(`/api/timeline/${projectId}/markers`);
  }

  async getClipsAtTime(projectId: number, frame: number): Promise<{ success: boolean; clips: Clip[] }> {
    return this.request(`/api/timeline/${projectId}/clips-at-time`, {
      method: 'POST',
      body: JSON.stringify({ frame }),
    });
  }

  async getTimelineDuration(projectId: number): Promise<{ success: boolean; duration_frames: number }> {
    return this.request(`/api/timeline/${projectId}/duration`);
  }

  // ── Compositor ─────────────────────────────────────────────────

  async getCompositorNodes(projectId: number): Promise<{ success: boolean; nodes: unknown[] }> {
    return this.request(`/api/compositor/nodes?project_id=${projectId}`);
  }

  async createCompositorNode(projectId: number, data: { node_type: string; name: string; x: number; y: number }): Promise<{ success: boolean; node_id: number }> {
    return this.request('/api/compositor/nodes', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId, ...data }),
    });
  }

  async updateCompositorNode(nodeId: number, data: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/compositor/nodes/${nodeId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteCompositorNode(nodeId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/compositor/nodes/${nodeId}`, { method: 'DELETE' });
  }

  async duplicateCompositorNode(nodeId: number): Promise<{ success: boolean; node_id: number }> {
    return this.request(`/api/compositor/nodes/${nodeId}/duplicate`, { method: 'POST' });
  }

  async createCompositorConnection(data: { from_node: number; from_port: string; to_node: number; to_port: string }): Promise<{ success: boolean; connection_id: number }> {
    return this.request('/api/compositor/connections', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getCompositorConnections(projectId: number): Promise<{ success: boolean; connections: unknown[] }> {
    return this.request(`/api/compositor/connections?project_id=${projectId}`);
  }

  async deleteCompositorConnection(connId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/compositor/connections/${connId}`, { method: 'DELETE' });
  }

  async precomposeCompositorNodes(data: { node_ids: number[]; name: string }): Promise<{ success: boolean; node_id: number }> {
    return this.request('/api/compositor/precompose', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async evaluateCompositor(projectId: number, frame: number): Promise<{ success: boolean; result: unknown }> {
    return this.request('/api/compositor/evaluate', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId, frame }),
    });
  }

  async getCompositorRenderChain(projectId: number): Promise<{ success: boolean; chain: unknown[] }> {
    return this.request(`/api/compositor/render-chain?project_id=${projectId}`);
  }

  async getCompositorPropertyDefs(): Promise<{ success: boolean; properties: unknown[] }> {
    return this.request('/api/compositor/property-defs');
  }

  async getCompositorBlendModes(): Promise<{ success: boolean; blend_modes: unknown[] }> {
    return this.request('/api/compositor/blend-modes');
  }

  // ── Effects VFX ────────────────────────────────────────────────

  async browseEffectsVFX(category?: string): Promise<{ success: boolean; effects: unknown[] }> {
    const query = category ? `?category=${category}` : '';
    return this.request(`/api/effects-vfx/browser${query}`);
  }

  async searchEffectsVFX(query: string): Promise<{ success: boolean; effects: unknown[] }> {
    return this.request('/api/effects-vfx/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  }

  async applyEffectVFX(clipId: number, effectId: number, parameters?: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request('/api/effects-vfx/apply', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, effect_id: effectId, parameters }),
    });
  }

  async removeEffectVFX(clipId: number, effectId: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/effects-vfx/remove', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, effect_id: effectId }),
    });
  }

  async reorderEffectVFX(clipId: number, effectId: number, newIndex: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/effects-vfx/reorder', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, effect_id: effectId, new_index: newIndex }),
    });
  }

  async getEffectVFXCategories(): Promise<{ success: boolean; categories: string[] }> {
    return this.request('/api/effects-vfx/categories');
  }

  async getEffectVFXDetail(effectId: number): Promise<{ success: boolean; effect: unknown }> {
    return this.request(`/api/effects-vfx/effect/${effectId}`);
  }

  // ── Color Grading ──────────────────────────────────────────────

  async getColorGradingLooks(): Promise<{ success: boolean; looks: unknown[] }> {
    return this.request('/api/color-grading/looks');
  }

  async applyColorGradingLook(clipId: number, lookId: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/color-grading/apply', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, look_id: lookId }),
    });
  }

  async setColorGradingCurves(clipId: number, curves: { red: number[]; green: number[]; blue: number[]; master: number[] }): Promise<{ success: boolean; message: string }> {
    return this.request('/api/color-grading/curves', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, ...curves }),
    });
  }

  async setColorGradingWheels(clipId: number, wheels: { lift: number[]; gamma: number[]; gain: number[] }): Promise<{ success: boolean; message: string }> {
    return this.request('/api/color-grading/wheels', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, ...wheels }),
    });
  }

  async getColorGradingScopeWaveform(clipId: number): Promise<{ success: boolean; scope: unknown }> {
    return this.request('/api/color-grading/scope/waveform', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId }),
    });
  }

  async getColorGradingScopeVectorscope(clipId: number): Promise<{ success: boolean; scope: unknown }> {
    return this.request('/api/color-grading/scope/vectorscope', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId }),
    });
  }

  // ── Transitions ────────────────────────────────────────────────

  async browseTransitions(category?: string): Promise<{ success: boolean; transitions: unknown[] }> {
    const query = category ? `?category=${category}` : '';
    return this.request(`/api/transitions/browser${query}`);
  }

  async searchTransitions(query: string): Promise<{ success: boolean; transitions: unknown[] }> {
    return this.request('/api/transitions/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  }

  async applyTransition(clipId: number, transitionId: number, durationFrames: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/transitions/apply', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, transition_id: transitionId, duration_frames: durationFrames }),
    });
  }

  async removeTransition(clipId: number, transitionId: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/transitions/remove', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, transition_id: transitionId }),
    });
  }

  async previewTransition(clipId: number, transitionId: number): Promise<{ success: boolean; preview_path: string }> {
    return this.request('/api/transitions/preview', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, transition_id: transitionId }),
    });
  }

  // ── Text ───────────────────────────────────────────────────────

  async getTextPresets(): Promise<{ success: boolean; presets: unknown[] }> {
    return this.request('/api/text/presets');
  }

  async applyTextPreset(clipId: number, presetId: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/text/apply', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, preset_id: presetId }),
    });
  }

  async renderText(clipId: number, text: string, style: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request('/api/text/render', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, text, style }),
    });
  }

  async animateText(clipId: number, animation: { type: string; duration_frames: number; easing?: string }): Promise<{ success: boolean; message: string }> {
    return this.request('/api/text/animate', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, ...animation }),
    });
  }

  // ── Graph Editor ───────────────────────────────────────────────

  async getGraphCurves(clipId: number): Promise<{ success: boolean; curves: unknown[] }> {
    return this.request(`/api/graph/curves?clip_id=${clipId}`);
  }

  async updateGraphCurve(curveId: number, data: { points: { x: number; y: number; interpolation: string }[] }): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/graph/curves/${curveId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteGraphCurve(curveId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/graph/curves/${curveId}`, { method: 'DELETE' });
  }

  async addGraphKeyframe(curveId: number, data: { x: number; y: number; interpolation?: string }): Promise<{ success: boolean; keyframe_id: number }> {
    return this.request('/api/graph/keyframe/add', {
      method: 'POST',
      body: JSON.stringify({ curve_id: curveId, ...data }),
    });
  }

  async removeGraphKeyframe(curveId: number, keyframeId: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/graph/keyframe/remove', {
      method: 'POST',
      body: JSON.stringify({ curve_id: curveId, keyframe_id: keyframeId }),
    });
  }

  async snapGraphKeyframe(curveId: number, keyframeId: number, snapTo: string): Promise<{ success: boolean; message: string }> {
    return this.request('/api/graph/snap', {
      method: 'POST',
      body: JSON.stringify({ curve_id: curveId, keyframe_id: keyframeId, snap_to: snapTo }),
    });
  }

  // ── Render Jobs ────────────────────────────────────────────────

  async getRenderJob(jobId: number): Promise<{ success: boolean; job: RenderJob }> {
    return this.request(`/api/render-jobs/${jobId}`);
  }

  async updateRenderJob(jobId: number, data: Partial<RenderJob>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/render-jobs/${jobId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async startRenderJob(jobId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/render-jobs/${jobId}/start`, { method: 'POST' });
  }

  async cancelRenderJob(jobId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/render-jobs/${jobId}/cancel`, { method: 'POST' });
  }

  async deleteRenderJob(jobId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/render-jobs/${jobId}`, { method: 'DELETE' });
  }

  async getRenderJobStatus(jobId: number): Promise<{ success: boolean; job: RenderJob }> {
    return this.request(`/api/render-jobs/${jobId}/status`);
  }

  async getRenderFormats(): Promise<{ success: boolean; formats: unknown[] }> {
    return this.request('/api/render-formats');
  }

  async getRenderPresets(): Promise<{ success: boolean; presets: unknown[] }> {
    return this.request('/api/render-presets');
  }

  // ── Playback ───────────────────────────────────────────────────

  async initPlayback(projectId: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/init', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId }),
    });
  }

  async playPlayback(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/play', { method: 'POST' });
  }

  async pausePlayback(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/pause', { method: 'POST' });
  }

  async stopPlayback(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/stop', { method: 'POST' });
  }

  async seekPlayback(frame: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/seek', {
      method: 'POST',
      body: JSON.stringify({ frame }),
    });
  }

  async framePlayback(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/frame', { method: 'POST' });
  }

  async loopPlayback(enabled: boolean): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/loop', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    });
  }

  async setPlaybackSpeed(speed: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/speed', {
      method: 'POST',
      body: JSON.stringify({ speed }),
    });
  }

  async setPlaybackResolution(resolution: string): Promise<{ success: boolean; message: string }> {
    return this.request('/api/playback/resolution', {
      method: 'POST',
      body: JSON.stringify({ resolution }),
    });
  }

  async getPlaybackFrameData(): Promise<{ success: boolean; frame_data: unknown }> {
    return this.request('/api/playback/frame-data');
  }

  // ── UI Preferences ────────────────────────────────────────────

  async getUIPreferences(): Promise<{ success: boolean; preferences: Record<string, unknown> }> {
    return this.request('/api/ui/preferences');
  }

  async updateUIPreferences(prefs: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request('/api/ui/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
  }

  async getUIWorkspaces(): Promise<{ success: boolean; workspaces: unknown[] }> {
    return this.request('/api/ui/workspaces');
  }

  async createUIWorkspace(data: { name: string; layout: Record<string, unknown> }): Promise<{ success: boolean; workspace_id: number }> {
    return this.request('/api/ui/workspaces', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateUIWorkspace(wsId: number, data: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/ui/workspaces/${wsId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteUIWorkspace(wsId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/ui/workspaces/${wsId}`, { method: 'DELETE' });
  }

  async activateUIWorkspace(wsId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/ui/workspaces/${wsId}/activate`, { method: 'POST' });
  }

  async getUIShortcuts(): Promise<{ success: boolean; shortcuts: Record<string, string> }> {
    return this.request('/api/ui/shortcuts');
  }

  async updateUIShortcuts(shortcuts: Record<string, string>): Promise<{ success: boolean; message: string }> {
    return this.request('/api/ui/shortcuts', {
      method: 'PUT',
      body: JSON.stringify(shortcuts),
    });
  }

  async getUIThemes(): Promise<{ success: boolean; themes: unknown[] }> {
    return this.request('/api/ui/themes');
  }

  async createUITheme(data: { name: string; colors: Record<string, string> }): Promise<{ success: boolean; theme_id: number }> {
    return this.request('/api/ui/themes', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getUIPanelStates(): Promise<{ success: boolean; panel_states: Record<string, unknown> }> {
    return this.request('/api/ui/panel-states');
  }

  async updateUIPanelStates(states: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request('/api/ui/panel-states', {
      method: 'PUT',
      body: JSON.stringify(states),
    });
  }

  // ── Project Templates ──────────────────────────────────────────

  async getProjectTemplates(): Promise<{ success: boolean; templates: unknown[] }> {
    return this.request('/api/project-templates');
  }

  async searchProjectTemplates(query: string): Promise<{ success: boolean; templates: unknown[] }> {
    return this.request('/api/project-templates/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  }

  async createProjectTemplate(data: { name: string; description: string; settings: Record<string, unknown> }): Promise<{ success: boolean; template_id: number }> {
    return this.request('/api/project-templates/create', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async saveProjectTemplate(templateId: number, data: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request('/api/project-templates/save', {
      method: 'POST',
      body: JSON.stringify({ template_id: templateId, ...data }),
    });
  }

  async deleteProjectTemplate(templateId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/project-templates/${templateId}`, { method: 'DELETE' });
  }

  // ── Effect Presets ─────────────────────────────────────────────

  async getEffectPresets(): Promise<{ success: boolean; presets: unknown[] }> {
    return this.request('/api/effect-presets');
  }

  async searchEffectPresets(query: string): Promise<{ success: boolean; presets: unknown[] }> {
    return this.request('/api/effect-presets/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  }

  async applyEffectPreset(clipId: number, presetId: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/effect-presets/apply', {
      method: 'POST',
      body: JSON.stringify({ clip_id: clipId, preset_id: presetId }),
    });
  }

  async saveEffectPreset(data: { name: string; effect_type: string; parameters: Record<string, unknown> }): Promise<{ success: boolean; preset_id: number }> {
    return this.request('/api/effect-presets/save', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deleteEffectPreset(presetId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/effect-presets/${presetId}`, { method: 'DELETE' });
  }

  async getEffectPresetCategories(): Promise<{ success: boolean; categories: string[] }> {
    return this.request('/api/effect-presets/categories');
  }

  // ── Media ──────────────────────────────────────────────────────

  async probeMedia(path: string): Promise<{ success: boolean; metadata: unknown }> {
    return this.request('/api/media/probe', {
      method: 'POST',
      body: JSON.stringify({ path }),
    });
  }

  async getMediaThumbnail(path: string, frame?: number): Promise<{ success: boolean; thumbnail_path: string }> {
    return this.request('/api/media/thumbnail', {
      method: 'POST',
      body: JSON.stringify({ path, frame }),
    });
  }

  async getMediaProxy(path: string): Promise<{ success: boolean; proxy_path: string }> {
    return this.request('/api/media/proxy', {
      method: 'POST',
      body: JSON.stringify({ path }),
    });
  }

  async getMediaLibrary(): Promise<{ success: boolean; media: unknown[] }> {
    return this.request('/api/media/library');
  }

  async scanMedia(directory: string): Promise<{ success: boolean; scanned: number }> {
    return this.request('/api/media/scan', {
      method: 'POST',
      body: JSON.stringify({ directory }),
    });
  }

  async generateStoryboard(projectId: number): Promise<{ success: boolean; storyboard_path: string }> {
    return this.request('/api/media/storyboard', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId }),
    });
  }

  async dropMedia(files: string[]): Promise<{ success: boolean; imported: number }> {
    return this.request('/api/media/drop', {
      method: 'POST',
      body: JSON.stringify({ files }),
    });
  }

  async createSmartCollection(data: { name: string; criteria: Record<string, unknown> }): Promise<{ success: boolean; collection_id: number }> {
    return this.request('/api/media/smart-collection', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // ── Speech ─────────────────────────────────────────────────────

  async getTTSVoices(): Promise<{ success: boolean; voices: unknown[] }> {
    return this.request('/api/speech/tts/voices');
  }

  async synthesizeTTS(text: string, voice?: string): Promise<{ success: boolean; audio_path: string }> {
    return this.request('/api/speech/tts', {
      method: 'POST',
      body: JSON.stringify({ text, voice }),
    });
  }

  async synthesizeTTSStream(text: string, voice?: string): Promise<{ success: boolean; stream_path: string }> {
    return this.request('/api/speech/tts/synthesize-stream', {
      method: 'POST',
      body: JSON.stringify({ text, voice }),
    });
  }

  async transcribeSTT(audioPath: string): Promise<{ success: boolean; transcript: string }> {
    return this.request('/api/speech/stt', {
      method: 'POST',
      body: JSON.stringify({ audio_path: audioPath }),
    });
  }

  async transcribeSTTLive(): Promise<{ success: boolean; stream_id: string }> {
    return this.request('/api/speech/stt/live', { method: 'POST' });
  }

  async stopSTT(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/speech/stt/stop', { method: 'POST' });
  }

  // ── GPU ────────────────────────────────────────────────────────

  async detectGPU(): Promise<{ success: boolean; gpu: unknown }> {
    return this.request('/api/gpu/detect');
  }

  async checkCUDA(): Promise<{ success: boolean; available: boolean }> {
    return this.request('/api/gpu/cuda/check');
  }

  async checkNVENC(): Promise<{ success: boolean; available: boolean }> {
    return this.request('/api/gpu/nvenc/check');
  }

  async checkNVDEC(): Promise<{ success: boolean; available: boolean }> {
    return this.request('/api/gpu/nvdec/check');
  }

  async allocateGPUMemory(size: number): Promise<{ success: boolean; message: string }> {
    return this.request('/api/gpu/memory/alloc', {
      method: 'POST',
      body: JSON.stringify({ size }),
    });
  }

  async routeGPUEffects(effectId: number, route: string): Promise<{ success: boolean; message: string }> {
    return this.request('/api/gpu/effects/route', {
      method: 'POST',
      body: JSON.stringify({ effect_id: effectId, route }),
    });
  }

  async getGPUEncodeConfig(): Promise<{ success: boolean; config: unknown }> {
    return this.request('/api/gpu/encode/config');
  }

  async updateGPUEncodeConfig(config: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request('/api/gpu/encode/config', {
      method: 'PUT',
      body: JSON.stringify(config),
    });
  }

  // ── Performance ────────────────────────────────────────────────

  async getGPUStatus(): Promise<{ success: boolean; status: unknown }> {
    return this.request('/api/performance/gpu/status');
  }

  async getGPUMemory(): Promise<{ success: boolean; memory: unknown }> {
    return this.request('/api/performance/gpu/memory');
  }

  async encodeGPU(data: { input_path: string; output_path: string; codec: string }): Promise<{ success: boolean; message: string }> {
    return this.request('/api/performance/gpu/encode', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async applyGPUEffects(data: { input_path: string; effects: unknown[] }): Promise<{ success: boolean; output_path: string }> {
    return this.request('/api/performance/gpu/effects', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async checkProxy(path: string): Promise<{ success: boolean; is_proxy: boolean }> {
    return this.request('/api/performance/proxy/check', {
      method: 'POST',
      body: JSON.stringify({ path }),
    });
  }

  async generateProxy(path: string): Promise<{ success: boolean; proxy_path: string }> {
    return this.request('/api/performance/proxy/generate', {
      method: 'POST',
      body: JSON.stringify({ path }),
    });
  }

  async runBenchmark(): Promise<{ success: boolean; results: unknown }> {
    return this.request('/api/performance/benchmark', { method: 'POST' });
  }

  async getPerformanceTier(): Promise<{ success: boolean; tier: string }> {
    return this.request('/api/performance/tier');
  }

  async setPerformanceTier(tier: string): Promise<{ success: boolean; message: string }> {
    return this.request('/api/performance/tier', {
      method: 'PUT',
      body: JSON.stringify({ tier }),
    });
  }

  async getPerformanceProfiles(): Promise<{ success: boolean; profiles: unknown[] }> {
    return this.request('/api/performance/profiles');
  }

  // ── Cache ──────────────────────────────────────────────────────

  async initCache(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/cache/init', { method: 'POST' });
  }

  async getCacheStats(): Promise<{ success: boolean; stats: unknown }> {
    return this.request('/api/cache/stats');
  }

  async clearCache(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/cache/clear', { method: 'POST' });
  }

  async pruneCache(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/cache/prune', { method: 'POST' });
  }

  // ── Learning ───────────────────────────────────────────────────

  async getKnowledgeGraph(): Promise<{ success: boolean; graph: unknown }> {
    return this.request('/api/learning/knowledge-graph');
  }

  async getKnowledgeGraphEntities(): Promise<{ success: boolean; entities: unknown[] }> {
    return this.request('/api/learning/knowledge-graph/entities');
  }

  async getKnowledgeGraphScenes(): Promise<{ success: boolean; scenes: unknown[] }> {
    return this.request('/api/learning/knowledge-graph/scenes');
  }

  async parseTranscript(transcript: string): Promise<{ success: boolean; parsed: unknown }> {
    return this.request('/api/learning/knowledge-graph/parse-transcript', {
      method: 'POST',
      body: JSON.stringify({ transcript }),
    });
  }

  async saveKnowledgeGraph(data: unknown): Promise<{ success: boolean; message: string }> {
    return this.request('/api/learning/knowledge-graph/save', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async loadKnowledgeGraph(projectId: number): Promise<{ success: boolean; graph: unknown }> {
    return this.request('/api/learning/knowledge-graph/load', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId }),
    });
  }

  async analyzePatterns(data: { project_id: number; type: string }): Promise<{ success: boolean; patterns: unknown[] }> {
    return this.request('/api/learning/patterns/analyze', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getStyleSignature(projectId: number): Promise<{ success: boolean; signature: unknown }> {
    return this.request('/api/learning/patterns/style-signature', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId }),
    });
  }

  async getSimilarStyles(signature: string): Promise<{ success: boolean; similar: unknown[] }> {
    return this.request('/api/learning/patterns/similar', {
      method: 'POST',
      body: JSON.stringify({ signature }),
    });
  }

  async learnFromReference(data: { project_id: number; reference_path: string }): Promise<{ success: boolean; message: string }> {
    return this.request('/api/learning/patterns/learn-reference', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getTrends(): Promise<{ success: boolean; trends: unknown[] }> {
    return this.request('/api/learning/trends');
  }

  async searchTrends(query: string): Promise<{ success: boolean; trends: unknown[] }> {
    return this.request('/api/learning/trends/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  }

  async getTrendRecommendations(): Promise<{ success: boolean; recommendations: unknown[] }> {
    return this.request('/api/learning/trends/recommendations');
  }

  async getTrendsHealth(): Promise<{ success: boolean; health: unknown }> {
    return this.request('/api/learning/trends/health');
  }

  async generateSuggestions(projectId: number): Promise<{ success: boolean; suggestions: unknown[] }> {
    return this.request('/api/learning/suggestions/generate', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId }),
    });
  }

  async getPendingSuggestions(): Promise<{ success: boolean; suggestions: unknown[] }> {
    return this.request('/api/learning/suggestions/pending');
  }

  async getSuggestionsStats(): Promise<{ success: boolean; stats: unknown }> {
    return this.request('/api/learning/suggestions/stats');
  }

  async acceptSuggestion(suggestionId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/learning/suggestions/${suggestionId}/accept`, { method: 'POST' });
  }

  async rejectSuggestion(suggestionId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/learning/suggestions/${suggestionId}/reject`, { method: 'POST' });
  }

  async recordFeedback(data: { suggestion_id: number; feedback: string; rating?: number }): Promise<{ success: boolean; message: string }> {
    return this.request('/api/learning/feedback/record', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getLearningPreferences(): Promise<{ success: boolean; preferences: unknown }> {
    return this.request('/api/learning/preferences');
  }

  async getLearningPreferencesSummary(): Promise<{ success: boolean; summary: unknown }> {
    return this.request('/api/learning/preferences/summary');
  }

  async getPersonalizedRecommendations(): Promise<{ success: boolean; recommendations: unknown[] }> {
    return this.request('/api/learning/personalized-recs');
  }

  async getLearningMetrics(): Promise<{ success: boolean; metrics: unknown }> {
    return this.request('/api/learning/metrics');
  }

  async analyzeFeedback(): Promise<{ success: boolean; analysis: unknown }> {
    return this.request('/api/learning/feedback/analyze');
  }

  // ── AI ─────────────────────────────────────────────────────────

  async getAIFeatures(): Promise<{ success: boolean; features: unknown[] }> {
    return this.request('/api/ai/features');
  }

  async transcribeAudio(audioPath: string): Promise<{ success: boolean; transcript: string }> {
    return this.request('/api/ai/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audio_path: audioPath }),
    });
  }

  async generateCaptions(data: { video_path: string; language?: string }): Promise<{ success: boolean; captions: unknown[] }> {
    return this.request('/api/ai/captions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async detectFaces(videoPath: string): Promise<{ success: boolean; faces: unknown[] }> {
    return this.request('/api/ai/faces', {
      method: 'POST',
      body: JSON.stringify({ video_path: videoPath }),
    });
  }

  async analyzeVideo(videoPath: string): Promise<{ success: boolean; analysis: unknown }> {
    return this.request('/api/ai/analyze', {
      method: 'POST',
      body: JSON.stringify({ video_path: videoPath }),
    });
  }

  async generateAIKeyframes(videoPath: string): Promise<{ success: boolean; keyframes: unknown[] }> {
    return this.request('/api/ai/keyframes', {
      method: 'POST',
      body: JSON.stringify({ video_path: videoPath }),
    });
  }

  async enhanceVideo(videoPath: string): Promise<{ success: boolean; output_path: string }> {
    return this.request('/api/ai/enhance', {
      method: 'POST',
      body: JSON.stringify({ video_path: videoPath }),
    });
  }

  // ── ML ─────────────────────────────────────────────────────────

  async getMLCapabilities(): Promise<{ success: boolean; capabilities: unknown }> {
    return this.request('/api/ml/capabilities');
  }

  async mlTranscribe(audioPath: string): Promise<{ success: boolean; transcript: string }> {
    return this.request('/api/ml/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audio_path: audioPath }),
    });
  }

  async mlFaceDetect(imagePath: string): Promise<{ success: boolean; faces: unknown[] }> {
    return this.request('/api/ml/face-detect', {
      method: 'POST',
      body: JSON.stringify({ image_path: imagePath }),
    });
  }

  async mlAnalyzeFrame(imagePath: string): Promise<{ success: boolean; analysis: unknown }> {
    return this.request('/api/ml/analyze-frame', {
      method: 'POST',
      body: JSON.stringify({ image_path: imagePath }),
    });
  }

  async mlGenerateCaption(imagePath: string): Promise<{ success: boolean; caption: string }> {
    return this.request('/api/ml/generate-caption', {
      method: 'POST',
      body: JSON.stringify({ image_path: imagePath }),
    });
  }

  async mlEnhanceAudio(audioPath: string): Promise<{ success: boolean; output_path: string }> {
    return this.request('/api/ml/enhance-audio', {
      method: 'POST',
      body: JSON.stringify({ audio_path: audioPath }),
    });
  }

  // ── Script ─────────────────────────────────────────────────────

  async generateScript(data: { prompt: string; style?: string }): Promise<{ success: boolean; script: string }> {
    return this.request('/api/script/generate', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // ── Video Analysis ─────────────────────────────────────────────

  async analyzeVideoContent(videoPath: string): Promise<{ success: boolean; analysis: unknown }> {
    return this.request('/api/video/analyze', {
      method: 'POST',
      body: JSON.stringify({ video_path: videoPath }),
    });
  }

  // ── Project Versions ───────────────────────────────────────────

  async getProjectVersions(projectId: number): Promise<{ success: boolean; versions: unknown[] }> {
    return this.request(`/api/project/${projectId}/versions`);
  }

  async restoreProjectVersion(projectId: number, versionId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/project/${projectId}/restore`, {
      method: 'POST',
      body: JSON.stringify({ version_id: versionId }),
    });
  }

  async getProjectDirty(projectId: number): Promise<{ success: boolean; dirty: boolean }> {
    return this.request(`/api/project/${projectId}/dirty`);
  }

  async autosaveProject(projectId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/project/${projectId}/autosave`, { method: 'POST' });
  }

  // ── Recovery ───────────────────────────────────────────────────

  async getRecoveryCandidates(): Promise<{ success: boolean; candidates: unknown[] }> {
    return this.request('/api/recovery/candidates');
  }

  // ── Compositions ────────────────────────────────────────────────

  async listCompositions(projectId: number): Promise<{
    success: boolean;
    compositions: Array<{
      id: number;
      project_id: number;
      name: string;
      width: number;
      height: number;
      fps: number;
      duration: number;
      parent_comp_id: number | null;
      status: string;
    }>;
    count: number;
  }> {
    return this.request(`/api/project/${projectId}/compositions`);
  }

  async createComposition(projectId: number, data: {
    name: string;
    width?: number;
    height?: number;
    fps?: number;
    duration?: number;
    parent_comp_id?: number;
  }): Promise<{ success: boolean; composition_id: number; message: string }> {
    return this.request(`/api/project/${projectId}/compositions`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getComposition(compId: number): Promise<{ success: boolean; composition: Record<string, unknown> }> {
    return this.request(`/api/composition/${compId}`);
  }

  async updateComposition(compId: number, data: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/composition/${compId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteComposition(compId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/composition/${compId}`, { method: 'DELETE' });
  }

  async duplicateComposition(compId: number, newName?: string): Promise<{ success: boolean; composition_id: number; message: string }> {
    return this.request(`/api/composition/${compId}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({ name: newName }),
    });
  }

  async nestComposition(compId: number, parentCompId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/composition/${compId}/nest`, {
      method: 'POST',
      body: JSON.stringify({ parent_comp_id: parentCompId }),
    });
  }

  async getCompositionAncestors(compId: number): Promise<{ success: boolean; ancestors: Array<Record<string, unknown>> }> {
    return this.request(`/api/composition/${compId}/ancestors`);
  }

  async getCompositionDescendants(compId: number): Promise<{ success: boolean; descendants: Array<Record<string, unknown>> }> {
    return this.request(`/api/composition/${compId}/descendants`);
  }

  async getCompositionLayers(compId: number): Promise<{ success: boolean; layers: Array<Record<string, unknown>> }> {
    return this.request(`/api/composition/${compId}/layers`);
  }

  async addCompositionLayer(compId: number, data: {
    layer_type: string;
    name: string;
    source_comp_id?: number;
    source_node_id?: number;
  }): Promise<{ success: boolean; layer_id: number; message: string }> {
    return this.request(`/api/composition/${compId}/layers`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async checkCompositionIntegrity(compId: number): Promise<{
    success: boolean;
    project_id: number;
    composition_count: number;
    issues: Array<{ type: string; severity: string; message: string }>;
    issue_count: number;
    is_valid: boolean;
  }> {
    return this.request(`/api/composition/${compId}/integrity`);
  }

  // ── Asset Registry ─────────────────────────────────────────────

  async listAssets(projectId: number, filters?: {
    status?: string;
    folder?: string;
    tag?: string;
    search?: string;
  }): Promise<{
    success: boolean;
    assets: Array<{
      id: string;
      project_id: number;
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
    }>;
    count: number;
  }> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.folder) params.set('folder', filters.folder);
    if (filters?.tag) params.set('tag', filters.tag);
    if (filters?.search) params.set('search', filters.search);
    const query = params.toString() ? `?${params.toString()}` : '';
    return this.request(`/api/project/${projectId}/assets${query}`);
  }

  async createAsset(projectId: number, data: {
    source_path: string;
    name?: string;
    media_type?: string;
  }): Promise<{ success: boolean; asset_id: string; message: string }> {
    return this.request(`/api/project/${projectId}/assets`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getAsset(assetId: string): Promise<{ success: boolean; asset: Record<string, unknown> }> {
    return this.request(`/api/asset/${assetId}`);
  }

  async updateAsset(assetId: string, data: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/asset/${assetId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteAsset(assetId: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/asset/${assetId}`, { method: 'DELETE' });
  }

  async verifyAsset(assetId: string): Promise<{ valid: boolean; status: string; error?: string }> {
    return this.request(`/api/asset/${assetId}/verify`, { method: 'POST' });
  }

  async relinkAsset(assetId: string, newPath: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/asset/${assetId}/relink`, {
      method: 'POST',
      body: JSON.stringify({ new_path: newPath }),
    });
  }

  async findMissingAssets(projectId: number): Promise<{
    success: boolean;
    missing: Array<Record<string, unknown>>;
    count: number;
  }> {
    return this.request(`/api/project/${projectId}/assets/missing`);
  }

  async findDuplicateAssets(projectId: number): Promise<{
    success: boolean;
    duplicates: Array<Array<Record<string, unknown>>>;
    count: number;
  }> {
    return this.request(`/api/project/${projectId}/assets/duplicates`);
  }

  async checkAssetIntegrity(projectId: number): Promise<{
    success: boolean;
    asset_count: number;
    issues: Array<{ type: string; severity: string; asset_id: string; asset_name: string; message: string }>;
    issue_count: number;
    is_valid: boolean;
  }> {
    return this.request(`/api/project/${projectId}/assets/integrity`);
  }

  async getAssetFolders(projectId: number): Promise<{ success: boolean; folders: string[] }> {
    return this.request(`/api/project/${projectId}/assets/folders`);
  }

  async getAssetTags(projectId: number): Promise<{ success: boolean; tags: string[] }> {
    return this.request(`/api/project/${projectId}/assets/tags`);
  }

  async enqueueImport(projectId: number, sourcePath: string): Promise<{ success: boolean; job_id: string; message: string }> {
    return this.request(`/api/project/${projectId}/import-queue`, {
      method: 'POST',
      body: JSON.stringify({ source_path: sourcePath }),
    });
  }

  async getImportJob(jobId: string): Promise<{ success: boolean; job: Record<string, unknown> }> {
    return this.request(`/api/import-queue/${jobId}`);
  }

  async cancelImportJob(jobId: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/import-queue/${jobId}/cancel`, { method: 'POST' });
  }

  // ── Layers ─────────────────────────────────────────────────────

  async listLayers(compId: number, includeHidden?: boolean): Promise<{
    success: boolean;
    layers: Array<Record<string, unknown>>;
    count: number;
  }> {
    const query = includeHidden ? '?include_hidden=true' : '';
    return this.request(`/api/composition/${compId}/layers${query}`);
  }

  async createLayer(compId: number, data: {
    name: string;
    layer_type?: string;
    parent_id?: number;
    source_asset_id?: string;
    source_comp_id?: number;
  }): Promise<{ success: boolean; layer_id: number; message: string }> {
    return this.request(`/api/composition/${compId}/layers`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getLayer(layerId: number): Promise<{ success: boolean; layer: Record<string, unknown> }> {
    return this.request(`/api/layer/${layerId}`);
  }

  async updateLayer(layerId: number, data: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/layer/${layerId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteLayer(layerId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/layer/${layerId}`, { method: 'DELETE' });
  }

  async duplicateLayer(layerId: number, newName?: string): Promise<{ success: boolean; layer_id: number; message: string }> {
    return this.request(`/api/layer/${layerId}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({ name: newName }),
    });
  }

  async setLayerParent(layerId: number, parentId: number | null): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/layer/${layerId}/parent`, {
      method: 'POST',
      body: JSON.stringify({ parent_id: parentId }),
    });
  }

  async toggleLayerSwitch(layerId: number, switchName: string, value?: boolean): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/layer/${layerId}/switch/${switchName}`, {
      method: 'POST',
      body: JSON.stringify({ value }),
    });
  }

  async setLayerTiming(layerId: number, data: {
    in_point?: number;
    out_point?: number;
    start_time?: number;
    stretch?: number;
  }): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/layer/${layerId}/timing`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async reorderLayers(compId: number, layerIds: number[]): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/composition/${compId}/layers/reorder`, {
      method: 'POST',
      body: JSON.stringify({ layer_ids: layerIds }),
    });
  }

  async checkLayerIntegrity(compId: number): Promise<{
    success: boolean;
    comp_id: number;
    layer_count: number;
    issues: Array<{ type: string; severity: string; message: string }>;
    issue_count: number;
    is_valid: boolean;
  }> {
    return this.request(`/api/composition/${compId}/layers/integrity`);
  }

  // ── Health & Version ──────────────────────────────────────────

  async getHealth(): Promise<{ success: boolean; status: string }> {
    return this.request('/api/health');
  }

  async getServerState(): Promise<{ success: boolean; state: unknown }> {
    return this.request('/api/server/state');
  }

  async getVersion(): Promise<{ success: boolean; version: string }> {
    return this.request('/api/version');
  }

  // ── Update & Sync ──────────────────────────────────────────────

  async checkUpdate(): Promise<{ success: boolean; update_available: boolean }> {
    return this.request('/api/update/check', { method: 'POST' });
  }

  async updateFrontend(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/update/frontend', { method: 'POST' });
  }

  async updateBackend(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/update/backend', { method: 'POST' });
  }

  async syncFrontend(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/sync/frontend', { method: 'POST' });
  }

  // ── Testing ────────────────────────────────────────────────────

  async runTests(): Promise<{ success: boolean; results: unknown }> {
    return this.request('/api/testing/run', { method: 'POST' });
  }

  async getTestResults(): Promise<{ success: boolean; results: unknown }> {
    return this.request('/api/testing/results');
  }

  async getQualityScore(): Promise<{ success: boolean; score: number }> {
    return this.request('/api/testing/quality-score');
  }

  async runTestingBenchmark(): Promise<{ success: boolean; results: unknown }> {
    return this.request('/api/testing/benchmark', { method: 'POST' });
  }

  // ── Project Export/Import ──────────────────────────────────────

  async exportProject(projectId: number, format: string): Promise<{ success: boolean; export_path: string }> {
    return this.request(`/api/project/${projectId}/export`, {
      method: 'POST',
      body: JSON.stringify({ format }),
    });
  }

  async importProject(data: { path: string; name?: string }): Promise<{ success: boolean; project_id: number }> {
    return this.request('/api/project/import', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // ── Auto-saves ─────────────────────────────────────────────────

  async getAutoSaves(): Promise<{ success: boolean; auto_saves: unknown[] }> {
    return this.request('/api/project/auto-saves');
  }

  async recoverAutoSave(autoSaveId: number): Promise<{ success: boolean; project_id: number }> {
    return this.request('/api/project/auto-save/recover', {
      method: 'POST',
      body: JSON.stringify({ auto_save_id: autoSaveId }),
    });
  }

  // ── Save As / Duplicate ────────────────────────────────────────

  async saveProjectAs(projectId: number, newName: string): Promise<{ success: boolean; project_id: number; message: string }> {
    return this.request(`/api/project/${projectId}/save-as`, {
      method: 'POST',
      body: JSON.stringify({ name: newName }),
    });
  }

  async duplicateProject(projectId: number): Promise<{ success: boolean; project_id: number; name: string; message: string }> {
    return this.request(`/api/project/${projectId}/duplicate`, {
      method: 'POST',
    });
  }

  // ── Integrity Check ────────────────────────────────────────────

  async checkProjectIntegrity(projectId: number): Promise<{
    success: boolean;
    project_id: number;
    project_name: string;
    issues: Array<{ type: string; severity: string; message: string }>;
    issue_count: number;
    error_count: number;
    warning_count: number;
    is_valid: boolean;
  }> {
    return this.request(`/api/project/${projectId}/integrity`);
  }

  // ── Concurrent-Save Lock ───────────────────────────────────────

  async lockProject(projectId: number, clientId: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/project/${projectId}/lock`, {
      method: 'POST',
      body: JSON.stringify({ client_id: clientId }),
    });
  }

  async unlockProject(projectId: number, clientId: string): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/project/${projectId}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ client_id: clientId }),
    });
  }

  // ── Migration ──────────────────────────────────────────────────

  async migrateProject(projectId: number): Promise<{ success: boolean; message: string; version: string }> {
    return this.request(`/api/project/${projectId}/migrate`, {
      method: 'POST',
    });
  }
}

// Singleton instance
export const apiClient = new APIClient();
export default apiClient;
