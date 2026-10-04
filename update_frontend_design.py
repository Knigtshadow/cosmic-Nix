#!/usr/bin/env python3
"""
Update Cosmic Nix frontend with new design and sync to backend.
This script replaces the frontend HTML with the new design and syncs it.
"""

import os
from pathlib import Path

# Path to the new design HTML
NEW_DESIGN_PATH = Path(r"D:\AI projects\Users\Local\hermes\profiles\local\attachments\COSMIC_NIX_NEW_DESIGN.html")

# Target path in backend
TARGET_PATH = Path(r"D:\AI projects\Applications\Cosmic_Nix\backend\static\index.html")

def main():
    print("=" * 60)
    print("COSMIC NIX FRONTEND DESIGN UPDATER")
    print("=" * 60)
    
    # Check if source file exists
    if not NEW_DESIGN_PATH.exists():
        print(f"\n❌ ERROR: Source file not found: {NEW_DESIGN_PATH}")
        return False
    
    print(f"\n✅ Source file found: {NEW_DESIGN_PATH}")
    print(f"📄 Size: {NEW_DESIGN_PATH.stat().st_size / 1024:.1f} KB")
    
    # Check if target exists
    if TARGET_PATH.exists():
        print(f"\n⚠️  Target file exists: {TARGET_PATH}")
        print(f"📄 Current size: {TARGET_PATH.stat().st_size / 1024:.1f} KB")
        backup = TARGET_PATH.parent / "index.html.backup"
        TARGET_PATH.rename(backup)
        print(f"💾 Backed up to: {backup}")
    else:
        print(f"\n✅ Target file does not exist, creating new file...")
    
    # Read and write the new design
    print("\n📝 Writing new design to target...")
    try:
        content = NEW_DESIGN_PATH.read_text(encoding='utf-8')
        TARGET_PATH.write_text(content, encoding='utf-8')
        print(f"✅ Successfully wrote {len(content)} bytes to {TARGET_PATH}")
    except Exception as e:
        print(f"\n❌ ERROR writing file: {e}")
        return False
    
    # Verify the write
    if TARGET_PATH.exists():
        print(f"\n✅ File written successfully!")
        print(f"📄 New size: {TARGET_PATH.stat().st_size / 1024:.1f} KB")
        
        # Check if sync script exists and run it
        sync_script = Path(r"D:\AI projects\Applications\Cosmic_Nix\sync_design.py")
        if sync_script.exists():
            print(f"\n🔄 Running sync script: {sync_script.name}")
            import subprocess
            result = subprocess.run(
                ['python', str(sync_script)],
                cwd=str(TARGET_PATH.parent.parent),
                capture_output=True,
                text=True
            )
            if result.returncode == 0:
                print("✅ Sync completed successfully!")
                print(result.stdout)
            else:
                print(f"⚠️  Sync script output: {result.stdout}")
                print(f"⚠️  Sync script errors: {result.stderr}")
        else:
            print(f"\nℹ️  No sync script found at: {sync_script}")
            print("\n📝 Manual sync instructions:")
            print("   1. Open http://localhost:5000 in browser")
            print("   2. Check if new design is displayed correctly")
            print("   3. If issues occur, check browser console for errors")
    
    print("\n" + "=" * 60)
    print("✅ FRONTEND UPDATE COMPLETE!")
    print("=" * 60)
    print("\n📋 Next steps:")
    print("   1. Start the Flask server: python backend/server.py")
    print("   2. Open http://localhost:5000 in browser")
    print("   3. Verify the new design is displayed correctly")
    print("   4. Test all interactive features (drag, drop, properties, etc.)")
    print("=" * 60)
    
    return True

if __name__ == "__main__":
    main()
