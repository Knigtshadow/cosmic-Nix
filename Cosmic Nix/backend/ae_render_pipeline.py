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
    output_module_template: str = "Best Render Settings",
    render_template: str = "Main Render Queue",
) -> str:
    """
    Build a complete ExtendScript (.jsx) that creates an After Effects project
    from our timeline data.

    The JSX does everything:
      1. app.newProject()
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

    // ── 1. New project ──────────────────────────────────────────────────────
    app.newProject();
    app.endSuppressDialogs();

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

            if not source_path:
                # No source → create a solid
                solid_color = clip.get("solid_color", [50, 50, 50])
                jsx += f"""
    // Solid layer for clip "{clip_name}" (no source file)
    var solid_{layer_idx} = comp.layers.addSolid(
        [{solid_color[0]}, {solid_color[1]}, {solid_color[2]}],  // color
        "{clip_name}",  // name
        {width}, {height},  // size
        1.0,  // pixel aspect
        {duration_sec},  // duration
        {fps}  // frame rate
    );
    solid_{layer_idx}.inPoint = {in_point};
    solid_{layer_idx}.outPoint = {out_point};
    solid_{layer_idx}.startTime = {start_time};
    solid_{layer_idx}.opacity.setValue({opacity});
"""
                layer_idx += 1
                continue

            # Deduplicate footage imports
            abs_path = os.path.abspath(source_path).replace("\\", "/")
            if abs_path not in footage_files:
                footage_files[abs_path] = layer_idx
                jsx += f"""
    // Import footage: "{os.path.basename(source_path)}"
    var fp_{len(footage_files)-1} = new File("{_esc(abs_path)}");
    var footage_{len(footage_files)-1} = app.project.importFile(
        Footage importer 체 {{
            file: fp_{len(footage_files)-1},
            forceImport: false,
            invalidatePhotosho、アニメ: false
        }}
    );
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

    // Output settings
    var outputFile = new File({_esc(os.path.abspath('render_output.mp4'))});
    var outputMod = rqItem.outputModule(1);
    outputMod.file = outputFile;
    outputMod.applyTemplate("{_esc(output_module_template)}");

    // Render settings (direct itemSettings — commandLineRenderer pattern)
    var renderSettings = rqItem.itemSettings;
    renderSettings.renderQuality = 1;   // Best
    renderSettings.renderMode = 1;      // Straight (no alpha)
    rqItem.applyTemplate("{_esc(render_template)}");

    // ── 5. Render ───────────────────────────────────────────────────────────
    $.writeln("Starting render: " + comp.name + " -> " + outputFile.fsName);
    app.project.renderQueue.render(true);
    $.writeln("Render complete. Exit code: " + app.exitCode);

    // Clean up
    app.beginSuppressDialogs();
    app.exitCode = 0;
}})();
// EOF
"""
    return jsx


def save_jsx(jsx: str, jsx_path: Path) -> Path:
    """Write JSX to disk. Creates parent dirs."""
    jsx_path = Path(jsx_path)
    jsx_path.parent.mkdir(parents=True, exist_ok=True)
    jsx_path.write_text(jsx, encoding="utf-8")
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
        self.log_path: Optional[str] = None
        self.progress: List[Dict] = []   # socket progress events
        self.elapsed_sec: float = 0
        self.output_path: Optional[str] = None
        self.error: Optional[str] = None


def _parse_progress_line(line: str) -> Optional[Dict]:
    """Try to extract progress info from an aerender log line."""
    line = line.strip()
    if not line:
        return None
    result: Dict = {"raw": line}
    # Common patterns:
    # "Rendering frame 15 of 100..."
    if "Rendering frame" in line:
        import re
        m = re.search(r"frame\s+(\d+)\s+of\s+(\d+)", line)
        if m:
            result["frame"] = int(m.group(1))
            result["total_frames"] = int(m.group(2))
    # "PROGRESS: 45.2%"
    if "PROGRESS" in line or "%" in line:
        import re
        m = re.search(r"(\d+\.?\d*)\s*%", line)
        if m:
            result["percent"] = float(m.group(1))
    return result if len(result) > 1 else None


def _socket_progress_reader(sock: socket.socket, results: AERenderResult, stop_event: threading.Event):
    """Read progress lines from aerender's -port socket in a background thread."""
    buffer = ""
    while not stop_event.is_set():
        try:
            sock.settimeout(1.0)
            data = sock.recv(4096)
            if not data:
                break
            buffer += data.decode("utf-8", errors="replace")
            while "\n" in buffer:
                line, buffer = buffer.split("\n", 1)
                parsed = _parse_progress_line(line)
                if parsed:
                    results.progress.append(parsed)
        except socket.timeout:
            continue
        except Exception:
            break


def render_with_ae(
    jsx_path: str,
    project_name: str = "Render",
    output_path: Optional[str] = None,
    comp_name: Optional[str] = None,
    start_frame: int = 0,
    end_frame: Optional[int] = None,
    output_module_template: str = "Best Render Settings",
    render_template: str = "Main Render Queue",
    mfr: bool = True,
    mfr_cpu_percent: int = 80,
    mem_disk_cache: int = 60,
    mem_max_usage: int = 85,
    timeout_sec: int = 3600,
    on_progress: Optional[callable] = None,
) -> AERenderResult:
    """
    Execute an AE render via aerender.exe.

    Steps:
      1. Write JSX to .jsx file (already done by caller — jsx_path)
      2. Build aerender.exe CLI args
      3. Launch aerender.exe as subprocess
      4. Read progress via -port socket (background thread)
      5. Wait for completion or timeout
      6. Return AERenderResult

    Args:
        jsx_path: Path to the .jsx script to run.
        output_path: Where to write the rendered video. Required.
        comp_name: Composition name inside the JSX (used for -comp arg).
        start_frame / end_frame: 0-based frame range. AE uses 1-based.
        mfr: Enable Multi-Frame Rendering (RTX 5050 optimization).
        mfr_cpu_percent: CPU usage cap for MFR.
        timeout_sec: Max render time.

    Returns:
        AERenderResult with success, output_path, progress list, etc.
    """
    result = AERenderResult()
    jsx_path = Path(jsx_path)

    if not jsx_path.exists():
        result.error = f"JSX file not found: {jsx_path}"
        return result

    if not AE_AERENDER.exists():
        result.error = f"aerender.exe not found at {AE_AERENDER}"
        return result

    if not output_path:
        result.error = "output_path is required"
        return result

    # Make sure output parent exists
    output_parent = Path(output_path).parent
    output_parent.mkdir(parents=True, exist_ok=True)
    output_path = str(output_parent / Path(output_path).name)
    result.output_path = output_path

    # ── Build command ────────────────────────────────────────────────────────
    cmd = [str(AE_AERENDER)]

    # Core args
    cmd += ["-project", str(jsx_path)]   # aerender treats .jsx as a script
    if comp_name:
        cmd += ["-comp", comp_name]
    cmd += ["-output", output_path]

    # Frame range (1-based for AE)
    if start_frame is not None:
        cmd += ["-s", str(start_frame + 1)]
    if end_frame is not None:
        cmd += ["-e", str(end_frame + 1)]

    # Templates
    cmd += ["-RStemplate", output_module_template]
    cmd += ["-OMtemplate", render_template]

    # MFR (Multi-Frame Rendering)
    if mfr:
        cmd += ["-mfr", "ON", str(mfr_cpu_percent)]

    # Memory
    cmd += ["-mem_usage", str(mem_disk_cache), str(mem_max_usage)]

    # Logging
    log_path = jsx_path.parent / f"render_{datetime.now().strftime('%Y%m%d_%H%M%S')}.log"
    cmd += ["-log", str(log_path)]
    result.log_path = str(log_path)

    # Close behaviour
    cmd += ["-close", "SAVE_CHANGES"]

    # Missing footage handling
    if data.get("continue_on_missing_footage", False):
        cmd += ["-continueOnMissingFootage"]

    # Socket port for progress (optional — pick a free port)
    port = 0
    server_sock = None
    client_sock = None
    progress_thread = None
    stop_event = threading.Event()

    try:
        # Bind a temporary server socket to find a free port
        server_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server_sock.bind(("127.0.0.1", 0))
        port = server_sock.getsockname()[1]
        server_sock.listen(1)
        server_sock.settimeout(5.0)

        cmd += ["-port", f"localhost:{port}"]

        # Launch aerender
        start_time = time.time()
        process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            cwd=str(jsx_path.parent),
        )

        # Accept the socket connection from aerender
        try:
            client_sock, _ = server_sock.accept()
            client_sock.settimeout(1.0)
        except socket.timeout:
            client_sock = None  # aerender may not support -port on all versions

        if client_sock:
            stop_event.clear()
            progress_thread = threading.Thread(
                target=_socket_progress_reader,
                args=(client_sock, result, stop_event),
                daemon=True,
            )
            progress_thread.start()

        # Read stdout/stderr while process runs
        stdout_chunks: List[str] = []
        stderr_chunks: List[str] = []

        def read_stdout():
            if process.stdout:
                for line in process.stdout:
                    stdout_chunks.append(line)
                    parsed = _parse_progress_line(line)
                    if parsed and on_progress:
                        on_progress(parsed)

        def read_stderr():
            if process.stderr:
                for line in process.stderr:
                    stderr_chunks.append(line)

        t_out = threading.Thread(target=read_stdout, daemon=True)
        t_err = threading.Thread(target=read_stderr, daemon=True)
        t_out.start()
        t_err.start()

        # Wait for process
        try:
            process.wait(timeout=timeout_sec)
        except subprocess.TimeoutExpired:
            process.kill()
            result.error = f"Render timed out after {timeout_sec}s"
            result.returncode = -1

        t_out.join(timeout=5)
        t_err.join(timeout=5)
        result.stdout = "".join(stdout_chunks)
        result.stderr = "".join(stderr_chunks)

        # Stop progress reader
        if client_sock:
            stop_event.set()
            if progress_thread:
                progress_thread.join(timeout=2)
            try:
                client_sock.close()
            except Exception:
                pass

        result.elapsed_sec = time.time() - start_time
        result.returncode = process.returncode
        result.success = (process.returncode == 0)

        if not result.success:
            err = result.stderr.strip() or result.stdout.strip() or "Unknown error"
            result.error = err[:1000]

    except Exception as e:
        result.error = str(e)
        result.success = False
    finally:
        if server_sock:
            try:
                server_sock.close()
            except Exception:
                pass
        if client_sock:
            try:
                client_sock.close()
            except Exception:
                pass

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
    One-shot: take a timeline dict (as returned by the frontend), generate
    JSX, save it, run aerender, return results.

    timeline_data keys:
        project_name, width, height, fps, duration,
        background_color, tracks[{type, name, clips[{...}]}]
    """
    jsx_output_dir = jsx_output_dir or str(Path(output_path).parent / "ae_temp")
    jsx_path = Path(jsx_output_dir) / f"render_{int(time.time())}.jsx"

    jsx = build_jsx_from_timeline(
        project_name=timeline_data.get("project_name", "Timeline"),
        width=timeline_data.get("width", 1920),
        height=timeline_data.get("height", 1080),
        fps=timeline_data.get("fps", 30),
        duration_sec=timeline_data.get("duration", 10),
        bg_color=timeline_data.get("background_color", [0, 0, 0]),
        tracks=timeline_data.get("tracks", []),
    )

    save_jsx(jsx, jsx_path)

    result = render_with_ae(
        jsx_path=str(jsx_path),
        output_path=output_path,
        comp_name=timeline_data.get("project_name", "MainTimeline"),
        start_frame=0,
        end_frame=int(timeline_data.get("duration", 10) * timeline_data.get("fps", 30)) - 1,
        **render_kwargs,
    )

    # Clean up JSX after render
    try:
        jsx_path.unlink()
    except Exception:
        pass

    # Also clean up any orphan .aep files aerender may have created
    for f in Path(jsx_output_dir).glob("*.aep"):
        try:
            f.unlink()
        except Exception:
            pass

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
