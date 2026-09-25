#!/usr/bin/env python3
"""
Frame.io-Style Annotation System for Cosmic Nix
Based on com.adobe.frameio/jsx/AfterEffects.jsx (919 lines, production code)

Provides annotation drawing patterns (pen/line/rect/arrow) using AE's
mask + stroke effect system, plus XMP metadata storage for cross-app sync.

Can also generate annotation JSX directly (without running AE) for
use in the webapp's video review feature.

Deep-dive improvements (from AE 2026 AfterEffects.jsx v26.2):
- 16:9 aspect ratio compensation for portrait video (exactly matching Frame.io)
- Guide layer pattern (guideLayer=true, label=10, non-rendering)
- Metadata layer pattern (layer.comment = JSON, locked, label=10)
- ADBE Text Animator + ADBE Text Position 3D for animated comment text
- Opacity fade-in/hold/fade-out: setValueAtTime(t-1/fr, 0), t, t+1/fr
"""

import os
import json
from pathlib import Path
from typing import Optional, Dict, List, Any
from datetime import datetime

# ══════════════════════════════════════════════════════════════════════════════
# ANNOTATION DATA MODELS
# ══════════════════════════════════════════════════════════════════════════════

# Drawing tools supported (from Frame.io AfterEffects.jsx):
#   "pen"   — freeform bezier path (multiple vertices)
#   "line"  — straight line (2 points)
#   "rect"  — rectangle (1 corner + width/height)
#   "arrow" — arrow shape (1 point + width/height)
#
# Each tool → vertices array → mask → stroke effect

AnnotationDrawData = Dict[str, Any]
# {
#   "tool": "pen"|"line"|"rect"|"arrow",
#   "color": [r, g, b],          # normalized 0-1
#   "xs": [x1, x2, ...],        # normalized 0-1 (for pen)
#   "ys": [y1, y2, ...],        # normalized 0-1 (for pen)
#   "x1": x, "y1": y,           # for line/rect/arrow
#   "x2": x, "y2": y,           # for line
#   "ix": x, "iy": y,           # for rect/arrow (top-left)
#   "x": x, "y": y,             # for rect/arrow (bottom-right)
#   "w": w, "h": h,             # for rect/arrow
# }

AnnotationMarker = Dict[str, Any]
# {
#   "time": 1.5,                # seconds in comp
#   "text": "Comment text",
#   "user": "username",
#   "created_at": "ISO timestamp",
#   "annotations": {            # drawing data (optional)
#       "draw_data": [draw_data_1, draw_data_2, ...]
#   }
# }

AnnotationLayerData = Dict[str, Any]
# {
#   "comp_id": 123,
#   "file_ref_id": "abc123",
#   "offset": 0.0,
#   "sync": 1,
#   "uploaded": 0,
#   "markers": [marker_1, marker_2, ...],
# }


# ══════════════════════════════════════════════════════════════════════════════
# ANNOTATION JSX GENERATOR
# ══════════════════════════════════════════════════════════════════════════════
#
# Generates ExtendScript that creates Frame.io-style annotations on a comp layer.
# Based on fio_add_comments_to_item() from AfterEffects.jsx.
#
# Pattern per annotation:
#   1. Create mask: layer.Masks.addProperty("Mask")
#   2. Set maskShape.vertices = computed vertices
#   3. Add Stroke effect: layer.property("Effects").addProperty("Stroke")
#   4. Set Stroke.Path, Stroke.Color, Stroke.Brush Hardness, Stroke.Brush Size
#   5. Animate Stroke.Opacity: 0 → 1 → 0 over 3 frames
#   6. For arrows: also add Fill effect
#
# ──────────────────────────────────────────────────────────────────────────────

# AE effect matchnames needed for annotations
ANNOTATION_EFFECTS = {
    "Stroke": "ADBE Stroke",
    "Fill": "ADBE Fill",
    "Mask": "ADBE Mask",  # This is a native property, not an effect
}


def _compute_vertices(draw_data: AnnotationDrawData, comp_width: float, comp_height: float) -> List[List[float]]:
    """
    Convert normalized drawing coordinates to comp-space pixel vertices.
    
    Frame.io assumes annotations are drawn on a 16:9 canvas.
    For portrait video (comp_width/comp_height <= 1), adjusts the draw area.
    
    Args:
        draw_data: The drawing tool data with normalized coords (0-1)
        comp_width: Composition width in pixels
        comp_height: Composition height in pixels
    
    Returns:
        List of [x, y] pixel coordinate pairs for mask vertices
    """
    is_portrait = (comp_width / comp_height) <= 1
    
    # Frame.io draws on 16:9 canvas, adjusts for portrait
    if is_portrait:
        draw_width = round(comp_height * 1.777778)  # 16:9 from height
        draw_height = comp_height
    else:
        draw_width = comp_width
        draw_height = round(comp_width / 1.777778)  # 16:9 from width
    
    offset_x = round((draw_width - comp_width) / 2)
    offset_y = round((draw_height - comp_height) / 2)
    
    vertices = []
    tool = draw_data.get("tool", "pen")
    
    if tool == "pen":
        # Freeform: use xs/ys arrays
        xs = draw_data.get("xs", [])
        ys = draw_data.get("ys", [])
        for i in range(len(xs)):
            x = xs[i] * draw_width - offset_x
            y = ys[i] * draw_height - offset_y
            vertices.append([round(x, 2), round(y, 2)])
    
    elif tool == "line":
        # Straight line: 2 points
        x1 = draw_data.get("x1", 0) * draw_width - offset_x
        y1 = draw_data.get("y1", 0) * draw_height - offset_y
        x2 = draw_data.get("x2", 0) * draw_width - offset_x
        y2 = draw_data.get("y2", 0) * draw_height - offset_y
        vertices = [[round(x1, 2), round(y1, 2)], [round(x2, 2), round(y2, 2)]]
    
    elif tool in ("rect", "arrow"):
        # Rectangle/Arrow: computed from corners
        ix = draw_data.get("ix", 0) * draw_width - offset_x
        iy = draw_data.get("iy", 0) * draw_height - offset_y
        x = draw_data.get("x", 0) * draw_width - offset_x
        y = draw_data.get("y", 0) * draw_height - offset_y
        w = draw_data.get("w", 0) * draw_width
        h = draw_data.get("h", 0) * draw_height
        
        # Determine corners based on rect/arrow geometry
        if tool == "rect":
            if draw_data.get("ix") == draw_data.get("x") and draw_data.get("iy") != draw_data.get("y"):
                # Same X, different Y → vertical rect
                vertices = [
                    [round(ix, 2), round(iy, 2)],
                    [round(ix + w, 2), round(iy, 2)],
                    [round(ix + w, 2), round(iy + h, 2)],
                    [round(ix, 2), round(iy + h, 2)],
                ]
            elif draw_data.get("ix") != draw_data.get("x") and draw_data.get("iy") == draw_data.get("y"):
                # Same Y, different X → horizontal rect
                vertices = [
                    [round(ix, 2), round(iy, 2)],
                    [round(ix + w, 2), round(iy, 2)],
                    [round(ix + w, 2), round(iy + h, 2)],
                    [round(ix, 2), round(iy + h, 2)],
                ]
            elif draw_data.get("ix") == draw_data.get("x") and draw_data.get("iy") == draw_data.get("y"):
                # Same point → expand to w×h
                vertices = [
                    [round(ix, 2), round(iy, 2)],
                    [round(ix + w, 2), round(iy, 2)],
                    [round(ix + w, 2), round(iy + h, 2)],
                    [round(ix, 2), round(iy + h, 2)],
                ]
            else:
                # General case
                vertices = [
                    [round(ix, 2), round(iy, 2)],
                    [round(x, 2), round(iy, 2)],
                    [round(x, 2), round(y, 2)],
                    [round(ix, 2), round(y, 2)],
                ]
        else:
            # Arrow: more complex shape with arrowhead
            w_abs = abs(w)
            h_abs = abs(h)
            if w_abs * h_abs > 0:
                vertices = [
                    [round(ix, 2), round(iy, 2)],
                    [round(ix + (0.85 * w) - (0.05 * abs(h) * 0.5625), 2),
                     round(iy + (0.85 * h) + (0.05 * abs(w)), 2)],
                    [round(ix + (0.85 * w) - (0.15 * abs(h) * 0.5625), 2),
                     round(iy + (0.85 * h) + (0.15 * abs(w)), 2)],
                    [round(ix + w, 2), round(iy + h, 2)],
                    [round(ix + (0.85 * w) + (0.15 * abs(h) * 0.5625), 2),
                     round(iy + (0.85 * h) - (0.15 * abs(w)), 2)],
                    [round(ix + (0.85 * w) + (0.05 * abs(h) * 0.5625), 2),
                     round(iy + (0.85 * h) - (0.05 * abs(w)), 2)],
                ]
            else:
                vertices = [
                    [round(ix, 2), round(iy, 2)],
                    [round(ix + (0.85 * w) - (0.05 * abs(h) * 0.5625), 2),
                     round(iy + (0.85 * h) - (0.05 * abs(w)), 2)],
                    [round(ix + (0.85 * w) - (0.15 * abs(h) * 0.5625), 2),
                     round(iy + (0.85 * h) - (0.15 * abs(w)), 2)],
                    [round(ix + w, 2), round(iy + h, 2)],
                    [round(ix + (0.85 * w) + (0.15 * abs(h) * 0.5625), 2),
                     round(iy + (0.85 * h) + (0.15 * abs(w)), 2)],
                    [round(ix + (0.85 * w) + (0.05 * abs(h) * 0.5625), 2),
                     round(iy + (0.85 * h) + (0.05 * abs(w)), 2)],
                ]
    
    return vertices


def _annotation_layer_base_jsx(
    comp_width: float,
    comp_height: float,
    comp_frame_rate: float,
    comment_text: str = "",
) -> str:
    """
    Generate JSX for creating the base Frame.io annotation text layer.
    
    Based on fio_add_frameio_layer() from AfterEffects.jsx.
    Creates a text layer with ADBE Text Animator positioned at bottom of comp.
    
    Args:
        comp_width: Composition width
        comp_height: Composition height
        comp_frame_rate: Frames per second
        comment_text: Initial comment text (JSON stored in layer.comment)
    
    Returns:
        JSX string that creates the annotation layer
    """
    font_size = 28 if comp_width >= 720 and comp_width <= 3000 else (22 if comp_width < 720 else 30)
    
    return f"""
    // Create Frame.io annotation base layer
    var fio_layer = comp.layers.addText("");
    var source_text = fio_layer.property("Source Text").value;
    var animator = fio_layer.property("Text").property("Animators").addProperty("ADBE Text Animator");
    fio_layer.name = "Frame.io {{comment}}";
    fio_layer.moveToBeginning();
    fio_layer.comment = "{{comment_json}}";
    fio_layer.guideLayer = true;      // Don't render in output
    fio_layer.enabled = true;
    fio_layer.label = 10;
    animator.name = "Frame Animator";
    animator.property("Properties").addProperty("ADBE Text Position 3D")
        .setValueAtTime(0, [comp.width/2, comp.height, 0]);

    // Text style
    source_text.justification = ParagraphJustification.CENTER_JUSTIFY;
    source_text.fontSize = {font_size};
    source_text.fillColor = [1, 1, 1];
    source_text.strokeColor = [0, 0, 0];
    source_text.applyStroke = true;
    source_text.strokeOverFill = false;
    source_text.strokeWidth = 2;
    source_text.text = "";
    fio_layer.property("Source Text").setValue(source_text);

    var final_layer = fio_layer.duplicate();
    final_layer.name = "Frame.io ";
    fio_layer.remove();
    var fio_comment_layer = final_layer;
    fio_comment_layer.property("Position").setValue([0, 0, 0]);
"""


def generate_annotation_jsx(
    comp_name: str,
    comp_width: float,
    comp_height: float,
    comp_frame_rate: float,
    markers: List[AnnotationMarker],
    layer_name: str = "Frame.io ",
) -> str:
    """
    Generate complete ExtendScript that creates all annotations on a comp.
    
    Based on fio_add_comments_to_item() from AfterEffects.jsx (lines 180-352).
    
    Args:
        comp_name: Name of the composition
        comp_width: Composition width in pixels
        comp_height: Composition height in pixels
        comp_frame_rate: Frames per second
        markers: List of annotation markers with time, text, drawings
        layer_name: Name for the annotation layer
    
    Returns:
        JSX source string that creates all annotation layers, masks, and strokes
    """
    jsx = f"""
// ═══════════════════════════════════════════════════════════════════════════════
// Frame.io-Style Annotations — Auto-generated by Cosmic Nix
// Comp: {comp_name}  |  {comp_width}×{comp_height}@{comp_frame_rate}fps
// Generated: {datetime.now().isoformat()}
// ═══════════════════════════════════════════════════════════════════════════════

(function() {{
    "use strict";

    var comp = app.project.activeItem;
    if (!(comp instanceof CompItem)) {{ $.writeln("No active comp."); return; }};

    var comp_width = comp.width;
    var comp_height = comp.height;
    var comp_frameRate = comp.frameRate;
    var compFrameRate = comp_frame_rate;
    var _cfr = comp_frame_rate;
    var total_annotations = 0;

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // Create the base Frame.io annotation layer
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{_annotation_layer_base_jsx(comp_width, comp_height, comp_frame_rate, json.dumps({"markers": markers}))}
"""
    
    # Process each marker
    total_annotations_py = 0  # Python-side counter for final summary message
    for i, marker in enumerate(markers):
        marker_time = marker.get("time", 0.0)
        marker_text = marker.get("text", "")
        marker_user = marker.get("user", "")
        marker_date = marker.get("created_at", "")
        annotations = marker.get("annotations", {})
        draw_data_list = annotations.get("draw_data", []) if annotations else []
        
        # Compute time in comp frames
        marker_time_frames = round(marker_time * comp_frame_rate) / comp_frame_rate
        
        # Words per line for text wrapping
        words_per_line = round(comp_width / 100)
        
        # Build comment text
        comment_parts = []
        if marker_user:
            comment_parts.append(marker_user)
        if marker_date:
            comment_parts.append(marker_date)
        if marker_text:
            # Simple word-wrap
            words = marker_text.split(" ")
            lines = []
            current_line = []
            for word in words:
                if len(" ".join(current_line + [word])) > words_per_line:
                    lines.append(" ".join(current_line))
                    current_line = [word]
                else:
                    current_line.append(word)
            if current_line:
                lines.append(" ".join(current_line))
            comment_parts.extend(lines)
        
        comment_text = "\n".join(comment_parts) if comment_parts else ""
        
        # Animate text position (bottom of screen, stacked per comment lines)
        comment_lines = comment_text.count("\n") + 1 if comment_text else 1
        text_y = comp_height - (30 * comment_lines) - 50

        # Pre-compute time offsets for smooth fade in/out (comp-side)
        _m2 = marker_time_frames - 1/comp_frame_rate
        _p2 = marker_time_frames + 1/comp_frame_rate
        _minus = _m2
        _plus = _p2
        
        # Set text animator position keyframes
        jsx += f"""
    // Marker {i+1}: time={marker_time_frames:.4f}s, text lines={comment_lines}
    fio_comment_layer.property("Text").property("Animators")
        .property("Frame Animator").property("Properties")
        .property("ADBE Text Position 3D")
        .setValueAtTime({_minus:.4f}, [comp.width/2, {text_y}, 0]);
    fio_comment_layer.property("Text").property("Animators")
        .property("Frame Animator").property("Properties")
        .property("ADBE Text Position 3D")
        .setValueAtTime({marker_time_frames:.4f}, [comp.width/2, {text_y}, 0]);
    fio_comment_layer.property("Text").property("Animators")
        .property("Frame Animator").property("Properties")
        .property("ADBE Text Position 3D")
        .setValueAtTime({_plus:.4f}, [comp.width/2, {text_y}, 0]);

    // Set comment text
    fio_comment_layer.property("Source Text")
        .setValueAtTime({_m2:.4f}, "");
    fio_comment_layer.property("Source Text")
        .setValueAtTime({marker_time_frames:.4f}, {json.dumps(comment_text)});
    fio_comment_layer.property("Source Text")
        .setValueAtTime({_p2:.4f}, "");

    // Marker on layer
    var marker_value_{i} = new MarkerValue("");
    fio_comment_layer.property("Marker")
        .setValueAtTime({marker_time_frames:.4f}, marker_value_{i});
"""
        
        # Draw annotations (masks + strokes)
        if draw_data_list:
            for j, draw_data in enumerate(draw_data_list):
                tool = draw_data.get("tool", "pen")
                color = draw_data.get("color", [1, 1, 1])
                color_js = f"[{color[0]}, {color[1]}, {color[2]}]"
                
                # Compute vertices
                vertices = _compute_vertices(draw_data, comp_width, comp_height)
                vertices_js = json.dumps(vertices)
                
                # Is closed shape?
                closed = tool in ("rect", "arrow")
                
                jsx += f"""
    // Drawing {j+1}: tool={tool}
    var newMask_{i}_{j} = fio_comment_layer.Masks.addProperty("Mask");
    var myMaskShape_{i}_{j} = newMask_{i}_{j}.property("maskShape");
    var myShape_{i}_{j} = myMaskShape_{i}_{j}.value;
    myShape_{i}_{j}.closed = {str(closed).lower()};
    newMask_{i}_{j}.inverted = true;
    newMask_{i}_{j}.name = " annotation_{i}_{j} ";
    newMask_{i}_{j}.color = {color_js};

    // Set mask vertices
    myShape_{i}_{j}.vertices = {vertices_js};
    myMaskShape_{i}_{j}.setValue(myShape_{i}_{j});

    // Add Stroke effect
    var myStroke_{i}_{j} = fio_comment_layer.property("Effects")
        .addProperty("ADBE Stroke");
    myStroke_{i}_{j}.property("Path").setValue(total_annotations);
    myStroke_{i}_{j}.property("Color").setValue({color_js});
    myStroke_{i}_{j}.property("Brush Hardness").setValue(0.94);
    myStroke_{i}_{j}.property("Brush Size").setValue(5.0);
    myStroke_{i}_{j}.property("Paint Style").setValue(1);  // Paint on transparent
    myStroke_{i}_{j}.property("Opacity")
        .setValueAtTime({_m2:.4f}, 0);
    myStroke_{i}_{j}.property("Opacity")
        .setValueAtTime({marker_time_frames:.4f}, 1);
    myStroke_{i}_{j}.property("Opacity")
        .setValueAtTime({_p2:.4f}, 0);
    myStroke_{i}_{j}.name = " stroke_{i}_{j} ";

"""
                # For arrows, add Fill effect
                if tool == "arrow":
                    jsx += f"""
    // Arrow fill
    var myFill_{i}_{j} = fio_comment_layer.property("Effects")
        .addProperty("ADBE Fill");
    myFill_{i}_{j}.property("Fill Mask").setValue(total_annotations);
    myFill_{i}_{j}.property("Color").setValue({color_js});
    myFill_{i}_{j}.property("Opacity")
        .setValueAtTime({_m2:.4f}, 0);
    myFill_{i}_{j}.property("Opacity")
        .setValueAtTime({marker_time_frames:.4f}, 1);
    myFill_{i}_{j}.property("Opacity")
        .setValueAtTime({_p2:.4f}, 0);
    myFill_{i}_{j}.name = " fill_{i}_{j} ";

"""
                
                total_annotations_py += 1
                jsx += "    total_annotations++;\n"
        
        jsx += "\n"
    
    # Clean up: duplicate final layer, remove temp
    jsx += f"""
    // Finalize: duplicate and clean up
    var final_annotation_layer = fio_comment_layer.duplicate();
    final_annotation_layer.name = "{layer_name}";
    fio_comment_layer.remove();

    $.writeln("Annotations created: " + {total_annotations_py} + " drawings across " + markers.length + " markers");
}})();
// EOF
"""
    return jsx


# ══════════════════════════════════════════════════════════════════════════════
# XMP METADATA HELPERS (Python equivalents of Frame.io's XMP patterns)
# ══════════════════════════════════════════════════════════════════════════════
#
# Frame.io stores annotation data in AE's XMP packet using these patterns:
#
#   ExternalObject.AdobeXMPScript = new ExternalObject('lib:AdobeXMPScript');
#   var xmp = new XMPMeta(app.project.xmpPacket);
#   var schemaNS = XMPMeta.getNamespaceURI("xmp");
#   xmp.setProperty(schemaNS, "xmp:FileRefs", JSON.stringify(metadata));
#   app.project.xmpPacket = xmp.serialize();
#
# In our Python/webapp context, we store annotation data as JSON files
# alongside project files, with the same structure Frame.io uses.
#
# ──────────────────────────────────────────────────────────────────────────────

def build_annotation_metadata(
    file_ref_id: str,
    comp_name: str,
    comp_id: int,
    markers: List[AnnotationMarker],
    offset: float = 0.0,
    sync: int = 1,
    uploaded: int = 0,
) -> Dict[str, Any]:
    """
    Build annotation metadata in Frame.io's XMP-compatible format.
    
    Structure matches fio_create_metadata_object() from AfterEffects.jsx:
    {
        "file_ref_id": "...",
        "name": "...",
        "seq_id": "...",
        "versions": "...",
        "sync": "...",
        "offset": "...",
        "uploaded": "..."
    }
    """
    return {
        "file_ref_id": file_ref_id,
        "name": comp_name,
        "seq_id": str(comp_id),
        "versions": file_ref_id,
        "sync": str(sync),
        "offset": str(offset),
        "uploaded": str(uploaded),
        "markers": markers,
        "generated_at": datetime.now().isoformat(),
    }


def annotation_to_xmp_json(metadata: Dict[str, Any]) -> str:
    """
    Serialize annotation metadata to JSON string for storage in XMP packet
    or as a sidecar JSON file.
    
    Frame.io stores this as: xmp_packet.setProperty(schemaNS, "xmp:FileRefs", json_str)
    """
    return json.dumps(metadata, ensure_ascii=False)


def load_annotation_metadata(json_path: str) -> Optional[Dict[str, Any]]:
    """Load annotation metadata from a JSON file (XMP sidecar or project annotation file)."""
    path = Path(json_path)
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


# ══════════════════════════════════════════════════════════════════════════════
# ANNOTATION FILE STORAGE (for webapp — stores as JSON alongside project data)
# ══════════════════════════════════════════════════════════════════════════════

def save_annotations(
    project_id: int,
    annotations: List[AnnotationMarker],
    output_dir: str,
) -> str:
    """
    Save annotation markers as a JSON file for the project.
    
    In the webapp context, this stores annotations as a sidecar file
    that can be loaded by the frontend for display on the video review player.
    
    File naming: annotations_p{project_id}.json
    """
    output_path = Path(output_dir) / f"annotations_p{project_id}.json"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    
    data = {
        "project_id": project_id,
        "annotations": annotations,
        "saved_at": datetime.now().isoformat(),
        "version": "1.0",
    }
    output_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return str(output_path)


def load_annotations(project_id: int, annotations_dir: str) -> Optional[Dict]:
    """Load annotation markers from the project's annotation JSON file."""
    path = Path(annotations_dir) / f"annotations_p{project_id}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


# ══════════════════════════════════════════════════════════════════════════════
# HELPER: Convert frontend annotation format to AE JSX format
# ══════════════════════════════════════════════════════════════════════════════

def frontend_annotation_to_ae_marker(
    frontend_marker: Dict[str, Any],
    comp_frame_rate: float,
) -> AnnotationMarker:
    """
    Convert a frontend annotation object to AE-compatible marker format.
    
    Frontend format (from the webapp's review player):
    {
        "time": 1.5,           # seconds
        "text": "Comment",
        "user": "username",
        "drawings": [          # array of drawing objects
            {
                "type": "pen"|"line"|"rect"|"arrow",
                "color": "#RRGGBB" or [r,g,b],
                ... coordinates in normalized 0-1 or pixel space
            }
        ]
    }
    
    AE/Frame.io format:
    {
        "time": 1.5,
        "text": "Comment",
        "user": "username",
        "created_at": "ISO timestamp",
        "annotations": {
            "draw_data": [
                {
                    "tool": "pen"|"line"|"rect"|"arrow",
                    "color": [r, g, b],  # normalized 0-1
                    ... coordinates
                }
            ]
        }
    }
    """
    # Convert hex color to normalized RGB if needed
    color = frontend_marker.get("color")
    if isinstance(color, str) and color.startswith("#"):
        hex_color = color.lstrip("#")
        r = int(hex_color[0:2], 16) / 255.0
        g = int(hex_color[2:4], 16) / 255.0
        b = int(hex_color[4:6], 16) / 255.0
        color = [r, g, b]
    
    # Convert drawings to AE draw_data format
    draw_data_list = []
    for drawing in frontend_marker.get("drawings", []):
        tool = drawing.get("type", "pen")
        draw_data = {"tool": tool, "color": color or [1, 1, 1]}
        
        if tool == "pen":
            draw_data["xs"] = drawing.get("xs", [])
            draw_data["ys"] = drawing.get("ys", [])
        elif tool == "line":
            draw_data["x1"] = drawing.get("x1", 0)
            draw_data["y1"] = drawing.get("y1", 0)
            draw_data["x2"] = drawing.get("x2", 0)
            draw_data["y2"] = drawing.get("y2", 0)
        elif tool in ("rect", "arrow"):
            draw_data["ix"] = drawing.get("ix", drawing.get("x", 0))
            draw_data["iy"] = drawing.get("iy", drawing.get("y", 0))
            draw_data["x"] = drawing.get("x", draw_data["ix"])
            draw_data["y"] = drawing.get("y", draw_data["iy"])
            draw_data["w"] = drawing.get("w", 0)
            draw_data["h"] = drawing.get("h", 0)
        
        draw_data_list.append(draw_data)
    
    return {
        "time": frontend_marker.get("time", 0.0),
        "text": frontend_marker.get("text", ""),
        "user": frontend_marker.get("user", ""),
        "created_at": frontend_marker.get("created_at", datetime.now().isoformat()),
        "annotations": {"draw_data": draw_data_list} if draw_data_list else {},
    }


if __name__ == "__main__":
    # Self-test: generate annotation JSX
    test_markers = [
        {
            "time": 1.5,
            "text": "Scene start — check lighting",
            "user": "reviewer",
            "created_at": datetime.now().isoformat(),
            "annotations": {
                "draw_data": [
                    {
                        "tool": "rect",
                        "color": [1.0, 0.3, 0.3],  # red
                        "ix": 0.1, "iy": 0.1,
                        "x": 0.5, "y": 0.4,
                        "w": 0.4, "h": 0.3,
                    }
                ]
            }
        },
        {
            "time": 3.0,
            "text": "Audio sync issue here",
            "user": "editor",
            "created_at": datetime.now().isoformat(),
            "annotations": {
                "draw_data": [
                    {
                        "tool": "arrow",
                        "color": [0.2, 0.6, 1.0],  # blue
                        "ix": 0.3, "iy": 0.5,
                        "x": 0.7, "y": 0.3,
                        "w": 0.4, "h": -0.2,
                    }
                ]
            }
        }
    ]
    
    jsx = generate_annotation_jsx(
        comp_name="TestComp",
        comp_width=1920,
        comp_height=1080,
        comp_frame_rate=30,
        markers=test_markers,
    )
    
    print(f"Generated annotation JSX: {len(jsx)} chars")
    print(jsx[:800])
    print("...")
    print("Annotation JSX generation OK.")
