"""Backend API tests for Cosmic Nix Flask server."""

import pytest
import sys
import os

# Add backend to path
sys.path.insert(0, os.path.dirname(__file__))

from server import app


@pytest.fixture
def client():
    """Create a test client."""
    app.config['TESTING'] = True
    with app.test_client() as client:
        yield client


class TestProjectAPI:
    """Test project CRUD endpoints."""

    def test_list_projects(self, client):
        """GET /api/project returns list of projects."""
        rv = client.get('/api/project')
        assert rv.status_code == 200
        data = rv.get_json()
        # API returns {projects: [...]} or [...]
        if isinstance(data, dict):
            projects = data.get('projects', data.get('data', []))
        else:
            projects = data
        assert isinstance(projects, list)
        assert len(projects) > 0

    def test_get_project(self, client):
        """GET /api/project/<id> returns single project."""
        rv = client.get('/api/project/1')
        assert rv.status_code == 200
        data = rv.get_json()
        # API returns {project: {...}} or {...}
        if 'project' in data:
            project = data['project']
        else:
            project = data
        assert 'id' in project or 'name' in project

    def test_create_project(self, client):
        """POST /api/project creates a new project."""
        rv = client.post('/api/project', json={'name': 'Test Project', 'width': 1920, 'height': 1080, 'fps': 30})
        assert rv.status_code in (200, 201)
        data = rv.get_json()
        # API returns {project: {...}, project_id: N} or {id: N}
        assert 'project' in data or 'id' in data or 'project_id' in data

    def test_update_project(self, client):
        """PUT /api/project/<id> updates a project."""
        rv = client.put('/api/project/1', json={'name': 'Updated Project'})
        assert rv.status_code == 200

    def test_delete_project(self, client):
        """DELETE /api/project/<id> deletes a project."""
        rv = client.post('/api/project', json={'name': 'To Delete'})
        data = rv.get_json()
        project_id = data.get('project_id', data.get('id', 1))
        rv = client.delete(f'/api/project/{project_id}')
        assert rv.status_code == 200


class TestEffectsAPI:
    """Test effects endpoints."""

    def test_list_effects(self, client):
        """GET /api/effects/list returns effects with parameters."""
        rv = client.get('/api/effects/list')
        assert rv.status_code == 200
        data = rv.get_json()
        # API returns {effects: {...}} or {effect_name: {category, parameters}}
        if isinstance(data, dict):
            effects = data.get('effects', data)
        else:
            effects = data
        assert isinstance(effects, dict)
        # Check that at least one effect has parameters
        if len(effects) > 0:
            first_key = list(effects.keys())[0]
            first = effects[first_key]
            assert 'category' in first or 'parameters' in first


class TestRenderAPI:
    """Test render endpoints."""

    def test_render_capabilities(self, client):
        """GET /api/render/capabilities returns render info."""
        rv = client.get('/api/render/capabilities')
        assert rv.status_code == 200
        data = rv.get_json()
        # Check for any render-related keys
        assert any(k in data for k in ['ae_version', 'ffmpeg', 'gpu', 'capabilities', 'render'])

    def test_list_render_jobs(self, client):
        """GET /api/render-jobs returns render job list."""
        rv = client.get('/api/render-jobs')
        assert rv.status_code == 200
        data = rv.get_json()
        # API may return {jobs: [...]} or [...]
        if isinstance(data, dict):
            assert 'jobs' in data or 'data' in data
        else:
            assert isinstance(data, list)


class TestVideoAPI:
    """Test video endpoints."""

    def test_video_library(self, client):
        """GET /api/video/library returns video list."""
        rv = client.get('/api/video/library')
        assert rv.status_code == 200
        data = rv.get_json()
        # API may return {videos: [...]} or [...]
        if isinstance(data, dict):
            assert 'videos' in data or 'data' in data
        else:
            assert isinstance(data, list)
