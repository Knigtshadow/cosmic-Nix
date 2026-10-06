#!/usr/bin/env python3
"""Deprecated unsafe design updater.

Cosmic Nix is a React + TypeScript + Vite application. A standalone HTML
design must never be copied onto the application entry point or Vite output.
Use ``tools/ui-update-engine`` to inspect and plan a design update, then port
approved changes into ``frontend/src`` and run the normal Vite build.
"""

from __future__ import annotations

import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
SAFE_UPDATER = ROOT / "tools" / "ui-update-engine" / "UpdaterApp"


def main() -> int:
    print("REFUSED: standalone HTML cannot update the Cosmic Nix React frontend.")
    print("React source: frontend/src/")
    print("Generated output: backend/static/vite/ (never edit directly)")
    print(f"Safe updater package: {SAFE_UPDATER}")
    print("Workflow: plan the update, port it into React/TypeScript, then run npm run build.")
    return 2


if __name__ == "__main__":
    sys.exit(main())
