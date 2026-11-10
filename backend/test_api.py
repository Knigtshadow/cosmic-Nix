"""Backend API tests for Cosmic Nix Flask server."""

import io
import pytest
import sys
import os

# Add backend to path
sys.path.insert(0, os.path.dirname(__file__))

from server import app, LUT_FOLDER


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

    def test_create_and_get_render_job(self, client):
        """POST /api/render-jobs creates a job and preserves it in list."""
        rv = client.post('/api/render-jobs', json={'project_id': 1, 'name': 'Test Job', 'preset': 'h264_1080p'})
        assert rv.status_code == 200
        data = rv.get_json()
        assert data.get('success') is True
        job_id = data.get('job_id')
        assert job_id is not None

        # Verify job is preserved across requests via singleton
        rv2 = client.get(f'/api/render-jobs/{job_id}')
        assert rv2.status_code == 200
        data2 = rv2.get_json()
        assert data2.get('success') is True
        assert data2.get('job', {}).get('id') == job_id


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


# ── Fixtures ────────────────────────────────────────────────────────────

def _cube_identity(size: int = 2) -> str:
    """A valid .cube identity LUT (R fastest, then G, then B)."""
    lines = ['TITLE "Identity"', f'LUT_3D_SIZE {size}']
    for b in range(size):
        for g in range(size):
            for r in range(size):
                lines.append(f'{r / (size - 1):.6f} {g / (size - 1):.6f} {b / (size - 1):.6f}')
    return '\n'.join(lines) + '\n'


def _cube_bad_rows() -> str:
    """A .cube whose row count does not match its declared size."""
    return 'LUT_3D_SIZE 4\n0 0 0\n1 1 1\n'


def _dl_channel_swap() -> str:
    """A .3dl (blue-fastest) that swaps R and B, with 3DMESH header."""
    rows = [
        [0, 0, 0],
        [1023, 0, 0],
        [0, 1023, 0],
        [1023, 1023, 0],
        [0, 0, 1023],
        [1023, 0, 1023],
        [0, 1023, 1023],
        [1023, 1023, 1023],
    ]
    return '3DMESH\nMesh 10 10\n' + '\n'.join(' '.join(str(v) for v in r) for r in rows)


class TestLutEngine:
    """Unit tests for the LUT parser/validator (no HTTP)."""

    def test_parse_valid_cube(self):
        from lut_engine import validate_lut_text
        info = validate_lut_text(_cube_identity(), 'identity.cube')
        assert info.format == 'cube'
        assert info.kind == '3d'
        assert info.size == 2
        assert info.title == 'Identity'

    def test_parse_1d_cube(self):
        from lut_engine import validate_lut_text
        info = validate_lut_text('LUT_1D_SIZE 4\n0 0 0\n0.33 0.33 0.33\n0.66 0.66 0.66\n1 1 1\n', 'ramp.cube')
        assert info.kind == '1d'
        assert info.size == 4

    def test_parse_3dl(self):
        from lut_engine import validate_lut_text
        info = validate_lut_text(_dl_channel_swap(), 'swap.3dl')
        assert info.format == '3dl'
        assert info.kind == '3d'
        assert info.size == 2

    def test_reject_bad_row_count(self):
        from lut_engine import validate_lut_text, LutError
        with pytest.raises(LutError):
            validate_lut_text(_cube_bad_rows(), 'bad.cube')

    def test_reject_missing_size(self):
        from lut_engine import validate_lut_text, LutError
        with pytest.raises(LutError):
            validate_lut_text('0 0 0\n1 1 1\n', 'nosize.cube')

    def test_reject_oversized_grid(self):
        from lut_engine import validate_lut_text, LutError
        with pytest.raises(LutError):
            validate_lut_text('LUT_3D_SIZE 999\n', 'huge.cube')

    def test_reject_unrecognised_format(self):
        from lut_engine import validate_lut_text, LutError
        with pytest.raises(LutError):
            validate_lut_text('just some text\n', 'notes.txt')

    def test_reject_3dl_non_cube_rows(self):
        from lut_engine import validate_lut_text, LutError
        with pytest.raises(LutError):
            validate_lut_text('\n'.join(['0 0 0'] * 9), 'bad.3dl')


class TestLutAPI:
    """Test the LUT upload / library / fetch / delete endpoints."""

    @pytest.fixture(autouse=True)
    def _clean_lut_folder(self):
        """Keep tests hermetic: clear test LUTs so dedupe counters start fresh."""
        for p in LUT_FOLDER.glob('pytest_*'):
            p.unlink(missing_ok=True)
        yield
        for p in LUT_FOLDER.glob('pytest_*'):
            p.unlink(missing_ok=True)

    def _upload(self, client, text: str, filename: str):
        return client.post(
            '/api/lut/upload',
            data={'file': (io.BytesIO(text.encode('utf-8')), filename)},
            content_type='multipart/form-data',
        )

    def test_upload_valid_cube(self, client):
        """A well-formed .cube uploads and reports its structure."""
        rv = self._upload(client, _cube_identity(), 'pytest_identity.cube')
        assert rv.status_code == 200
        data = rv.get_json()
        assert data['success'] is True
        assert data['lut']['kind'] == '3d'
        assert data['lut']['size'] == 2
        assert data['lut']['format'] == 'cube'
        assert data['url'].endswith('.cube')

    def test_upload_3dl(self, client):
        rv = self._upload(client, _dl_channel_swap(), 'pytest_swap.3dl')
        assert rv.status_code == 200
        data = rv.get_json()
        assert data['lut']['format'] == '3dl'
        assert data['lut']['size'] == 2

    def test_upload_rejects_invalid_lut(self, client):
        """A structurally broken LUT is refused with 400 and a reason."""
        rv = self._upload(client, _cube_bad_rows(), 'pytest_bad.cube')
        assert rv.status_code == 400
        assert 'Invalid LUT' in rv.get_json()['error']

    def test_upload_rejects_wrong_extension(self, client):
        rv = self._upload(client, _cube_identity(), 'pytest_notalut.txt')
        assert rv.status_code == 400
        assert 'not allowed' in rv.get_json()['error']

    def test_upload_rejects_missing_file(self, client):
        rv = client.post('/api/lut/upload', data={}, content_type='multipart/form-data')
        assert rv.status_code == 400

    def test_library_lists_uploaded_lut(self, client):
        name = 'pytest_library.cube'
        self._upload(client, _cube_identity(), name)
        rv = client.get('/api/lut/library')
        assert rv.status_code == 200
        names = [l['name'] for l in rv.get_json()['luts']]
        assert name in names

    def test_library_reports_unparseable_file(self, client):
        """A corrupt stored LUT surfaces with an error, it is not hidden."""
        (LUT_FOLDER / 'pytest_corrupt.cube').write_text('LUT_3D_SIZE 3\n0 0 0\n', encoding='utf-8')
        try:
            rv = client.get('/api/lut/library')
            entry = next(l for l in rv.get_json()['luts'] if l['name'] == 'pytest_corrupt.cube')
            assert entry['kind'] == 'unknown'
            assert 'error' in entry
        finally:
            (LUT_FOLDER / 'pytest_corrupt.cube').unlink(missing_ok=True)

    def test_get_lut_metadata(self, client):
        name = 'pytest_meta.cube'
        self._upload(client, _cube_identity(), name)
        rv = client.get(f'/api/lut/{name}')
        assert rv.status_code == 200
        data = rv.get_json()
        assert data['lut']['name'] == name
        assert data['url'] == f'/luts/{name}'

    def test_get_missing_lut_404(self, client):
        rv = client.get('/api/lut/definitely_not_here.cube')
        assert rv.status_code == 404

    def test_serve_lut_raw_text(self, client):
        """The raw text endpoint is what the frontend parser consumes."""
        name = 'pytest_serve.cube'
        text = _cube_identity()
        self._upload(client, text, name)
        rv = client.get(f'/luts/{name}')
        assert rv.status_code == 200
        assert 'LUT_3D_SIZE 2' in rv.get_data(as_text=True)

    def test_delete_lut(self, client):
        name = 'pytest_delete.cube'
        self._upload(client, _cube_identity(), name)
        rv = client.delete(f'/api/lut/{name}')
        assert rv.status_code == 200
        assert client.get(f'/api/lut/{name}').status_code == 404

    def test_upload_does_not_overwrite(self, client):
        """Re-uploading the same name keeps both files."""
        name = 'pytest_dup.cube'
        first = self._upload(client, _cube_identity(2), name)
        second = self._upload(client, _cube_identity(2), name)
        assert first.get_json()['lut']['name'] == name
        assert second.get_json()['lut']['name'] != name
        rv = client.get('/api/lut/library')
        stored = [l['name'] for l in rv.get_json()['luts'] if l['name'].startswith('pytest_dup')]
        assert len(stored) == 2


# ── Stabilization (FFmpeg vid.stab) API tests ──────────────────────────────

class TestStabilizationAPI:
    """End-to-end tests for POST /api/stabilize (FFmpeg vid.stab two-pass).

    A tiny clip is created the same way the server does (create_test_video),
    posted through the route, and the assertions cover the JSON response and
    the existence of the rendered stabilized video.
    """

    def test_stabilize_tiny_clip(self, client):
        """A 2s tiny clip through /api/stabilize produces a stabilized video."""
        from server import BASE_DIR, RENDER_OUTPUT_DIR, create_test_video

        clip_name = 'pytest_stab_2s.mp4'
        clip_path = os.path.join(str(BASE_DIR), 'demo_test', clip_name)
        result = create_test_video(clip_path, duration=2, resolution='640x360')
        assert result['success'], result.get('error')
        assert os.path.exists(clip_path), f'Created clip missing: {clip_path}'

        output_path = os.path.normpath(
            os.path.join(str(RENDER_OUTPUT_DIR), 'pytest_stab_2s_stabilized.mp4'))

        rv = client.post(
            '/api/stabilize',
            json={'path': f'demo_test/{clip_name}'},
        )
        assert rv.status_code == 200, (
            rv.data.decode('utf-8', errors='replace'))
        data = rv.get_json()
        assert data['success'] is True, data
        assert data.get('output_path') is not None, data
        assert os.path.normpath(data['output_path']) == output_path, (
            data.get('output_path'), output_path)
        assert os.path.exists(output_path), (
            f'Expected stabilized video at {output_path} but it was not created')

        # Hermetic: remove the artifact so repeated runs start clean.
        if os.path.exists(output_path):
            os.remove(output_path)
