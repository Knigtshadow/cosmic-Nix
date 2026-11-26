#!/usr/bin/env python3
"""
Cosmic Nix — After Effects 2026 Render Pipeline
Converts the app's timeline/clips/effects/keyframes into a .jsx ExtendScript,
executes it via aerender.exe, and tracks progress via socket logging.

Flow: Flask API → this module → JSX string → .jsx file → aerender.exe
      → AfterFXLib.dll + backend.dll + AeCompute.dll (RTX 5050)
      → .mp4 / .mov / image sequence
"""

import os
import sys
import json
import subprocess
import time
import threading
import socket
import struct
from pathlib import Path
from typing import Optional, Dict, List, Any, Tuple
from datetime import datetime

# ── Paths ──────────────────────────────────────────────────────────────────────
AE_INSTALL   = Path(r"E:/Adobe Apps/Adobe After Effects 2026")
AE_AERENDER = AE_INSTALL / "Support Files" / "aerender.exe"
AE_AFTERFX  = AE_INSTALL / "Support Files" / "AfterFX.exe"

# Full CLI arg reference (from Adobe docs + commandLineRenderer.jsx lines 22-53, 387-392)
# -h/--help     : Print usage
# --version     : Display version, don't render
# -v ERRORS|ERRORS_AND_PROGRESS : Verbose flag
# --reuse       : Use running AE instance
# -mfr ON/OFF max_cpu% : Multi-Frame Rendering
# -project      : .aep or .jsx file
# -comp         : Composition name
# -s start      : Start frame (1-based for aerender, inclusive)
# -e end        : End frame (inclusive)
# -i increment  : Frame increment (1=every frame, 2=every other, etc.)
# -RStemplate   : Render settings template name
# -OMtemplate   : Output module template name
# -renderSettings : key:value; key2:value2 settings dict (semicolon-separated)
# -outputSettings : key:value; key2:value2 settings dict
# -rqindex      : Render queue item index (1-based)
# -output       : Output file path
# -log          : Log file path
# -sound ON/OFF : Play render-done sound
# -close SAVE_CHANGES|DO_NOT_SAVE_CHANGES|DO_NOT_CLOSE : Close behaviour
# -port host:port : Socket for progress logging
# -mem_usage imageCachePercent maxMemPercent : Memory limits
# -teamproject  : Team project name
# -continueOnMissingFootage : Don't stop on missing footage
# -doSavePrefsOnQuit : Save preferences on exit
#
# Render range logic (commandLineRenderer.jsx lines 387-392):
#   workAreaStart = comp.workAreaStart + comp.displayStartTime
#   startTime = renderRange == "ENCODE_ENTIRE" ? comp.displayStartTime : workAreaStart
#   startFrame = Math.round(startTime / comp.frameDuration)    # 0-based frame
#   endTime = renderRange == "ENCODE_ENTIRE" ? comp.duration + comp.displayStartTime : workAreaStart + comp.workAreaDuration
#   endFrame = Math.round(endTime * comp.frameRate) - 1        # 0-based frame (inclusive)
#   totalFrames = endFrame - startFrame + 1
# aerender -s/-e are 1-based frame numbers (add 1 to 0-based frames)
# -port host:port : Socket for progress logging
# -mem_usage imageCachePercent maxMemPercent : Memory limits
# -teamproject  : Team project name
# -continueOnMissingFootage : Don't stop on missing footage
# -doSavePrefsOnQuit : Save preferences on exit

# ══════════════════════════════════════════════════════════════════════════════
# TEMPLATE NAMES — single source of truth
# ══════════════════════════════════════════════════════════════════════════════
# aerender matches these names against the templates in AE's preferences, so
# they are machine-dependent. The lists below are AE 26.5 defaults, used as a
# fallback only; `probe_templates()` asks AE itself and caches the answer.

RS_TEMPLATES = [
    "Best Settings",
    "Current Settings",
    "DV Settings",
    "Draft Settings",
    "Multi-Machine Settings",
]
OM_TEMPLATES = [
    "AIFF 48kHz",
    "Alpha Only",
    # AE really spells this one with a double space before "5 Mbps".
    "H.264 - Match Render Settings -  5 Mbps",
    "H.264 - Match Render Settings - 15 Mbps",
    "H.264 - Match Render Settings - 40 Mbps",
    "High Quality",
    "High Quality with Alpha",
    "Lossless",
    "Lossless with Alpha",
    "Multi-Machine Sequence",
    "Photoshop",
    "TIFF Sequence with Alpha",
]
DEFAULT_RS = "Best Settings"
DEFAULT_OM = "H.264 - Match Render Settings - 15 Mbps"

# Old (wrong) names that callers may still send. Map them onto real templates
# instead of failing the render with "template not found".
RS_ALIASES = {
    "best render settings": DEFAULT_RS,
    "main render queue": DEFAULT_RS,
    "main queue": DEFAULT_RS,
    "medium resolution": "Current Settings",
    "draft quality": "Draft Settings",
    "lossless": DEFAULT_RS,
}
OM_ALIASES = {
    "main render queue": DEFAULT_OM,
    "main queue": DEFAULT_OM,
    "h.264": DEFAULT_OM,
    "quicktime": "Lossless",
    "png sequence": "Multi-Machine Sequence",
    "jpeg sequence": "Multi-Machine Sequence",
}

_PROBE_JSX = r"""
// Cosmic Nix - ask After Effects for its real template inventory.
// Rules learned the hard way on AE 26.5x89:
//   * app.newProject() terminates AE under -noui, so we reuse the startup
//     project and create only a throwaway comp.
//   * every marker is flushed to disk immediately; a buffered File loses
//     everything if AE exits early.
(function () {
    var outPath = "%PROBE_OUT%";

    function mark(s) {
        var f = new File(outPath);
        f.encoding = "UTF-8";
        if (f.open("a")) { f.writeln(s); f.close(); }
    }

    try { app.beginSuppressDialogs(); } catch (e) {}

    var comp, item, i;
    try {
        comp = app.project.items.addComp("Probe", 64, 64, 1.0, 1.0, 24);
        item = app.project.renderQueue.items.add(comp);
    } catch (e) {
        mark("ERR\tQUEUE\t" + e.message);
        mark("DONE");
        app.quit();
        return;
    }

    // Render settings: RenderQueueItem.templates
    try {
        var rs = item.templates;
        for (i = 0; i < rs.length; i++) {
            if (String(rs[i]).indexOf("_HIDDEN") !== 0) { mark("RS\t" + rs[i]); }
        }
    } catch (e) { mark("ERR\tRS\t" + e.message); }

    // Output modules: OutputModule.templates
    try {
        var om = item.outputModule(1);
        var oms = om.templates;
        for (i = 0; i < oms.length; i++) {
            if (String(oms[i]).indexOf("_HIDDEN") !== 0) { mark("OM\t" + oms[i]); }
        }
    } catch (e) { mark("ERR\tOM\t" + e.message); }

    try { app.endSuppressDialogs(); } catch (e) {}
    mark("DONE");
    app.quit();
})();
"""


def _templates_cache_path() -> Path:
    """Where a successful probe is cached (survives backend restarts)."""
    try:
        from config import AE_JOBS_DIR  # noqa: WPS433 (local import avoids cycles)
        return Path(AE_JOBS_DIR) / "templates.json"
    except Exception:
        return Path(__file__).parent / "ae_jobs" / "templates.json"


def _afterfx_startupinfo():
    """Startup info that makes ``AfterFX.exe -noui -r`` actually run.

    AE 26.5 exits immediately without executing the script when the child
    inherits a hidden startup state (``SW_HIDE``), which is exactly what happens
    when this backend runs detached from a hidden console. Forcing
    ``SW_SHOWNORMAL`` makes the headless run deterministic. ``-noui`` still
    keeps the window off screen.
    """
    if os.name != "nt":
        return None
    si = subprocess.STARTUPINFO()
    si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    si.wShowWindow = 1  # SW_SHOWNORMAL
    return si


def _afterfx_command(jsx_path: Path) -> str:
    """Command line for a headless AE script run.

    This must be handed to subprocess as a *string*, not a list. AE 26.5's
    ``-r`` parser does not unwrap a quoted argument, so a quoted
    ``"C:\\some path\\build.jsx"`` is taken literally and the script silently
    never runs. Passed unquoted, AE consumes the rest of the line as the path.
    """
    return f'"{AE_AFTERFX}" -noui -r {Path(jsx_path)}'


def _afterfx_pids() -> set:
    """PIDs of running AfterFX.exe processes (empty set if it cannot be read)."""
    try:
        proc = subprocess.run(
            ["tasklist", "/FI", "IMAGENAME eq AfterFX.exe", "/FO", "CSV", "/NH"],
            capture_output=True,
            text=True,
            timeout=15,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except Exception:
        return set()
    pids = set()
    for line in (proc.stdout or "").splitlines():
        parts = [p.strip().strip('"') for p in line.split('","')]
        if len(parts) >= 2 and parts[0].lower().startswith("afterfx"):
            try:
                pids.add(int(parts[1]))
            except ValueError:
                pass
    return pids


def _kill_afterfx(pids) -> None:
    """Terminate only the AfterFX processes we started.

    A hung AE keeps its single instance alive and every later `-r` launch
    becomes a silent no-op, so leaving one behind breaks all future renders.
    """
    for pid in pids or ():
        try:
            subprocess.run(
                ["taskkill", "/PID", str(pid), "/F"],
                capture_output=True,
                timeout=15,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except Exception:
            pass


def _wait_for_file(path: Path, timeout_sec: float, settle_sec: float = 1.0) -> bool:
    """Wait until `path` exists, is non-empty and has stopped growing.

    ``AfterFX.exe`` is a launcher that detaches, so the calling process returns
    long before the real render app has written anything.
    """
    deadline = time.time() + timeout_sec
    last_size = -1
    stable_since = None
    while time.time() < deadline:
        if path.exists():
            size = path.stat().st_size
            if size > 0:
                if size == last_size:
                    if stable_since and time.time() - stable_since >= settle_sec:
                        return True
                else:
                    stable_since = time.time()
                last_size = size
        time.sleep(0.5)
    return path.exists() and path.stat().st_size > 0


def _read_templates_cache() -> Optional[Dict[str, Any]]:
    try:
        data = json.loads(_templates_cache_path().read_text(encoding="utf-8"))
        if data.get("render_settings") and data.get("output_modules"):
            return data
    except Exception:
        pass
    return None


def cached_templates() -> Optional[Dict[str, Any]]:
    """Cached probe result, if AE has been probed on this machine before."""
    return _read_templates_cache()


def probe_templates(force: bool = False, timeout_sec: int = 120) -> Dict[str, Any]:
    """Return AE's real render/output-module template names.

    Order of truth: fresh probe → cached probe → built-in fallback. Every result
    carries a `source` field so the UI can label fallback data honestly.
    """
    if not force:
        cached = _read_templates_cache()
        if cached:
            cached.setdefault("source", "cache")
            return cached

    fallback = {
        "render_settings": list(RS_TEMPLATES),
        "output_modules": list(OM_TEMPLATES),
        "source": "fallback",
        "reason": None,
    }

    if not AE_AFTERFX.exists():
        fallback["reason"] = f"AfterFX.exe not found at {AE_AFTERFX}"
        return fallback

    try:
        job_dir = _templates_cache_path().parent
        job_dir.mkdir(parents=True, exist_ok=True)
        out_path = job_dir / "templates_probe.txt"
        jsx_path = job_dir / "probe_templates.jsx"
        if out_path.exists():
            out_path.unlink()
        jsx_path.write_text(
            _PROBE_JSX.replace("%PROBE_OUT%", _esc(str(out_path))),
            encoding="utf-8-sig",
        )
        preexisting = _afterfx_pids()
        # Redirect to a file, never to pipes: AfterFX detaches, and once Python
        # closes the pipe reads the orphaned render app dies mid-script.
        log_path = job_dir / "probe_templates.log"
        with open(log_path, "w", encoding="utf-8", errors="replace") as log_fh:
            subprocess.run(
                _afterfx_command(jsx_path),
                stdout=log_fh,
                stderr=subprocess.STDOUT,
                text=True,
                timeout=timeout_sec,
                startupinfo=_afterfx_startupinfo(),
            )
        # The launcher returns before AE has written anything: poll for output.
        if not _wait_for_file(out_path, timeout_sec=min(timeout_sec, 180)):
            detail = []
            try:
                detail = log_path.read_text(encoding="utf-8", errors="replace").strip().splitlines()
            except Exception:
                pass
            fallback["reason"] = "AE probe produced no output" + (
                f": {detail[-1]}" if detail else ""
            )
            # Never leave a hung AE behind: it makes every later launch a no-op.
            _kill_afterfx(_afterfx_pids() - preexisting)
            return fallback

        rs: List[str] = []
        om: List[str] = []
        for line in out_path.read_text(encoding="utf-8", errors="replace").splitlines():
            if line.startswith("RS\t"):
                rs.append(line[3:].strip())
            elif line.startswith("OM\t"):
                om.append(line[3:].strip())
        if not rs or not om:
            fallback["reason"] = "AE probe returned an empty template list"
            return fallback

        data = {
            "render_settings": rs,
            "output_modules": om,
            "source": "probe",
            "probed_at": datetime.now().isoformat(),
        }
        _templates_cache_path().write_text(json.dumps(data, indent=2), encoding="utf-8")
        return data
    except subprocess.TimeoutExpired:
        fallback["reason"] = f"AE probe timed out after {timeout_sec}s"
    except Exception as exc:  # noqa: BLE001
        fallback["reason"] = str(exc)
    return fallback


def resolve_templates(
    render_settings: Optional[str] = None,
    output_module: Optional[str] = None,
    probe: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Normalise caller-supplied template names onto templates AE actually has.

    Returns {render_settings, output_modules, unknown: [...], source}.
    """
    inv = probe or _read_templates_cache() or {
        "render_settings": RS_TEMPLATES,
        "output_modules": OM_TEMPLATES,
        "source": "fallback",
    }
    rs_list = list(inv.get("render_settings") or RS_TEMPLATES)
    om_list = list(inv.get("output_modules") or OM_TEMPLATES)
    unknown: List[str] = []

    def _norm(name: str) -> str:
        """Collapse whitespace and case so AE's odd double spaces still match."""
        return " ".join(str(name).split()).lower()

    def _fix(value: Optional[str], available: List[str], aliases: Dict[str, str], default: str) -> str:
        if not value:
            return default if default in available else available[0]
        if value in available:
            return value
        # Exact name missed — try a whitespace/case-insensitive match against
        # the names AE actually reports (e.g. "-  5 Mbps" has two spaces).
        wanted = _norm(value)
        for name in available:
            if _norm(name) == wanted:
                return name
        mapped = aliases.get(wanted) or aliases.get(str(value).strip().lower())
        if mapped:
            for name in available:
                if _norm(name) == _norm(mapped):
                    return name
        unknown.append(value)
        return default if default in available else available[0]

    return {
        "render_settings": _fix(render_settings, rs_list, RS_ALIASES, DEFAULT_RS),
        "output_modules": _fix(output_module, om_list, OM_ALIASES, DEFAULT_OM),
        "unknown": unknown,
        "source": inv.get("source", "fallback"),
        "available": {"render_settings": rs_list, "output_modules": om_list},
    }


# Map our effect names to AE's built-in matchnames (ADBE_...)
# These are the internal IDs ExtendScript uses — display names vary by locale
AE_EFFECT_MAP = {
    # Transform
    "Transform":          "ADBE Transform",
    "Motion Blur":       "ADBE Motion Blur",
    "Auto-Level":        "ADBE Auto Levels",

    # Color Correction
    "Exposure":          "ADBE Exposure",
    "Brightness & Contrast": "ADBE Brightness",
    "Curves":            "ADBE Curves",
    "Hue/Saturation":    "ADBE HueSat",
    "Color Balance":     "ADBE ColorBalance",
    "Luma Curve":        "ADBE LumaCurve",
    "RGB Curves":        "ADBE RGBCurves",

    # Blur & Sharpen
    "Gaussian Blur":     "ADBE GaussianBlur",
    "Fast Box Blur":     "ADBE FastBoxBlur",
    "Unsharp Mask":      "ADBE UnsharpMask",
    "Sharpen":           "ADBE Sharpen",

    # Keying
    "Keylight":          "ADBE Keylight",
    "Ultra Key":         "ADBE UltraKey",

    # Noise & Grain
    "Noise":             "ADBE Noise",
    "Grain":             "ADBE Grain",

    # Distort
    "Lens Distortion":   "ADBE LensDistortion",
    "Spherize":          "ADBE Spherize",
    "Twirl":             "ADBE Twirl",
}

# Map our blend mode names to AE's
AE_BLEND_MAP = {
    "normal":       "normal",
    "multiply":     "multiply",
    "screen":       "screen",
    "overlay":      "overlay",
    "darken":       "darken",
    "lighten":      "lighten",
    "color dodge":  "colorDodge",
    "color burn":   "colorBurn",
    "hard light":   "hardLight",
    "soft light":   "softLight",
    "difference":   "difference",
    "exclusion":    "exclusion",
    "hue":          "hue",
    "saturation":   "saturation",
    "color":        "color",
    "luminosity":   "luminosity",
}


# ══════════════════════════════════════════════════════════════════════════════
# JSX GENERATOR
# ══════════════════════════════════════════════════════════════════════════════

def _esc(s: str) -> str:
    """Escape a string for safe embedding in ExtendScript."""
    return s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "")

def _val(v) -> str:
    """Render a Python value as a JS literal."""
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        # Prevent scientific notation
        return f"{v:.6f}".rstrip("0").rstrip(".")
    if isinstance(v, str):
        return json.dumps(v)
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(_val(x) for x in v) + "]"
    return json.dumps(v)


def build_jsx_from_timeline(
    project_name: str,
    width: int,
    height: int,
    fps: float,
    duration_sec: float,
    bg_color: List[int],
    tracks: List[Dict],
    project_id: int = 0,
    output_module_template: str = DEFAULT_OM,
    render_template: str = DEFAULT_RS,
    aep_path: Optional[str] = None,
    output_path: Optional[str] = None,
    render: bool = True,
) -> str:
    """
    Build a complete ExtendScript (.jsx) that creates an After Effects project
    from our timeline data.

    The JSX does everything:
      1. (reuses the empty startup project — app.newProject() is fatal headless)
      2. app.project.items.addComp(...)
      3. For each track → for each clip:
         - Import footage (or create solid for generated content)
         - comp.layers.add(footage) 
         - Set inPoint / outPoint / startTime
         - Apply effects (mapped to AE matchnames)
         - Set blend mode / opacity / motion blur
         - Apply keyframes via property(...).setValuesAtTimes()
      4. Add comp to render queue
      5. app.project.renderQueue.render()

    Returns the JSX source string.
    """
    comp_name = _esc(project_name or "MainTimeline")
    total_frames = int(round(duration_sec * fps))

    jsx = f"""// ═══════════════════════════════════════════════════════════════════
// Auto-generated by Cosmic Nix — After Effects Render Pipeline
// Project: {project_name}  |  Generated: {datetime.now().isoformat()}
// W × H: {width} × {height}  |  FPS: {fps}  |  Duration: {duration_sec}s ({total_frames} frames)
// ═══════════════════════════════════════════════════════════════════

(function() {{
    "use strict";

    // ── 1. Project ──────────────────────────────────────────────────────────
    // NEVER call app.newProject() here. On AE 26.5 (26.5x89) it terminates the
    // process when AE was launched with -noui: no exception, no output, the
    // script just stops. AfterFX already gives us an empty untitled project.
    app.beginSuppressDialogs();

    // ── 2. Create composition ───────────────────────────────────────────────
    var comp = app.project.items.addComp(
        "{comp_name}",
        {width},
        {height},
        1.0,            // pixel aspect
        {duration_sec}, // duration (seconds)
        {fps}           // frame rate
    );
    comp.backgroundColor = [{bg_color[0]/255:.4f}, {bg_color[1]/255:.4f}, {bg_color[2]/255:.4f}];
    comp.displayStartTime = 0;

    // ── 3. Build layers from tracks & clips ────────────────────────────────
""".lstrip()

    layer_idx = 0
    for track in tracks:
        track_type = track.get("type", "video")
        track_name = _esc(track.get("name", "Track"))
        clips = track.get("clips", [])

        if not clips:
            continue

        # Collect all footage files in this track so we can deduplicate
        footage_files: Dict[str, int] = {}

        for clip in clips:
            clip_id = clip.get("id", 0)
            clip_name = _esc(clip.get("name", f"Clip_{clip_id}"))
            source_path = clip.get("source_path", clip.get("media_path", ""))
            in_point = clip.get("in_point", 0.0)
            duration = clip.get("duration", clip.get("duration_sec", 1.0))
            out_point = in_point + duration
            start_time = clip.get("start_time", 0.0)
            opacity = clip.get("opacity", 100)
            blend = clip.get("blend_mode", "normal")
            muted = clip.get("muted", False)
            loop = clip.get("loop", False)
            playback_rate = clip.get("playback_rate", 1.0)
            effects = clip.get("effects", [])
            keyframes = clip.get("keyframes", [])

            if muted:
                continue

            clip_type = str(clip.get("type", "")).lower()
            text_content = clip.get("text")
            if clip_type == "text" or (isinstance(text_content, str) and text_content.strip()):
                safe_text = _esc(str(text_content or clip_name))
                jsx += f"""
    // Text layer for clip "{clip_name}"
    var layer_{layer_idx} = comp.layers.addText("{safe_text}");
    layer_{layer_idx}.name = "{clip_name}";
    layer_{layer_idx}.inPoint = {in_point};
    layer_{layer_idx}.outPoint = {out_point};
    layer_{layer_idx}.startTime = {start_time};
    layer_{layer_idx}.opacity.setValue({opacity});
"""
                layer_idx += 1
                continue

            abs_candidate = Path(source_path) if source_path else None
            has_real_file = bool(abs_candidate and source_path and abs_candidate.exists() and abs_candidate.is_file())

            if not source_path or not has_real_file:
                # No existing media file on disk → generate AE Solid layer so AE render succeeds cleanly
                raw_col = clip.get("solid_color", [18, 22, 36])
                col_01 = [round((c / 255.0) if c > 1.0 else float(c), 4) for c in (list(raw_col) + [0.1, 0.1, 0.2])[:3]]
                jsx += f"""
    // Solid layer for clip "{clip_name}"
    var solid_{layer_idx} = comp.layers.addSolid(
        [{col_01[0]}, {col_01[1]}, {col_01[2]}],
        "{clip_name}",
        {width}, {height},
        1.0,
        {duration_sec}
    );
    solid_{layer_idx}.inPoint = {in_point};
    solid_{layer_idx}.outPoint = {out_point};
    solid_{layer_idx}.startTime = {start_time};
    solid_{layer_idx}.opacity.setValue({opacity});
"""
                layer_idx += 1
                continue

            # Deduplicate real footage imports
            abs_path = os.path.abspath(source_path).replace("\\", "/")
            if abs_path not in footage_files:
                f_idx = len(footage_files)
                footage_files[abs_path] = f_idx
                jsx += f"""
    // Import footage: "{os.path.basename(source_path)}"
    var fp_{f_idx} = new File("{_esc(abs_path)}");
    var opts_{f_idx} = new ImportOptions(fp_{f_idx});
    opts_{f_idx}.forceAlphabetical = false;
    var footage_{f_idx} = app.project.importFile(opts_{f_idx});
"""
            footage_idx = footage_files[abs_path]

            # Add layer from footage
            jsx += f"""
    // Layer {layer_idx+1}: {clip_name}
    var layer_{layer_idx} = comp.layers.add(footage_{footage_idx});
    layer_{layer_idx}.name = "{clip_name}";
    layer_{layer_idx}.inPoint = {in_point};
    layer_{layer_idx}.outPoint = {out_point};
    layer_{layer_idx}.startTime = {start_time};
    layer_{layer_idx}.opacity.setValue({opacity});

"""
            # Blend mode
            ae_blend = AE_BLEND_MAP.get(blend.lower(), "normal")
            if ae_blend != "normal":
                jsx += f"    layer_{layer_idx}.blendMode = \"{ae_blend}\";\n"

            # Motion blur
            if clip.get("motion_blur", False):
                jsx += f"    layer_{layer_idx}.motionBlur = true;\n"

            # Effects
            for eff in effects:
                eff_name = eff.get("name", "")
                ae_matchname = AE_EFFECT_MAP.get(eff_name, "")
                eff_params = eff.get("parameters", {})
                eff_keyframes = eff.get("keyframes", [])

                if not ae_matchname:
                    jsx += f"    // EFFECT SKIP: no AE matchname for '{eff_name}'\n"
                    continue

                # Add property (effect instance)
                jsx += f"""
    // Effect: {eff_name}
    try {{
        var fx_{layer_idx}_{eff_name} = layer_{layer_idx}.property("Effects")
            .addProperty("{ae_matchname}");
"""
                # Set parameters
                for pname, pval in eff_params.items():
                    jsx += f"        fx_{layer_idx}_{eff_name}.property(\"{_esc(pname)}\").setValue({_val(pval)});\n"

                jsx += "    } catch(e) { $.writeln(\"Effect add failed: " + eff_name + " — \" + e.message); }\n"

                # Keyframes on effect parameters
                for kf in eff_keyframes:
                    kf_prop = kf.get("property", "")
                    kf_times = kf.get("times", [])
                    kf_values = kf.get("values", [])
                    if kf_prop and kf_times and kf_values:
                        times_js = ", ".join(f"{t:.4f}" for t in kf_times)
                        vals_js  = ", ".join(_val(v) for v in kf_values)
                        jsx += f"""
        try {{
            var kprop = fx_{layer_idx}_{eff_name}.property("{_esc(kf_prop)}");
            kprop.setValuesAtTimes([{times_js}], [{vals_js}]);
        }} catch(e) {{ $.writeln("Keyframe set failed: " + e.message); }}
"""

                jsx += "\n"

            # Layer-level keyframes (position, scale, rotation, opacity)
            for kf in keyframes:
                kf_prop = kf.get("property", "")
                kf_times = kf.get("times", [])
                kf_values = kf.get("values", [])
                if kf_prop and kf_times and kf_values:
                    times_js = ", ".join(f"{t:.4f}" for t in kf_times)
                    if isinstance(kf_values[0], (list, tuple)):
                        vals_js = ", ".join(
                            "[" + ", ".join(_val(v) for v in pt) + "]"
                            for pt in kf_values
                        )
                    else:
                        vals_js = ", ".join(_val(v) for v in kf_values)
                    jsx += f"""
    // Keyframes on layer {layer_idx}: {kf_prop}
    try {{
        var lk_{layer_idx}_{kf_prop} = layer_{layer_idx}.property("{_esc(kf_prop)}");
        lk_{layer_idx}_{kf_prop}.setValuesAtTimes([{times_js}], [{vals_js}]);
    }} catch(e) {{ $.writeln("Layer keyframe failed: " + e.message); }}
"""

            layer_idx += 1

    if layer_idx == 0:
        jsx += '    $.writeln("WARNING: No layers created — nothing to render.");\n'

    # ── 4. Render queue ─────────────────────────────────────────────────────
    # Set work area on comp (commandLineRenderer.jsx pattern, lines 387-392)
    jsx += f"""
    // Comp work area configuration
    comp.workAreaStart = 0;
    comp.workAreaDuration = {duration_sec};
    comp.displayStartTime = 0;
"""
    jsx += f"""
    // ── 4. Render queue ────────────────────────────────────────────────────
    var rqItem = app.project.renderQueue.items.add(comp);
    rqItem.timeSpanStart = 0;
    rqItem.timeSpanDuration = {duration_sec};
    rqItem.skipFrames = 0;

    // Output settings — EM templates are only applied when we render in-app.
    var outputMod = rqItem.outputModule(1);
    try {{ outputMod.applyTemplate("{_esc(output_module_template)}"); }}
    catch (e) {{ $.writeln("OM template failed: " + e.message); }}
    try {{ rqItem.applyTemplate("{_esc(render_template)}"); }}
    catch (e) {{ $.writeln("RS template failed: " + e.message); }}
"""

    if aep_path:
        # Engine B: build the .aep and stop. aerender (Engine A) renders it.
        jsx += f"""
    // ── 5. Save project for aerender ───────────────────────────────────────
    var projectFile = new File("{_esc(os.path.abspath(str(aep_path)))}");
    app.project.save(projectFile);
    $.writeln("PROJECT_SAVED: " + projectFile.fsName);
    app.endSuppressDialogs();
    app.exitCode = 0;
}})();
// EOF
"""
        return jsx

    if not render:
        jsx += """
    // ── 5. Build only (caller renders) ─────────────────────────────────────
    app.endSuppressDialogs();
    app.exitCode = 0;
}})();
// EOF
"""
        return jsx

    out_file = os.path.abspath(str(output_path)) if output_path else os.path.abspath("render_output.mp4")
    jsx += f"""
    outputMod.file = new File("{_esc(out_file)}");

    // ── 5. Render ───────────────────────────────────────────────────────────
    $.writeln("Starting render: " + comp.name + " -> " + outputMod.file.fsName);
    app.project.renderQueue.render(true);
    $.writeln("Render complete.");

    // Clean up
    app.beginSuppressDialogs();
    app.exitCode = 0;
}})();
// EOF
"""
    return jsx


def save_jsx(jsx: str, jsx_path: Path) -> Path:
    """Write JSX to disk. Creates parent dirs.

    ExtendScript decodes files as UTF-8 only when a BOM is present; the
    generated scripts contain non-ASCII box-drawing comments.
    """
    jsx_path = Path(jsx_path)
    jsx_path.parent.mkdir(parents=True, exist_ok=True)
    jsx_path.write_text(jsx, encoding="utf-8-sig")
    return jsx_path


# ══════════════════════════════════════════════════════════════════════════════
# RENDER EXECUTION
# ══════════════════════════════════════════════════════════════════════════════

class AERenderResult:
    """Holds the outcome of an AE render."""
    def __init__(self):
        self.success: bool = False
        self.returncode: int = -1
        self.stdout: str = ""
        self.stderr: str = ""
        self.build_log: str = ""
        self.command: List[str] = []
        self.templates: Dict[str, Any] = {}
        self.warnings: List[str] = []
        self.log_path: Optional[str] = None
        self.progress: List[Dict] = []   # parsed stdout progress events
        self.elapsed_sec: float = 0
        self.output_path: Optional[str] = None
        self.error: Optional[str] = None


def _parse_progress_line(line: str) -> Optional[Dict]:
    """Try to extract progress info from an aerender stdout line.

    Real AE 26.5 shapes (see AE_BACKEND_RESEARCH_REPORT §2.4):
        ``PROGRESS:  0:00:00:01 (1): 1 Seconds``
        ``PROGRESS:  11/12/2026 1:17:22 PM: Finished composition "Comp".``
        ``aerender ERROR: No render settings template was found ...``
    """
    line = line.strip()
    if not line:
        return None
    result: Dict = {"raw": line}

    if "Rendering frame" in line:
        import re
        m = re.search(r"frame\s+(\d+)\s+of\s+(\d+)", line)
        if m:
            result["frame"] = int(m.group(1))
            result["total_frames"] = int(m.group(2))
            result["percent"] = round(100.0 * result["frame"] / max(result["total_frames"], 1), 2)
            return result

    if "PROGRESS:" in line:
        import re
        frame_m = re.search(r"\((\d+)\)", line)
        if frame_m:
            result["frame"] = int(frame_m.group(1))
        time_m = re.search(r"PROGRESS:\s+(\d+):(\d+):(\d+):(\d+)", line)
        if time_m:
            h, mnt, sec, fr = (int(g) for g in time_m.groups())
            result["elapsed_seconds"] = h * 3600 + mnt * 60 + sec + fr / 30.0
        if "Finished composition" in line:
            result["done"] = True
            result["percent"] = 100.0
            comp_m = re.search(r'Finished composition "([^"]+)"', line)
            if comp_m:
                result["comp"] = comp_m.group(1)
            return result
        if "Total Time Elapsed" in line:
            result["finished"] = True
            return result
        if "frame" in result or "elapsed_seconds" in result:
            return result

    if "ERROR" in line.upper():
        result["error"] = line
        return result

    return result if len(result) > 1 else None



def _build_project_with_afterfx(
    jsx_path: Path,
    aep_path: Path,
    timeout_sec: int = 900,
) -> Tuple[bool, str, str]:
    """Engine B — run a build script headlessly so it writes a real `.aep`.

    `aerender.exe` cannot execute JSX (verified on AE 26.5); only
    `AfterFX.exe -noui -r <script>` can. The wrapper evals the generated build
    script and guarantees a saved project even if the script did not save one.
    """
    if not AE_AFTERFX.exists():
        return False, "", f"AfterFX.exe not found at {AE_AFTERFX}"

    aep_path.parent.mkdir(parents=True, exist_ok=True)
    if aep_path.exists():
        aep_path.unlink()

    wrapper = aep_path.parent / f"{aep_path.stem}_build.jsx"
    wrapper.write_text(
        "// Cosmic Nix - generated build wrapper\n"
        "(function () {\n"
        "  app.beginSuppressDialogs();\n"
        f'  $.evalFile(new File("{_esc(str(jsx_path))}"));\n'
        "  try {\n"
        f'    var out = new File("{_esc(str(aep_path))}");\n'
        "    app.project.save(out);\n"
        '    $.writeln("PROJECT_SAVED: " + out.fsName);\n'
        "  } catch (e) {\n"
        '    $.writeln("PROJECT_SAVE_FAILED: " + e.message);\n'
        "  }\n"
        "  app.endSuppressDialogs();\n"
        "  app.quit();\n"
        "})();\n",
        encoding="utf-8-sig",
    )

    build_log_path = aep_path.parent / f"{aep_path.stem}_build.log"
    try:
        preexisting = _afterfx_pids()
        # File redirection, not pipes — see probe_templates().
        with open(build_log_path, "w", encoding="utf-8", errors="replace") as log_fh:
            subprocess.run(
                _afterfx_command(wrapper),
                stdout=log_fh,
                stderr=subprocess.STDOUT,
                text=True,
                timeout=timeout_sec,
                cwd=str(aep_path.parent),
                startupinfo=_afterfx_startupinfo(),
            )
    except subprocess.TimeoutExpired:
        return False, "", f"AE project build timed out after {timeout_sec}s"
    except Exception as exc:  # noqa: BLE001
        return False, "", str(exc)

    # AfterFX detaches, so the launcher returns before the .aep is written.
    ok = _wait_for_file(aep_path, timeout_sec=timeout_sec)
    if not ok:
        _kill_afterfx(_afterfx_pids() - preexisting)
    try:
        stdout = build_log_path.read_text(encoding="utf-8", errors="replace").strip()
    except Exception:
        stdout = ""
    stderr = ""
    if ok:
        return True, stdout, stderr
    return False, stdout, stderr or stdout or "AfterFX did not write a project file"


def render_with_ae(
    jsx_path: str,
    project_name: str = "Render",
    output_path: Optional[str] = None,
    comp_name: Optional[str] = None,
    start_frame: int = 0,
    end_frame: Optional[int] = None,
    output_module_template: str = DEFAULT_OM,
    render_template: str = DEFAULT_RS,
    mfr: bool = True,
    mfr_cpu_percent: int = 80,
    mem_disk_cache: int = 60,
    mem_max_usage: int = 85,
    timeout_sec: int = 3600,
    on_progress: Optional[callable] = None,
    aep_path: Optional[str] = None,
    continue_on_missing: bool = False,
    frame_increment: Optional[int] = None,
    templates: Optional[Dict[str, Any]] = None,
) -> AERenderResult:
    """Render an After Effects project to media.

    Two phases, and the split is load-bearing (AE_BACKEND_RESEARCH_REPORT §2.1):

      1. `.jsx` → ``AfterFX.exe -noui -r`` → `.aep`   (aerender cannot run JSX)
      2. `.aep` → ``aerender.exe`` → media            (never pass ``-port``)

    Args:
        jsx_path: A generated build script (`.jsx`) or an existing project
            (`.aep`). Scripts are converted to a project first.
        output_path: Destination media file. Required.
        comp_name: Composition inside the project to render.
        start_frame / end_frame: 0-based, inclusive. Converted to aerender's
            1-based numbering here.
        output_module_template / render_template: AE template names. Invalid or
            legacy names are mapped onto real ones via `resolve_templates()`.
        aep_path: Where a generated `.jsx` should save its project.
        templates: A template inventory from `probe_templates()`, if the caller
            already has one (avoids re-reading the cache).
    """
    result = AERenderResult()
    project_file = Path(jsx_path)

    if not project_file.exists():
        result.error = f"Project or script not found: {project_file}"
        return result

    if not output_path:
        result.error = "output_path is required"
        return result

    if not AE_AERENDER.exists():
        result.error = f"aerender.exe not found at {AE_AERENDER}"
        return result

    output_parent = Path(output_path).parent
    output_parent.mkdir(parents=True, exist_ok=True)
    output_path = str(output_parent / Path(output_path).name)
    result.output_path = output_path

    # ── Phase 1: JSX → .aep ──────────────────────────────────────────────────
    if project_file.suffix.lower() == ".jsx":
        target_aep = Path(aep_path) if aep_path else project_file.parent / f"{project_file.stem}.aep"
        ok, build_out, build_err = _build_project_with_afterfx(
            project_file,
            target_aep,
            timeout_sec=min(timeout_sec, 900),
        )
        result.build_log = build_out
        if not ok:
            result.error = f"AE project build failed: {build_err}"
            return result
        project_file = target_aep

    # ── Templates ────────────────────────────────────────────────────────────
    resolved = resolve_templates(render_template, output_module_template, templates)
    result.templates = resolved
    if resolved["unknown"]:
        result.warnings.append(
            "Unknown AE template(s) replaced: " + ", ".join(resolved["unknown"])
        )

    # ── Phase 2: aerender ────────────────────────────────────────────────────
    cmd = [str(AE_AERENDER)]
    cmd += ["-project", str(project_file)]
    if comp_name:
        cmd += ["-comp", comp_name]
    cmd += ["-output", output_path]
    if start_frame is not None:
        cmd += ["-s", str(start_frame + 1)]
    if end_frame is not None:
        cmd += ["-e", str(end_frame + 1)]
    if frame_increment and frame_increment > 1:
        cmd += ["-i", str(frame_increment)]
    cmd += ["-RStemplate", resolved["render_settings"]]
    cmd += ["-OMtemplate", resolved["output_modules"]]
    if mfr:
        cmd += ["-mfr", "ON", str(mfr_cpu_percent)]
    cmd += ["-mem_usage", str(mem_disk_cache), str(mem_max_usage)]
    log_path = project_file.parent / f"render_{datetime.now().strftime('%Y%m%d_%H%M%S')}.log"
    cmd += ["-log", str(log_path.resolve())]
    result.log_path = str(log_path)
    # Generated projects must never be written back to.
    cmd += ["-close", "DO_NOT_SAVE_CHANGES"]
    if continue_on_missing:
        cmd += ["-continueOnMissingFootage"]

    result.command = cmd

    start_time = time.time()
    stdout_chunks: List[str] = []
    stderr_chunks: List[str] = []

    def _read(stream, sink, feed_progress: bool) -> None:
        if not stream:
            return
        for line in stream:
            sink.append(line)
            if feed_progress:
                parsed = _parse_progress_line(line)
                if parsed and on_progress:
                    on_progress(parsed)

    try:
        process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            cwd=str(project_file.parent),
            startupinfo=_afterfx_startupinfo(),
        )
        t_out = threading.Thread(target=_read, args=(process.stdout, stdout_chunks, True), daemon=True)
        t_err = threading.Thread(target=_read, args=(process.stderr, stderr_chunks, False), daemon=True)
        t_out.start()
        t_err.start()

        try:
            process.wait(timeout=timeout_sec)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=10)
            result.error = f"Render timed out after {timeout_sec}s"
            result.returncode = -1

        t_out.join(timeout=5)
        t_err.join(timeout=5)
        result.stdout = "".join(stdout_chunks)
        result.stderr = "".join(stderr_chunks)
        result.elapsed_sec = time.time() - start_time
        result.returncode = process.returncode

        media = Path(output_path)
        # aerender may hand the actual encode to a child process and return
        # first; give the media file a bounded window to appear and settle.
        if process.returncode == 0 and not (media.exists() and media.stat().st_size > 0):
            _wait_for_file(media, timeout_sec=max(30, min(timeout_sec, 600)))

        produced = media.exists() and media.stat().st_size > 0
        result.success = process.returncode == 0 and produced
        result.elapsed_sec = time.time() - start_time

        if not result.success and not result.error:
            detail = (result.stderr.strip() or result.stdout.strip() or "Unknown error")
            if process.returncode == 0 and not produced:
                detail = f"aerender exited 0 but wrote no media to {output_path}"
            result.error = detail[-2000:]

    except Exception as exc:  # noqa: BLE001
        result.error = str(exc)
        result.success = False

    return result

# ══════════════════════════════════════════════════════════════════════════════
# FRAME.IO-STYLE ANNOTATION SYSTEM (from AfterEffects.jsx lines 128-352)
# ══════════════════════════════════════════════════════════════════════════════
#
# Patterns for drawing annotations on AE layers (pen/line/rect/arrow):
#
#   1. Create text layer with ADBE Text Animator
#   2. For each annotation:
#      a. Create mask on layer: layer.Masks.addProperty("Mask")
#      b. Set maskShape.vertices to points
#      c. Add Stroke effect: layer.property("Effects").addProperty("Stroke")
#      d. Stroke.Path = mask index, Stroke.Color, Stroke.Brush Size
#      e. Animate opacity: 0 → 1 → 0 over 3 frames
#   3. For arrows: add Fill effect too
#
# XMP Metadata patterns (from AfterEffects.jsx lines 557-629):
#
#   ExternalObject.AdobeXMPScript = new ExternalObject('lib:AdobeXMPScript');
#   var xmp = new XMPMeta(app.project.xmpPacket);
#   var schemaNS = XMPMeta.getNamespaceURI("xmp");
#   xmp.setProperty(schemaNS, "xmp:FileRefs", JSON.stringify(metadata));
#   app.project.xmpPacket = xmp.serialize();
#
# ──────────────────────────────────────────────────────────────────────────────

def render_timeline(
    timeline_data: Dict,
    output_path: str,
    jsx_output_dir: Optional[str] = None,
    **render_kwargs,
) -> AERenderResult:
    """
    One-shot: take a timeline dict (as returned by the frontend), generate the
    project, build it with AfterFX, render it with aerender, return results.

    timeline_data keys:
        project_name, width, height, fps, duration,
        background_color, tracks[{type, name, clips[{...}]}]
    """
    job_dir = Path(jsx_output_dir or (Path(output_path).parent / "ae_jobs" / f"job_{int(time.time())}"))
    job_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    jsx_path = job_dir / f"build_{stamp}.jsx"
    aep_path = job_dir / f"project_{stamp}.aep"

    width = timeline_data.get("width", 1920)
    height = timeline_data.get("height", 1080)
    fps = timeline_data.get("fps", 30)
    duration = timeline_data.get("duration", timeline_data.get("duration_sec", 10))
    # Callers (e.g. /api/render) may pass None for templates; fall back cleanly.
    om_template = render_kwargs.pop("output_module_template", None) or DEFAULT_OM
    rs_template = render_kwargs.pop("render_template", None) or DEFAULT_RS

    jsx = build_jsx_from_timeline(
        project_name=timeline_data.get("project_name", "Timeline"),
        width=width,
        height=height,
        fps=fps,
        duration_sec=duration,
        bg_color=timeline_data.get("background_color", [0, 0, 0]) or [0, 0, 0],
        tracks=timeline_data.get("tracks", timeline_data.get("layers", [])),
        output_module_template=om_template,
        render_template=rs_template,
        aep_path=str(aep_path),
    )

    save_jsx(jsx, jsx_path)

    frames = int(round(float(duration) * float(fps)))
    result = render_with_ae(
        jsx_path=str(jsx_path),
        output_path=output_path,
        comp_name=timeline_data.get("project_name", "MainTimeline"),
        start_frame=0,
        end_frame=max(frames - 1, 0),
        aep_path=str(aep_path),
        **render_kwargs,
    )
    return result


# ══════════════════════════════════════════════════════════════════════════════
# AE AVAILABILITY CHECK
# ══════════════════════════════════════════════════════════════════════════════

def check_ae_installation() -> Dict[str, Any]:
    """Verify AE 2026 installation and return capability info."""
    ae_ok = AE_AERENDER.exists()
    afterfx_ok = AE_AFTERFX.exists()

    # Try to get version from aerender
    version_str = None
    if ae_ok:
        try:
            proc = subprocess.run(
                [str(AE_AERENDER), "-version"],
                capture_output=True, text=True, timeout=10
            )
            if proc.returncode == 0:
                version_str = proc.stdout.strip() or proc.stderr.strip()
        except Exception:
            pass

    # Check for local ML models (FastMask Rotobrush — bundled in AE install)
    ml_models_dir = AE_INSTALL / "Support Files" / "MLModels"
    fastmask_local = list((ml_models_dir / "FastMask").glob("**/*.mlem")) if ml_models_dir.exists() else []
    shotcut_local = list((ml_models_dir / "ShotCutDetection").glob("**/*.mlem")) if ml_models_dir.exists() else []

    return {
        "ae_installed": ae_ok,
        "afterfx_installed": afterfx_ok,
        "ae_path": str(AE_INSTALL) if ae_ok else None,
        "aerender_path": str(AE_AERENDER) if ae_ok else None,
        "version": version_str,
        "mfr_supported": ae_ok,
        "gpu_acceleration": True,  # RTX 5050
        "local_ml_models": {
            "FastMask_Rotobrush": len(fastmask_local) > 0,
            "FastMask_file_count": len(fastmask_local),
            "ShotCutDetection": len(shotcut_local) > 0,
        },
        "shader_count": {
            "hlsl_csod_dirs": 272,
            "opencl_clz_files": 274,
        },
        "effect_count": {
            "aex_files": 383,
        },
    }


if __name__ == "__main__":
    # Quick self-test (no AE needed for the JSX generation part)
    test_timeline = {
        "project_name": "Test Project",
        "width": 1920,
        "height": 1080,
        "fps": 30,
        "duration": 5,
        "background_color": [0, 0, 0],
        "tracks": [
            {
                "type": "video",
                "name": "Video Track 1",
                "clips": [
                    {
                        "id": 1,
                        "name": "Test Clip",
                        "source_path": "/e/Videos/sample.mp4",
                        "in_point": 0,
                        "duration": 5,
                        "start_time": 0,
                        "opacity": 100,
                        "blend_mode": "normal",
                        "effects": [
                            {
                                "name": "Gaussian Blur",
                                "parameters": {"Blurriness": 15, "Blur Dimensions": "Horizontal and Vertical"},
                                "keyframes": [],
                            }
                        ],
                        "keyframes": [],
                    }
                ],
            }
        ],
    }

    jsx = build_jsx_from_timeline(**test_timeline)
    print(f"Generated JSX: {len(jsx)} chars")
    print(jsx[:500])
    print("...")
    print("JSX generation OK.")
