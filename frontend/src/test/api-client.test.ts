import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from '../api/api-client.ts';

// Mock fetch globally
const mockFetch = vi.fn();
globalThis.fetch = mockFetch;

describe('APIClient', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('should list projects', async () => {
    const mockResponse = {
      success: true,
      projects: [
        { id: 1, name: 'Test Project', width: 1920, height: 1080, fps: 24, duration: 100, description: '', created_at: '', modified_at: '', settings: '', thumbnail_path: '' },
      ],
      count: 1,
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await apiClient.listProjects();
    expect(result.success).toBe(true);
    expect(result.projects).toHaveLength(1);
    expect(result.projects[0].name).toBe('Test Project');
  });

  it('should create a project', async () => {
    const mockResponse = {
      success: true,
      project_id: 123,
      message: 'Project created',
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await apiClient.createProject({ name: 'New Project' });
    expect(result.success).toBe(true);
    expect(result.project_id).toBe(123);
  });

  it('should handle API errors', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      json: async () => ({ error: 'Project not found' }),
    });

    await expect(apiClient.getProject(999)).rejects.toThrow('Project not found');
  });

  it('should get project with tracks and clips', async () => {
    const mockResponse = {
      success: true,
      project: { id: 1, name: 'Test', width: 1920, height: 1080, fps: 24, description: '' },
      tracks: [{ id: 1, name: 'V1', track_type: 'video', index: 0, muted: 0, locked: 0, visible: 1, clips: [] }],
      clips: [],
      transitions: [],
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await apiClient.getProject(1);
    expect(result.success).toBe(true);
    expect(result.project.name).toBe('Test');
    expect(result.tracks).toHaveLength(1);
  });

  it('should start a render job', async () => {
    const mockResponse = {
      success: true,
      job_id: 42,
      message: 'Render started',
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await apiClient.startRender({ project_id: 1, format: 'mp4' });
    expect(result.success).toBe(true);
    expect(result.job_id).toBe(42);
  });

  it('should list render jobs', async () => {
    const mockResponse = {
      success: true,
      jobs: [
        { id: 1, project_id: 1, status: 'completed', progress: 100, output_path: '/tmp/out.mp4', format: 'mp4', width: 1920, height: 1080, fps: 24, duration: 100, error_message: '', created_at: '', completed_at: '' },
      ],
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await apiClient.listRenderJobs();
    expect(result.success).toBe(true);
    expect(result.jobs).toHaveLength(1);
    expect(result.jobs[0].status).toBe('completed');
  });

  it('should get render capabilities', async () => {
    const mockResponse = {
      success: true,
      capabilities: {
        ae_render: true,
        ffmpeg: true,
        gpu_acceleration: true,
        ae_version: '26.2',
        supported_formats: ['mp4', 'mov', 'webm'],
      },
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await apiClient.getRenderCapabilities();
    expect(result.success).toBe(true);
    expect((result.capabilities as Record<string, unknown>).ae_render).toBe(true);
  });
});
