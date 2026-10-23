#!/usr/bin/env python3
"""
Cosmic Nix - camera stabilization engine (backend)

Single-purpose module: runs FFmpeg's vid.stab two-pass stabilization
(vidstabdetect, then vidstabtransform) and returns a structured result dict.

Code style mirrors backend/lut_engine.py: flat functions, private helpers
prefixed with '_', structured result dicts, and every failure caught at the
edge so a bad clip never leaves the engine in a half-written state.

The pipeline (backend docs 02-tracking-and-stabilization.md, section 3.3):

    ffmpeg -i input -vf vidstabdetect=stepsize=6:shakiness=8:accuracy=9:result=transforms.trf -f null -
    ffmpeg -i input -vf vidstabtransform=input=transforms.trf:smoothing=30 -c:v libx264 out.mp4

Implementation notes:
* The transform file (transforms.trf) is written into a throw-away working
  directory. Every run starts clean, stale transforms are never reused, and the
  directory (plus its contents) is removed on success and on failure.
* No shell=True: the ffmpeg command is always passed as a list of arguments.
* Both passes are wrapped in timeouts; a failed pass returns {'ok': False, ...}
  and the context manager still tears down the temporary directory.
* Input paths are validated before ffmpeg is invoked (must exist and be a
  regular file; output parent must be creatable).
"""

import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

# ffmpeg binary the render engine and this module already resolve on this box.
_FFMPEG = shutil.which('ffmpeg') or 'ffmpeg'

# Recommended starting point for handheld handheld footage (KB section 3.3):
# detect shakiness=8, accuracy=9, stepsize=6; transform smoothing=30, optzoom=2.
_DEFAULT_DETECT_PARAMS = {
    'shakiness': 8,
    'accuracy': 9,
    'stepsize': 6,
}
_DEFAULT_TRANSFORM_PARAMS = {
    'smoothing': 30,
    'optzoom': 2,
}

# Timeouts (seconds). The analysis pass is the slow one.
_DEFAULT_DETECT_TIMEOUT = 600
_DEFAULT_TRANSFORM_TIMEOUT = 1800

# Output the engine writes (libx264, yuv420p - readable by every player in the
# repo's render settings and by the frontend's video player).
_DEFAULT_RENDER_CORE = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p']


class StabilizationError(Exception):
    """Raised for conditions the engine cannot safely recover from."""


def _result(ok, output_path=None, frames_analyzed=0, error=None):
    """Canonical structured result dict: {ok, output_path, frames_analyzed, error}."""
    return {
        'ok': bool(ok),
        'output_path': str(output_path) if output_path else None,
        'frames_analyzed': int(frames_analyzed),
        'error': error,
    }


def _validate_input_path(input_path):
    """Return (True, '') when input_path is an existing regular file."""
    path = Path(input_path)
    if not path.exists():
        return False, f'Input video not found: {input_path}'
    if not path.is_file():
        return False, f'Input is not a regular file: {input_path}'
    return True, ''


def _parse_frames_analyzed(proc):
    """Best-effort frame count from ffmpeg's combined stdout/stderr."""
    text = (proc.stdout or '') + (proc.stderr or '')
    match = re.search(r'frame\s*=\s*(\d+)', text)
    if match:
        return int(match.group(1))
    match = re.search(r'frames?\s+output\s*[:=]\s*(\d+)', text, re.IGNORECASE)
    if match:
        return int(match.group(1))
    return 0


def run_vidstab_detect(input_path, output_trf_path,
                        stepsize=_DEFAULT_DETECT_PARAMS['stepsize'],
                        shakiness=_DEFAULT_DETECT_PARAMS['shakiness'],
                        accuracy=_DEFAULT_DETECT_PARAMS['accuracy'],
                        timeout=_DEFAULT_DETECT_TIMEOUT):
    """Pass 1: analyze the clip and write the transform file.

    Writes 'transforms.trf' into the parent of ``output_trf_path`` (the filter
    value is a relative name, so the ffmpeg working directory is used). Returns
    the canonical result dict.
    """
    ok, message = _validate_input_path(input_path)
    if not ok:
        return _result(False, error=message)

    trf_path = Path(output_trf_path)
    try:
        trf_path.parent.mkdir(parents=True, exist_ok=True)
    except Exception as exc:
        return _result(False, output_path=trf_path, error=f'Cannot create transform directory: {exc}')

    # Absolute input: the filter run below uses cwd=workdir, so a relative
    # input would be resolved inside the temp dir (and be missing).
    input_abs = str(Path(input_path).resolve())

    cmd = [
        _FFMPEG, '-y',
        '-i', input_abs,
        '-vf', (
            f'vidstabdetect=stepsize={stepsize}:'
            f'shakiness={shakiness}:'
            f'accuracy={accuracy}:'
            f'result={trf_path.name}'
        ),
        '-f', 'null', '-',
    ]

    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True,
            timeout=timeout, cwd=str(trf_path.parent),
        )
    except subprocess.TimeoutExpired:
        return _result(False, output_path=trf_path,
                       error=f'vidstabdetect timed out after {timeout}s')
    except OSError as exc:
        return _result(False, output_path=trf_path,
                       error=f'Failed to start ffmpeg: {exc}')

    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or '').strip().splitlines()
        tail = ' | '.join(detail[-3:]) if detail else ''
        return _result(False, output_path=trf_path,
                       error=f'vidstabdetect failed (rc={proc.returncode}): {tail[:500]}')

    return _result(True, output_path=trf_path,
                   frames_analyzed=_parse_frames_analyzed(proc))


def run_vidstab_transform(input_path, input_trf_path, output_path,
                          smoothing=_DEFAULT_TRANSFORM_PARAMS['smoothing'],
                          optzoom=_DEFAULT_TRANSFORM_PARAMS['optzoom'],
                          timeout=_DEFAULT_TRANSFORM_TIMEOUT):
    """Pass 2: apply the transform file and render the stabilized clip.

    ``input=`` in the filter is a relative name, so the working directory is
    passed into ffmpeg; the final output is an absolute path.
    """
    ok, message = _validate_input_path(input_path)
    if not ok:
        return _result(False, error=message)
    if not Path(input_trf_path).exists():
        return _result(False, output_path=Path(output_path),
                       error=f'Transform file not found: {input_trf_path}')

    output = Path(output_path)
    try:
        output.parent.mkdir(parents=True, exist_ok=True)
    except Exception as exc:
        return _result(False, output_path=output,
                       error=f'Cannot create output directory: {exc}')

    cmd = [
        _FFMPEG, '-y',
        '-i', str(input_path),
        '-vf', (
            f'vidstabtransform=input={Path(input_trf_path).name}:'
            f'smoothing={smoothing}:'
            f'optzoom={optzoom}'
        ),
        *_DEFAULT_RENDER_CORE,
        str(output),
    ]

    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True,
            timeout=timeout, cwd=str(Path(input_trf_path).parent),
        )
    except subprocess.TimeoutExpired:
        return _result(False, output_path=output,
                       error=f'vidstabtransform timed out after {timeout}s')
    except OSError as exc:
        return _result(False, output_path=output,
                       error=f'Failed to start ffmpeg: {exc}')

    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or '').strip().splitlines()
        tail = ' | '.join(detail[-3:]) if detail else ''
        return _result(False, output_path=output,
                       error=f'vidstabtransform failed (rc={proc.returncode}): {tail[:500]}')

    return _result(True, output_path=output,
                   frames_analyzed=_parse_frames_analyzed(proc))


def stabilize_video(input_path, output_path,
                    stepsize=_DEFAULT_DETECT_PARAMS['stepsize'],
                    shakiness=_DEFAULT_DETECT_PARAMS['shakiness'],
                    accuracy=_DEFAULT_DETECT_PARAMS['accuracy'],
                    smoothing=_DEFAULT_TRANSFORM_PARAMS['smoothing'],
                    optzoom=_DEFAULT_TRANSFORM_PARAMS['optzoom'],
                    detect_timeout=_DEFAULT_DETECT_TIMEOUT,
                    transform_timeout=_DEFAULT_TRANSFORM_TIMEOUT):
    """Run the full two-pass vid.stab pipeline.

    Returns the canonical result dict. On any failure the throw-away working
    directory (with its transforms.trf) is removed by the context manager
    before the dict is returned, so no partial state is left behind.
    """
    ok, message = _validate_input_path(input_path)
    if not ok:
        return _result(False, error=message)

    output = Path(output_path)
    try:
        output.parent.mkdir(parents=True, exist_ok=True)
    except Exception as exc:
        return _result(False, output_path=output,
                       error=f'Cannot create output directory: {exc}')

    transform_name = 'transforms.trf'
    with tempfile.TemporaryDirectory(prefix='vidstab_') as tmp:
        workdir = Path(tmp)
        detect = run_vidstab_detect(
            input_path, workdir / transform_name,
            stepsize=stepsize, shakiness=shakiness, accuracy=accuracy,
            timeout=detect_timeout,
        )
        if not detect['ok']:
            return detect

        transform = run_vidstab_transform(
            input_path, workdir / transform_name, output,
            smoothing=smoothing, optzoom=optzoom,
            timeout=transform_timeout,
        )
        if not transform['ok']:
            return transform
        return transform
