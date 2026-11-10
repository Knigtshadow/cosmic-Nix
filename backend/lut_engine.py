#!/usr/bin/env python3
"""
Cosmic Nix — LUT validation and storage (backend)

Server-side counterpart of the frontend `src/color/cube-lut.ts` parser. The
browser never trusts an uploaded file, and the backend never trusts the
browser: both sides parse independently so a corrupt LUT is rejected at the
edge instead of silently grading frames wrong.

Supported: Adobe/Iridas `.cube` (1D + 3D) and Autodesk `.3dl` (3D, integer,
blue-fastest — transposed into red-fastest order on load).
"""

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional, Tuple

# Mirrors frontend/src/color/cube-lut.ts
MAX_3D_SIZE = 256
MAX_1D_SIZE = 65536
MAX_LUT_TEXT_BYTES = 8 * 1024 * 1024
ALLOWED_LUT_EXTENSIONS = {'.cube', '.3dl'}

# `.3dl` output depths, used when the Mesh header is absent
_DL_OUTPUT_DEPTHS = (10, 12, 14, 16)


class LutError(ValueError):
    """Raised for any structural problem in a LUT file."""


@dataclass
class LutInfo:
    """Everything the API returns about a stored LUT."""

    name: str
    format: str            # 'cube' | '3dl'
    kind: str              # '1d' | '3d'
    size: int
    title: str
    domain_min: List[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])
    domain_max: List[float] = field(default_factory=lambda: [1.0, 1.0, 1.0])
    path: str = ''
    size_bytes: int = 0

    def to_dict(self) -> dict:
        return {
            'name': self.name,
            'format': self.format,
            'kind': self.kind,
            'size': self.size,
            'title': self.title,
            'domain_min': self.domain_min,
            'domain_max': self.domain_max,
            'path': self.path,
            'size_bytes': self.size_bytes,
        }


def _tokens(line: str) -> List[str]:
    return [t for t in line.strip().split() if t]


def _numbers(tokens: List[str]) -> List[float]:
    out = []
    for t in tokens:
        try:
            v = float(t)
        except ValueError:
            raise LutError(f'Non-numeric value "{t}"')
        if v != v or v in (float('inf'), float('-inf')):
            raise LutError(f'Non-finite value "{t}"')
        out.append(v)
    return out


def _check_size(size, kind: str) -> None:
    if not isinstance(size, int) or size < 2:
        raise LutError(f'Invalid {kind.upper()} size {size} (minimum 2)')
    limit = MAX_3D_SIZE if kind == '3d' else MAX_1D_SIZE
    if size > limit:
        raise LutError(f'{kind.upper()} size {size} exceeds maximum {limit}')


def parse_cube(text: str) -> Tuple[str, str, int, str, List[float], List[float]]:
    """Parse a `.cube` file.

    Returns (kind, format, size, title, domain_min, domain_max).
    """
    title = ''
    size_3d = 0
    size_1d = 0
    domain_min = [0.0, 0.0, 0.0]
    domain_max = [1.0, 1.0, 1.0]
    rows: List[List[float]] = []

    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        tokens = _tokens(line)
        keyword = tokens[0].upper()

        if keyword == 'TITLE':
            rest = line[line.index(tokens[0]) + len(tokens[0]):].strip()
            if len(rest) >= 2 and rest[0] == rest[-1] and rest[0] in '"\'':
                rest = rest[1:-1]
            title = rest
        elif keyword == 'LUT_3D_SIZE':
            if len(tokens) < 2:
                raise LutError('LUT_3D_SIZE needs a value')
            try:
                size_3d = int(tokens[1])
            except ValueError:
                raise LutError(f'Invalid LUT_3D_SIZE "{tokens[1]}"')
            _check_size(size_3d, '3d')
        elif keyword == 'LUT_1D_SIZE':
            if len(tokens) < 2:
                raise LutError('LUT_1D_SIZE needs a value')
            try:
                size_1d = int(tokens[1])
            except ValueError:
                raise LutError(f'Invalid LUT_1D_SIZE "{tokens[1]}"')
            _check_size(size_1d, '1d')
        elif keyword == 'DOMAIN_MIN':
            values = _numbers(tokens[1:])
            if len(values) != 3:
                raise LutError('DOMAIN_MIN needs 3 values')
            domain_min = values
        elif keyword == 'DOMAIN_MAX':
            values = _numbers(tokens[1:])
            if len(values) != 3:
                raise LutError('DOMAIN_MAX needs 3 values')
            domain_max = values
        else:
            values = _numbers(tokens)
            if len(values) != 3:
                raise LutError(f'Expected 3 values per row, got {len(values)}: "{line}"')
            rows.append(values)

    if size_3d and size_1d:
        raise LutError('Combined 1D shaper + 3D cube files are not supported yet')
    if not size_3d and not size_1d:
        raise LutError('Missing LUT_3D_SIZE or LUT_1D_SIZE')

    kind = '3d' if size_3d else '1d'
    size = size_3d or size_1d
    expected = size ** 3 if kind == '3d' else size
    if len(rows) != expected:
        raise LutError(f'Expected {expected} rows ({kind} size {size}), got {len(rows)}')

    return kind, 'cube', size, title, domain_min, domain_max


def _infer_output_depth(max_value: float) -> int:
    for bits in _DL_OUTPUT_DEPTHS:
        if max_value <= (1 << bits) - 1:
            return bits
    return 16


def parse_3dl(text: str) -> Tuple[str, str, int, str, List[float], List[float]]:
    """Parse an Autodesk `.3dl` file (blue-fastest → transposed)."""
    lines = [l.strip() for l in text.splitlines() if l.strip() and not l.strip().startswith('#')]
    if not lines:
        raise LutError('Empty .3dl file (no data rows)')

    cursor = 0
    output_depth = 0

    if lines[cursor].upper() == '3DMESH':
        cursor += 1
    if cursor < len(lines) and _tokens(lines[cursor])[0].upper() == 'MESH':
        mesh = _numbers(_tokens(lines[cursor])[1:])
        if len(mesh) >= 2 and mesh[1] == int(mesh[1]) and mesh[1] > 0:
            output_depth = int(mesh[1])
        cursor += 1

    rest = lines[cursor:]
    if not rest:
        raise LutError('Empty .3dl file (no data rows)')

    # The shaper ramp line: >3 integers, its length is the grid size.
    size = 0
    data_start = 0
    first_tokens = _tokens(rest[0])
    if len(first_tokens) > 3:
        size = len(_numbers(first_tokens))
        _check_size(size, '3d')
        data_start = 1

    row_lines = rest[data_start:]
    row_count = len(row_lines)
    if not size:
        cube_root = round(row_count ** (1 / 3))
        if cube_root < 2 or cube_root ** 3 != row_count:
            raise LutError(f'Cannot infer grid size from {row_count} rows (not a perfect cube)')
        size = cube_root
        _check_size(size, '3d')
    if row_count != size ** 3:
        raise LutError(f'Expected {size ** 3} rows for size {size}, got {row_count}')

    flat: List[float] = []
    max_value = 0.0
    for i, line in enumerate(row_lines, start=1):
        values = _numbers(_tokens(line))
        if len(values) != 3:
            raise LutError(f'Row {i}: expected 3 values, got {len(values)}')
        max_value = max(max_value, max(values))
        flat.extend(values)

    if not output_depth:
        output_depth = _infer_output_depth(max_value)

    return '3d', '3dl', size, '', [0.0, 0.0, 0.0], [1.0, 1.0, 1.0]


def validate_lut_text(text: str, filename: str = '') -> LutInfo:
    """Validate LUT text and describe it. Raises LutError on any problem."""
    if len(text.encode('utf-8', errors='ignore')) > MAX_LUT_TEXT_BYTES:
        raise LutError(f'LUT text exceeds {MAX_LUT_TEXT_BYTES} bytes')

    ext = Path(filename).suffix.lower() if filename else ''
    if ext == '.3dl':
        kind, fmt, size, title, dmin, dmax = parse_3dl(text)
    elif ext == '.cube':
        kind, fmt, size, title, dmin, dmax = parse_cube(text)
    else:
        if re.search(r'\bLUT_(1D|3D)_SIZE\b', text, re.IGNORECASE):
            kind, fmt, size, title, dmin, dmax = parse_cube(text)
        elif re.search(r'\b3DMESH\b|\bMesh\s+\d+\s+\d+', text, re.IGNORECASE):
            kind, fmt, size, title, dmin, dmax = parse_3dl(text)
        else:
            raise LutError('Unrecognised LUT format (expected .cube or .3dl)')

    name = Path(filename).name if filename else 'untitled'
    return LutInfo(
        name=name,
        format=fmt,
        kind=kind,
        size=size,
        title=title or name,
        domain_min=dmin,
        domain_max=dmax,
    )


def validate_lut_file(path) -> LutInfo:
    """Validate a LUT already on disk."""
    p = Path(path)
    if p.suffix.lower() not in ALLOWED_LUT_EXTENSIONS:
        raise LutError(f'Extension {p.suffix or "(none)"} not allowed')
    info = validate_lut_text(p.read_text(encoding='utf-8', errors='replace'), p.name)
    info.path = str(p)
    info.size_bytes = p.stat().st_size
    return info
