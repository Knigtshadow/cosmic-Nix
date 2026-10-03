/**
 * Project Save/Load Engine
 *
 * Ported from D:/AI learn/10 - Project Save Load System/project-engine.js
 * Phase 10 — Project Save/Load, Auto-save, Recent Projects
 *
 * Uses localStorage for auto-save and recent projects,
 * File API for manual save/load,
 * Flask REST API for backend persistence.
 */

import { useAppStore } from '../stores/appStore.ts';
import { apiClient } from '../api/api-client.ts';

export interface ProjectSettings {
  frameRate: number;
  durationFrames: number;
  width: number;
  height: number;
  backgroundColor: string;
}

export interface SerializedClip {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'text' | 'image';
  trackId: string;
  startFrame: number;
  durationFrames: number;
  color?: string;
  inPoint?: number;
  outPoint?: number;
  source?: string;
  metadata?: Record<string, unknown>;
}

export interface SerializedTrack {
  id: string;
  name: string;
  type: 'video' | 'audio';
  index: number;
  muted: boolean;
  locked: boolean;
  clips: SerializedClip[];
}

export interface Marker {
  id: string;
  frame: number;
  name: string;
  color: string;
}

export interface ProjectFile {
  version: string;
  created: string;
  modified: string;
  name: string;
  description: string;
  settings: ProjectSettings;
  tracks: SerializedTrack[];
  markers: Marker[];
  metadata: Record<string, unknown>;
}

const AUTO_SAVE_KEY = 'cosmic_autosaver';
const AUTO_SAVE_TIME_KEY = 'cosmic_autosaver_time';
const RECENT_PROJECTS_KEY = 'cosmic_recent_projects';

let _created: string | null = null;
let _hasUnsavedChanges = false;
let _autoSaveInterval: ReturnType<typeof setInterval> | null = null;

// ── Project Data Model ───────────────────────────────────────────

/**
 * Serialize the current app state into a ProjectFile.
 */
export const getProjectData = (): ProjectFile => {
  const state = useAppStore.getState();

  // Get tracks from the timeline state (or use defaults)
  const tracks = (state as any).timelineTracks || defaultTracks();

  return {
    version: '1.0',
    created: _created || new Date().toISOString(),
    modified: new Date().toISOString(),
    name: (state as any).projectName || 'Untitled',
    description: (state as any).projectDescription || '',
    settings: {
      frameRate: (state as any).frameRate || 23.976,
      durationFrames: (state as any).durationFrames || 2160,
      width: (state as any).projectWidth || 1920,
      height: (state as any).projectHeight || 1080,
      backgroundColor: '#000000',
    },
    tracks: tracks.map((t: any) => ({
      id: t.id,
      name: t.name,
      type: t.type,
      index: t.index,
      muted: t.muted,
      locked: t.locked,
      clips: (t.clips || []).map((c: any) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        trackId: t.id,
        startFrame: c.startFrame || c.start || 0,
        durationFrames: c.durationFrames || c.width || 100,
        color: c.color,
        inPoint: c.inPoint || 0,
        outPoint: c.outPoint || c.durationFrames || c.width,
        source: c.src || c.source || '',
        metadata: c.metadata || {},
      })),
    })),
    markers: (state as any).markers || [],
    metadata: (state as any).projectMetadata || {},
  };
};

function defaultTracks(): SerializedTrack[] {
  return [
    { id: 'v1', name: 'V1', type: 'video' as const, index: 2, muted: false, locked: false, clips: [] },
    { id: 'v2', name: 'V2', type: 'video' as const, index: 1, muted: false, locked: false, clips: [] },
    { id: 'v3', name: 'V3', type: 'video' as const, index: 0, muted: false, locked: false, clips: [] },
    { id: 'a1', name: 'A1', type: 'audio' as const, index: 3, muted: false, locked: false, clips: [] },
    { id: 'a2', name: 'A2', type: 'audio' as const, index: 4, muted: false, locked: false, clips: [] },
  ];
}

function _getTrackColor(type: string): string {
  const colors: Record<string, string> = {
    video: '#0A84FF',
    audio: '#28BC4E',
    text: '#FF9F1C',
  };
  return colors[type] || '#868686';
};

// ── Validation ───────────────────────────────────────────────────

export const validateProjectData = (data: unknown): data is ProjectFile => {
  if (!data || typeof data !== 'object') return false;
  const d = data as any;
  if (!d.version) return false;
  if (!d.tracks || !Array.isArray(d.tracks)) return false;
  if (!d.settings) return false;
  for (const track of d.tracks) {
    if (!track.id) return false;
    if (!track.clips || !Array.isArray(track.clips)) return false;
  }
  return true;
};

// ── Apply Project Data ────────────────────────────────────────────

export const applyProjectData = (data: ProjectFile): void => {
  if (!validateProjectData(data)) {
    throw new Error('Invalid project file format');
  }

  const state = useAppStore.getState();
  const anyState = state as any;

  // Update settings
  anyState.frameRate = data.settings.frameRate || 23.976;
  anyState.durationFrames = data.settings.durationFrames || 2160;

  // Clear existing data and load
  const tracks: any[] = [];
  const clips: any[] = [];

  for (const trackData of data.tracks) {
    const track = {
      id: trackData.id,
      name: trackData.name,
      type: trackData.type,
      index: trackData.index || 0,
      muted: trackData.muted || false,
      locked: trackData.locked || false,
      clips: trackData.clips.map((c) => c.id),
    };
    tracks.push(track);

    for (const clipData of trackData.clips) {
      clips.push({
        id: clipData.id,
        name: clipData.name,
        type: clipData.type,
        trackId: trackData.id,
        startFrame: clipData.startFrame || 0,
        durationFrames: clipData.durationFrames || 100,
        color: clipData.color || _getTrackColor(trackData.type),
        inPoint: clipData.inPoint || 0,
        outPoint: clipData.outPoint || clipData.durationFrames,
        source: clipData.source || '',
        metadata: clipData.metadata || {},
      });
    }
  }

  anyState.timelineTracks = tracks;
  anyState.timelineClips = clips;
  anyState.markers = data.markers || [];

  // Update metadata
  anyState.projectName = data.name || 'Untitled';
  anyState.projectDescription = data.description || '';
  anyState.projectWidth = data.settings.width || 1920;
  anyState.projectHeight = data.settings.height || 1080;
  anyState.projectMetadata = data.metadata || {};
  _created = data.created;

  _hasUnsavedChanges = false;
};

// ── New Project ───────────────────────────────────────────────────

export const newProject = (): void => {
  const state = useAppStore.getState() as any;
  state.timelineTracks = defaultTracks();
  state.timelineClips = [];
  state.markers = [];
  state.currentTime = 0;
  state.projectName = 'Untitled';
  state.projectDescription = '';
  _hasUnsavedChanges = true;
  clearAutoSave();
};

// ── Save Operations ──────────────────────────────────────────────

export const saveProject = (filename?: string): void => {
  const data = getProjectData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || (data.name.replace(/\s+/g, '_') + '.cosmic');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  _hasUnsavedChanges = false;
};

export const saveProjectAs = (): void => {
  const name = prompt('Enter project name:', (useAppStore.getState() as any).projectName || 'Untitled');
  if (name && name.trim()) {
    (useAppStore.getState() as any).projectName = name.trim();
    saveProject(name.trim().replace(/\s+/g, '_') + '.cosmic');
  }
};

// ── Auto-Save ────────────────────────────────────────────────────

export const startAutoSave = (intervalMs: number = 5 * 60 * 1000): void => {
  if (_autoSaveInterval) return;

  _autoSaveInterval = setInterval(() => {
    try {
      const data = getProjectData();
      localStorage.setItem(AUTO_SAVE_KEY, JSON.stringify(data));
      localStorage.setItem(AUTO_SAVE_TIME_KEY, Date.now().toString());
    } catch (e) {
      console.warn('Auto-save failed:', e);
    }
  }, intervalMs);
};

export const stopAutoSave = (): void => {
  if (_autoSaveInterval) {
    clearInterval(_autoSaveInterval);
    _autoSaveInterval = null;
  }
};

export const loadFromAutoSave = (): { data: ProjectFile; timestamp: number } | null => {
  try {
    const dataStr = localStorage.getItem(AUTO_SAVE_KEY);
    if (!dataStr) return null;

    const data: ProjectFile = JSON.parse(dataStr);
    const tsStr = localStorage.getItem(AUTO_SAVE_TIME_KEY);
    const timestamp = tsStr ? parseInt(tsStr, 10) : 0;

    return { data, timestamp };
  } catch (e) {
    return null;
  }
};

export const clearAutoSave = (): void => {
  try {
    localStorage.removeItem(AUTO_SAVE_KEY);
    localStorage.removeItem(AUTO_SAVE_TIME_KEY);
  } catch (e) {
    // Ignore
  }
};

export const hasUnsavedChanges = (): boolean => _hasUnsavedChanges;
export const markDirty = (): void => { _hasUnsavedChanges = true; };

// ── Backend API Sync ─────────────────────────────────────────────

let _backendProjectId: number | null = null;

export const setBackendProjectId = (id: number | null): void => {
  _backendProjectId = id;
};

export const getBackendProjectId = (): number | null => _backendProjectId;

/**
 * Save current project state to backend API.
 */
export const saveToBackend = async (): Promise<void> => {
  const data = getProjectData();
  const state = useAppStore.getState();

  try {
    if (_backendProjectId) {
      // Update existing project
      await apiClient.updateProject(_backendProjectId, {
        name: data.name,
        description: data.description,
        width: data.settings.width,
        height: data.settings.height,
        fps: data.settings.frameRate,
      });

      // Sync tracks and clips
      for (const track of data.tracks) {
        // Track sync would go here
      }
    } else {
      // Create new project
      const result = await apiClient.createProject({
        name: data.name,
        width: data.settings.width,
        height: data.settings.height,
        fps: data.settings.frameRate,
        description: data.description,
      });
      _backendProjectId = result.project_id;
    }

    _hasUnsavedChanges = false;
  } catch (e) {
    console.error('Backend save failed:', e);
    throw e;
  }
};

/**
 * Load project from backend API.
 */
export const loadFromBackend = async (projectId: number): Promise<void> => {
  try {
    const result = await apiClient.getProject(projectId);
    const { project, tracks, clips } = result;

    // Apply project settings
    useAppStore.getState().setProjectName(project.name);
    useAppStore.getState().setProjectDescription(project.description);
    useAppStore.getState().setProjectSettings({
      width: project.width,
      height: project.height,
      frameRate: project.fps,
    });

    // Apply tracks and clips
    for (const track of tracks as any[]) {
      useAppStore.getState().addTrack({
        id: String(track.id),
        name: track.name,
        type: track.track_type as 'video' | 'audio',
        index: track.index,
        muted: !!track.muted,
        locked: !!track.locked,
        clips: ((track.clips || []) as any[]).map((c) => String(c.id)),
      });
    }

    for (const clip of clips as any[]) {
      useAppStore.getState().addClip({
        id: String(clip.id),
        name: clip.name,
        type: clip.clip_type as 'video' | 'audio' | 'text' | 'image',
        trackId: String(clip.track_id),
        startFrame: clip.start_frame,
        durationFrames: clip.duration_frames,
        color: clip.color,
      });
    }

    _backendProjectId = projectId;
    _hasUnsavedChanges = false;
  } catch (e) {
    console.error('Backend load failed:', e);
    throw e;
  }
};

/**
 * List all projects from backend.
 */
export const listBackendProjects = async (): Promise<Array<{ id: number; name: string; modified_at: string }>> => {
  try {
    const result = await apiClient.listProjects();
    return result.projects.map((p) => ({
      id: p.id,
      name: p.name,
      modified_at: p.modified_at,
    }));
  } catch (e) {
    console.error('Backend list failed:', e);
    return [];
  }
};

// ── Load Operations ──────────────────────────────────────────────

export const loadFromFile = (file: File): Promise<void> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const data: ProjectFile = JSON.parse(text);
        applyProjectData(data);
        _addRecentProject(file.name);
        resolve();
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = () => {
      reject(new Error('File read error'));
    };

    reader.readAsText(file);
  });
};

export const loadFromURL = (url: string): Promise<ProjectFile> => {
  return fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error('HTTP error: ' + response.status);
      return response.text();
    })
    .then((text) => {
      const data: ProjectFile = JSON.parse(text);
      applyProjectData(data);
      return data;
    });
};

// ── Recent Projects ──────────────────────────────────────────────

export const getRecentProjects = (): string[] => {
  try {
    const projects = localStorage.getItem(RECENT_PROJECTS_KEY);
    return projects ? JSON.parse(projects) : [];
  } catch (e) {
    return [];
  }
};

export const _addRecentProject = (name: string): void => {
  let projects = getRecentProjects();
  projects = projects.filter((p) => p !== name);
  projects.unshift(name);
  if (projects.length > 10) projects = projects.slice(0, 10);
  localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(projects));
};

export const clearRecentProjects = (): void => {
  localStorage.removeItem(RECENT_PROJECTS_KEY);
};
