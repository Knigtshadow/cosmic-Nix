"""Paths, limits, and constants. No project-specific logic lives here."""
from pathlib import Path

# --- Roots -----------------------------------------------------------------
# Cosmic_Nix/updater/config.py -> Cosmic_Nix/
APP_ROOT = Path(__file__).resolve().parent.parent
# Keep update intake, plans, backups, and reports inside the checked-out
# project.  The old parent-directory location mixed this app's data with
# unrelated sibling projects and made a project-local install unusable.
WORKSPACE = APP_ROOT

# Never treat the updater's own source as an incoming update.
SELF_DIR = APP_ROOT

# --- Workspace layout ------------------------------------------------------
INCOMING      = WORKSPACE / "Incoming"
PROCESSING    = WORKSPACE / "Processing"
APPLIED       = WORKSPACE / "Applied"
REJECTED      = WORKSPACE / "Rejected"
BACKUPS       = WORKSPACE / "Backups"
REPORTS       = WORKSPACE / "Reports"
PROFILES      = WORKSPACE / "ProjectProfiles"
HISTORY       = WORKSPACE / "UpdateHistory"
STAGING       = WORKSPACE / "Processing"

ALL_DIRS = [INCOMING, PROCESSING, APPLIED, REJECTED, BACKUPS, REPORTS,
            PROFILES, HISTORY]

# --- Intake ----------------------------------------------------------------
DESIGN_EXTENSIONS = {".html", ".htm"}
STYLE_EXTENSIONS  = {".css", ".scss", ".sass", ".less"}
CODE_EXTENSIONS   = {".js", ".jsx", ".ts", ".tsx", ".vue", ".mjs", ".cjs"}
DATA_EXTENSIONS   = {".json", ".yaml", ".yml", ".toml"}
ASSET_EXTENSIONS  = {".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp",
                     ".woff", ".woff2", ".ttf", ".otf", ".ico"}
ARCHIVE_EXTENSIONS = {".zip"}
SUPPORTED_EXTENSIONS = (DESIGN_EXTENSIONS | STYLE_EXTENSIONS | CODE_EXTENSIONS
                        | DATA_EXTENSIONS | ASSET_EXTENSIONS | ARCHIVE_EXTENSIONS)

# Files never read into analysis or reports.
SECRET_PATTERNS = [
    ".env", ".env.*", "*.key", "*.pem", "*.p12", "*.pfx",
    "id_rsa*", "id_ed25519*", "*.keystore", "credentials*", "secrets*",
    ".npmrc", ".pypirc", "*.kdbx",
]
SECRET_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv",
               ".mypy_cache", ".pytest_cache", ".ruff_cache", "dist", ".next"}

# --- Limits ----------------------------------------------------------------
MAX_FILE_BYTES      = 12 * 1024 * 1024      # 12 MB per file analysed
MAX_ARCHIVE_MEMBERS = 2000
MAX_ARCHIVE_BYTES   = 200 * 1024 * 1024     # 200 MB uncompressed cap
MAX_PREVIEW_CHARS   = 4000

# --- Server ----------------------------------------------------------------
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
