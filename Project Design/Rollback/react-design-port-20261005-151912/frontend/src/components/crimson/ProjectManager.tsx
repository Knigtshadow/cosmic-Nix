import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/api/api-client.ts';
import { useAppStore } from '@/stores/appStore.ts';
import { loadFromBackend, saveToBackend, setBackendProjectId, getBackendProjectId } from '@/engines/projectEngine.ts';

/* ── Project Manager Panel ─────────────────────────────────────────
   Connects to Flask backend API for project CRUD operations.
   Replaces localStorage-only project management with real API calls.
   ────────────────────────────────────────────────────────────────── */

interface ProjectListItem {
  id: number;
  name: string;
  description: string;
  created_at: string;
  modified_at: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
}

export const ProjectManager: React.FC = () => {
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWidth, setNewWidth] = useState(1920);
  const [newHeight, setNewHeight] = useState(1080);
  const [newFps, setNewFps] = useState(23.976);
  const [newDescription, setNewDescription] = useState('');

  const projectName = useAppStore((s) => s.projectName);
  const setProjectName = useAppStore((s) => s.setProjectName);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.listProjects();
      setProjects(result.projects || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load projects');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setLoading(true);
    try {
      const result = await apiClient.createProject({
        name: newName.trim(),
        width: newWidth,
        height: newHeight,
        fps: newFps,
        description: newDescription.trim(),
      });
      setBackendProjectId(result.project_id);
      setProjectName(newName.trim());
      setShowCreate(false);
      setNewName('');
      setNewDescription('');
      await fetchProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create project');
    } finally {
      setLoading(false);
    }
  };

  const handleOpen = async (projectId: number) => {
    setLoading(true);
    setError(null);
    try {
      await loadFromBackend(projectId);
      setBackendProjectId(projectId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to open project');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (projectId: number) => {
    if (!confirm('Delete this project? This cannot be undone.')) return;
    setLoading(true);
    try {
      await apiClient.deleteProject(projectId);
      await fetchProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete project');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setLoading(true);
    setError(null);
    try {
      await saveToBackend();
      alert('Project saved to backend');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save project');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAs = async () => {
    const currentName = projectName || 'Untitled';
    const newName = prompt('Save as (enter new name):', currentName);
    if (!newName || !newName.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const backendId = getBackendProjectId();
      if (!backendId) {
        setError('No backend project ID. Save first.');
        return;
      }
      const result = await apiClient.saveProjectAs(backendId, newName.trim());
      alert(`Project saved as "${newName.trim()}" (ID: ${result.project_id})`);
      await fetchProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save as');
    } finally {
      setLoading(false);
    }
  };

  const handleDuplicate = async () => {
    setLoading(true);
    setError(null);
    try {
      const backendId = getBackendProjectId();
      if (!backendId) {
        setError('No backend project ID. Save first.');
        return;
      }
      const result = await apiClient.duplicateProject(backendId);
      alert(`Project duplicated as "${result.name}" (ID: ${result.project_id})`);
      await fetchProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to duplicate project');
    } finally {
      setLoading(false);
    }
  };

  const handleIntegrityCheck = async () => {
    setLoading(true);
    setError(null);
    try {
      const backendId = getBackendProjectId();
      if (!backendId) {
        setError('No backend project ID. Save first.');
        return;
      }
      const result = await apiClient.checkProjectIntegrity(backendId);
      if (result.is_valid) {
        alert(`Project "${result.project_name}" is valid. No errors found.`);
      } else {
        const lines = result.issues.map((i: any) => `[${i.severity.toUpperCase()}] ${i.message}`);
        alert(`Integrity check found ${result.issue_count} issue(s):\n\n${lines.join('\n')}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed integrity check');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString();
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-white/5">
        <h2 className="text-xs font-bold text-white/80 uppercase tracking-wider">Projects</h2>
        <div className="flex gap-1">
          <button
            onClick={fetchProjects}
            className="px-2 py-1 text-[10px] rounded bg-white/5 hover:bg-white/10 text-white/60 hover:text-white/80 transition-colors"
            title="Refresh"
          >
            Refresh
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="px-2 py-1 text-[10px] rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 transition-colors"
          >
            New
          </button>
          <button
            onClick={handleSave}
            className="px-2 py-1 text-[10px] rounded bg-green-500/20 hover:bg-green-500/30 text-green-400 transition-colors"
            title="Save current project to backend"
          >
            Save
          </button>
          <button
            onClick={handleSaveAs}
            className="px-2 py-1 text-[10px] rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 transition-colors"
            title="Save project as a new copy"
          >
            Save As
          </button>
          <button
            onClick={handleDuplicate}
            className="px-2 py-1 text-[10px] rounded bg-teal-500/20 hover:bg-teal-500/30 text-teal-400 transition-colors"
            title="Duplicate project"
          >
            Duplicate
          </button>
          <button
            onClick={handleIntegrityCheck}
            className="px-2 py-1 text-[10px] rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 transition-colors"
            title="Check project integrity"
          >
            Verify
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mx-3 mt-2 p-2 rounded bg-red-500/10 border border-red-500/20 text-red-400 text-[10px]">
          {error}
          <button onClick={() => setError(null)} className="ml-2 text-red-300 hover:text-red-200">Dismiss</button>
        </div>
      )}

      {/* Create Form */}
      {showCreate && (
        <div className="p-3 border-b border-white/5 bg-white/[0.02]">
          <div className="space-y-2">
            <input
              type="text"
              placeholder="Project name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none focus:border-blue-500/50"
            />
            <div className="flex gap-2">
              <select
                value={newWidth}
                onChange={(e) => setNewWidth(Number(e.target.value))}
                className="flex-1 px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
              >
                <option value={1920}>1920 (Full HD)</option>
                <option value={3840}>3840 (4K)</option>
                <option value={1280}>1280 (HD)</option>
                <option value={2560}>2560 (2K)</option>
              </select>
              <select
                value={newHeight}
                onChange={(e) => setNewHeight(Number(e.target.value))}
                className="flex-1 px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
              >
                <option value={1080}>1080</option>
                <option value={2160}>2160</option>
                <option value={720}>720</option>
              </select>
            </div>
            <select
              value={newFps}
              onChange={(e) => setNewFps(Number(e.target.value))}
              className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
            >
              <option value={23.976}>23.976 fps (Film)</option>
              <option value={24}>24 fps (Cinema)</option>
              <option value={25}>25 fps (PAL)</option>
              <option value={30}>30 fps (NTSC)</option>
              <option value={60}>60 fps (Slow-mo)</option>
            </select>
            <textarea
              placeholder="Description (optional)"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              rows={2}
              className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none focus:border-blue-500/50 resize-none"
            />
            <div className="flex gap-2">
              <button
                onClick={handleCreate}
                disabled={!newName.trim() || loading}
                className="flex-1 px-3 py-1.5 text-xs rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                Create
              </button>
              <button
                onClick={() => setShowCreate(false)}
                className="px-3 py-1.5 text-xs rounded bg-white/5 hover:bg-white/10 text-white/60 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Project List */}
      <div className="flex-1 overflow-y-auto">
        {loading && projects.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-white/30 text-xs">
            Loading projects...
          </div>
        ) : projects.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-white/30 text-xs">
            No projects found
          </div>
        ) : (
          <div className="p-2 space-y-1">
            {projects.map((project) => (
              <div
                key={project.id}
                className="group p-2 rounded bg-white/[0.02] hover:bg-white/[0.05] border border-transparent hover:border-white/5 transition-all cursor-pointer"
                onClick={() => handleOpen(project.id)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-white/80 truncate">
                      {project.name}
                    </div>
                    <div className="text-[10px] text-white/40 mt-0.5">
                      {project.width}x{project.height} @ {project.fps}fps
                    </div>
                    <div className="text-[10px] text-white/30 mt-0.5">
                      Modified: {formatDate(project.modified_at)}
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(project.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 text-[10px] rounded bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-all"
                    title="Delete project"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Current Project Info */}
      <div className="p-2 border-t border-white/5 bg-white/[0.02]">
        <div className="text-[10px] text-white/40">
          Current: <span className="text-white/60">{projectName || 'Untitled'}</span>
        </div>
      </div>
    </div>
  );
};
