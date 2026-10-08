# Updater and migration policy

## Audit first

Inventory every design sync, restore, updater, code-generation, packaging, and build-copy path before changing source ownership. Prior conversation mentions `sync_design.py` and `restore_design.py` as possible overwrite hazards, but they are not present in this mirror and must be verified.

## Rules

- No script may automatically copy a standalone HTML design over the designated production frontend.
- Generated output and editable source must have distinct locations and ownership.
- Preserve legacy HTML/design files until replacement and rollback conditions are documented and verified.
- Any updater/migration must be idempotent, logged, dry-run capable where practical, and able to roll back.
- A migration may remove or retire files only after reference analysis, backup/rollback preparation, and validation of the replacement path.

## Migration sequence

1. Establish architecture baseline.
2. Identify and quarantine overwrite paths.
3. Establish verified UI source ownership.
4. Translate approved design incrementally.
5. Validate offline, runtime, and interaction behavior.
6. Propose retirement of obsolete material with evidence; do not delete by default.
