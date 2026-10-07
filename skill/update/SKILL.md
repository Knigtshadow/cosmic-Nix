---
name: update
description: Update the Cosmic Nix Phoenix UI design. Attach a design HTML file and run this skill to sync to the Flask backend, verify offline, and checkpoint.
argument-hint: "Attach the new design HTML file or specify a source folder"
---

# Cosmic Nix UI Update Skill

## When to use
- You want to update the Phoenix UI design
- You attach a new `.html` file as the new design
- You want to verify the update is correct before restarting the server

## Process
1. **Attach the file** — user provides the path to a new design HTML file
2. **Read and verify** — the updater reads the file, computes SHA256, checks size
3. **Backup** — creates a versioned backup before overwriting
4. **Write** — atomically writes to both targets: `backend/static/index.html` and `backend/static/vite/index.html`
5. **Verify** — checksums match, offline verification (no external URLs), sync script runs
6. **Checkpoint** — saves the result for later rollback verification
7. **Report** — shows the update summary and restart instructions

## Commands
- `python updater_app.py --file "path/to/design.html"` — direct update from a file
- `python updater_app.py --dir "path/to/dir"` — scan directory for newest .html
- `python updater_app.py --interactive` — interview mode (ask for file, targets, etc.)
- `python updater_app.py --checkpoint` — verify latest checkpoint
- `python updater_app.py --rollback` — restore from latest backup
- `python updater_app.py --list-backups` — list available backups

## Verification
- ✅ **Checksum**: SHA256 of source must match written files
- ✅ **Offline**: served HTML must have zero external http(s) URLs
- ✅ **Brief**: file must be >100 bytes (valid HTML)
- ✅ **Sync**: `sync_design.py` run after update

## Rollback
- Backups in `backend/backups/design/`
- `python updater_app.py --rollback` to restore
- Old backups kept (max 5)

## After update
1. **Restart server**: `python backend/server.py`
2. **Refresh**: `http://localhost:5000/`
3. **Test**: drag, drop, properties, timeline, etc.
