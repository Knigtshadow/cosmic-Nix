/**
 * API Client — typed fetch wrappers for the Flask backend.
 *
 * The renderer is served by the Flask sidecar, so relative `/api` paths are
 * same-origin in production. The Vite dev server proxies `/api` to the backend
 * as well. `window.__COSMIC_API_BASE__` is an optional escape hatch for tests
 * or for loading the UI from `file://`.
 */

const injectedBase =
  typeof window !== 'undefined' && typeof window.__COSMIC_API_BASE__ === 'string'
    ? window.__COSMIC_API_BASE__.replace(/\/$/, '')
    : '';

const BASE = `${injectedBase}/api`;

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    ...options,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`API ${options?.method ?? 'GET'} ${path} → ${res.status}: ${body}`);
  }
  return res.json();
}

// ── Projects ────────────────────────────────────────────────────────
export const getProjects = () => request<any[]>('/project');
export const getProject = (id: number) => request<any>(`/project/${id}`);
export const createProject = (data: { name: string; width?: number; height?: number; fps?: number }) =>
  request<any>('/project', { method: 'POST', body: JSON.stringify(data) });
export const updateProject = (id: number, data: Record<string, unknown>) =>
  request<any>(`/project/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteProject = (id: number) =>
  request<any>(`/project/${id}`, { method: 'DELETE' });
export const getProjectDirty = (id: number) => request<{ dirty: boolean }>(`/project/${id}/dirty`);

// ── Tracks ──────────────────────────────────────────────────────────
export const getTrack = (id: number) => request<any>(`/track/${id}`);
export const updateTrack = (id: number, data: Record<string, unknown>) =>
  request<any>(`/track/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteTrack = (id: number) =>
  request<any>(`/track/${id}`, { method: 'DELETE' });

// ── Clips ────────────────────────────────────────────────────────────
export const getClip = (id: number) => request<any>(`/clip/${id}`);
export const updateClip = (id: number, data: Record<string, unknown>) =>
  request<any>(`/clip/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteClip = (id: number) =>
  request<any>(`/clip/${id}`, { method: 'DELETE' });
export const moveClip = (id: number, data: { newTrackId: number; newStartFrame: number }) =>
  request<any>(`/clip/${id}/move`, { method: 'POST', body: JSON.stringify(data) });

// ── Effects ──────────────────────────────────────────────────────────
export const addEffect = (clipId: number, effectType: string) =>
  request<any>(`/clip/${clipId}/effects`, { method: 'POST', body: JSON.stringify({ effectType }) });
export const updateEffect = (clipId: number, effectIndex: number, params: Record<string, unknown>) =>
  request<any>(`/clip/${clipId}/effects/${effectIndex}`, { method: 'PUT', body: JSON.stringify(params) });
export const removeEffect = (clipId: number, effectIndex: number) =>
  request<any>(`/clip/${clipId}/effects/${effectIndex}`, { method: 'DELETE' });

// ── Keyframes ────────────────────────────────────────────────────────
export const addKeyframe = (clipId: number, data: { prop: string; time: number; value: number }) =>
  request<any>(`/clip/${clipId}/keyframes`, { method: 'POST', body: JSON.stringify(data) });
export const getKeyframes = (clipId: number) => request<any[]>(`/clip/${clipId}/keyframes`);
export const updateKeyframe = (clipId: number, kfId: number, data: Record<string, unknown>) =>
  request<any>(`/clip/${clipId}/keyframes/${kfId}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteKeyframe = (clipId: number, kfId: number) =>
  request<any>(`/clip/${clipId}/keyframes/${kfId}`, { method: 'DELETE' });

// ── Markers ──────────────────────────────────────────────────────────
export const addMarker = (projectId: number, data: { frame: number; name: string }) =>
  request<any>(`/project/${projectId}/markers`, { method: 'POST', body: JSON.stringify(data) });
export const getMarkers = (projectId: number) => request<any[]>(`/project/${projectId}/markers`);

// ── Render ───────────────────────────────────────────────────────────
export const getRenderCapabilities = () => request<any>('/render/capabilities');
export const startRender = (data: Record<string, unknown>) =>
  request<any>('/render', { method: 'POST', body: JSON.stringify(data) });
export const getRenderStatus = (jobId: number) => request<any>(`/render/${jobId}/status`);
export const renderTest = (data: Record<string, unknown>) =>
  request<any>('/render/test', { method: 'POST', body: JSON.stringify(data) });

// ── Media ────────────────────────────────────────────────────────────
export const getMediaThumbnail = (data: { path: string }) =>
  request<{ thumbnailPath: string }>('/media/thumbnail', { method: 'POST', body: JSON.stringify(data) });
export const getVideoThumbnail = (data: { videoPath: string }) =>
  request<{ thumbnailPath: string }>('/video/thumbnail', { method: 'POST', body: JSON.stringify(data) });

export default {
  getProjects,
  getProject,
  createProject,
  updateProject,
  deleteProject,
  getProjectDirty,
  getTrack,
  updateTrack,
  deleteTrack,
  getClip,
  updateClip,
  deleteClip,
  moveClip,
  addEffect,
  updateEffect,
  removeEffect,
  addKeyframe,
  getKeyframes,
  updateKeyframe,
  deleteKeyframe,
  addMarker,
  getMarkers,
  getRenderCapabilities,
  startRender,
  getRenderStatus,
  renderTest,
  getMediaThumbnail,
  getVideoThumbnail,
};
