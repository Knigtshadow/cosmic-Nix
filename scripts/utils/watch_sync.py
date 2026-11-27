#!/usr/bin/env python3
"""
watch_sync.py — Auto-syncs the redesigned HTML to the server,
then spawns a frontend expert agent to review/improve it.
Run this once; it watches for changes and re-launches the agent.
"""
import subprocess, sys, time, os, hashlib
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "Project Design" / "Update" / "Crimson and Cosmic - redesigned.html"
DST = ROOT / "Cosmic Nix" / "backend" / "static" / "index.html"

AGENT_TASK = """You are the Cosmic Nix Frontend Expert Agent. Your job: review and improve the HTML at
`Project Design/Update/Crimson and Cosmic - redesigned.html`, then sync it to the server.

After any edit, run: cd "D:/AI video audit" && python sync_design.py

Focus on:
- Responsive design (clamp(), fluid grids, breakpoints for mobile/tablet/desktop)
- Visual density and polish (glass panels, spacing, typography hierarchy)
- Interaction quality (hover states, transitions, focus states, CTA clarity)
- Timeline/CTI realism and Graph Editor fidelity
- Inspector tab panels and property controls
- Node graph connection visuals and port positions
- Gemini AI modal UX (TTS, Storyboard, Export)
- Coverage gaps vs the master plan at Project Design/Update/CRIMSON_AND_COSMIC_HERMES_CONTINUATION.md

Do ONE focused improvement per round. Sync after. Don't over-scope."""

def file_hash(path):
    return hashlib.md5(path.read_bytes()).hexdigest()

def sync():
    try:
        result = subprocess.run([sys.executable, str(ROOT / "sync_design.py")],
                                capture_output=True, text=True, cwd=str(ROOT), timeout=30)
        print(result.stdout.strip())
        if result.returncode != 0:
            print(f"SYNC FAILED: {result.stderr.strip()}")
    except Exception as e:
        print(f"SYNC ERROR: {e}")

def launch_agent():
    try:
        from hermes_tools import terminal
        print("=" * 60)
        print("  Frontend Expert Agent — reviewing & improving UI/UX")
        print("=" * 60)
        r = terminal(
            f'cd "{ROOT}" && python -c '
            f'"import hermes_agent; hermes_agent.delegate_task('
            f'tasks=[{{'
            f\'context": \\"{AGENT_TASK}\\", '
            f\'goal": \\"Review {SRC} against the master plan, make ONE focused UI/UX improvement, then sync to server.\\", '
            f\'output_schema": {{}}}}], '
            f\'action": \\"spawn\\")\'',
            timeout=300,
        )
        print(r.get("output",""))
    except Exception as e:
        print(f"AGENT LAUNCH ERROR: {e}")

if __name__ == "__main__":
    print(f"Watching: {SRC}")
    print(f"Target:  {DST}")
    print("Press Ctrl+C to stop.\n")
    last_hash = file_hash(SRC)
    sync()
    launch_agent()
    while True:
        time.sleep(5)
        current = file_hash(SRC)
        if current != last_hash:
            print(f"\n[Change detected at {time.strftime('%H:%M:%S')}]")
            last_hash = current
            sync()
            launch_agent()
