# Cosmic Nix Design Updater

A single updater script that handles all design updates across the system.

## Quick Start

```bash
# Apply a new design file
python cosmic_nix_updater.py Cosmic-nix-update1-14.html

# Check current status
python cosmic_nix_updater.py status

# Verify offline capability
python cosmic_nix_updater.py verify

# Push to remote
python cosmic_nix_updater.py push
```

## Available Commands

### Apply Design
```bash
python cosmic_nix_updater.py <new_design_file>
```
- Reads new design file
- Converts all CDN URLs to local vendor paths
- Updates all frontend index.html files
- Creates timestamped backup
- Commits changes
- Verifies offline capability
- Pushes to local remote

### Status
```bash
python cosmic_nix_updater.py status
```
Shows current git status and recent commits.

### Backup List
```bash
python cosmic_nix_updater.py backup
```
Lists all available rollback backups.

### Rollback
```bash
python cosmic_nix_updater.py rollback <backup_dir>
```
Restores files from a specific backup.

### Verify Offline
```bash
python cosmic_nix_updater.py verify
```
Checks that all vendor files exist and no external CDN refs remain.

### Push
```bash
python cosmic_nix_updater.py push
```
Pushes changes to the local remote.

## How It Works

1. **Reads new design** from the provided file path
2. **Converts CDN URLs** to local vendor paths automatically
3. **Updates all frontend files**:
   - `Cosmic Nix.html`
   - `backend/Cosmic Nix.html`
   - `backend/static/index.html`
   - `backend/static/vite/index.html`
   - `cosmic-Nix/*` copies
4. **Creates backup** with timestamp in `Project Design/Rollback/`
5. **Commits changes** with appropriate message
6. **Verifies offline capability**
7. **Pushes to local-origin**

## Offline Capability

The updater ensures the app runs offline by:
- Replacing all CDN URLs with local vendor paths:
  - React → `/vite/vendor/react.production.min.js`
  - ReactDOM → `/vite/vendor/react-dom.production.min.js`
  - Babel → `/vite/vendor/babel.min.js`
  - Tailwind → `/vite/vendor/tailwind.min.js`
  - Three.js → `/vite/vendor/three.min.js`
  - FontAwesome → `/vite/vendor/fontawesome/css/all.min.css`
- Checking all vendor files exist before applying
- Verifying zero external refs after update

## System Integration

The updater script is linked to all system files via:
- `backend/config.py` → `DESIGN_FILE_DIR`
- `backend/server.py` → `DESIGN_FILE_DIR`
- Git commit history
- Memory note: "Cosmic_Nix offline rule"

## Rollback

If you need to revert:
```bash
python cosmic_nix_updater.py backup
python cosmic_nix_updater.py rollback Project Design/Rollback/update-20261003-141520
```

## Memory Integration

The offline rule is stored in memory:
> Cosmic_Nix offline rule: the Phoenix design HTML must never load from CDNs. All libs are vendored at backend/static/vite/vendor/ and referenced as /vite/vendor/*.
