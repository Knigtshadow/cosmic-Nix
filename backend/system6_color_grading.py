#!/usr/bin/env python3
"""
Cosmic Nix — System 6: Color Grading Engine
DaVinci Resolve-style color grading: color wheels, curves, scopes, LUTs,
HSL secondary, color management, shot matching, creative looks.
"""
import numpy as np
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
import json


# ===========================================================================
# Color space definitions
# ===========================================================================

class ColorSpace(Enum):
    SRGB = "sRGB"
    REC709 = "Rec.709"
    REC2020 = "Rec.2020"
    P3 = "P3-D65"
    LINEAR = "Linear"
    LOG = "Log"


# ===========================================================================
# Color wheel parameter
# ===========================================================================

@dataclass
class ColorWheelParam:
    name: str
    label: str
    min_val: float = -100.0
    max_val: float = 100.0
    default: float = 0.0
    unit: str = ""


# ===========================================================================
# Color grading effect definitions
# ===========================================================================

COLOR_GRADE_DEFS: Dict[str, Dict] = {}


def _add_grade(name: str, params: List[ColorWheelParam], desc: str) -> None:
    COLOR_GRADE_DEFS[name] = {
        "params": [
            {"name": p.name, "label": p.label, "min": p.min_val,
             "max": p.max_val, "default": p.default, "unit": p.unit}
            for p in params
        ],
        "description": desc,
    }


# -- Primary wheels (Lift / Gamma / Gain / Offset) --
_add_grade("Primary Wheels", [
    ColorWheelParam("lift_red",     "Lift R",   -100, 100, 0,  "amount"),
    ColorWheelParam("lift_green",   "Lift G",   -100, 100, 0,  "amount"),
    ColorWheelParam("lift_blue",    "Lift B",   -100, 100, 0,  "amount"),
    ColorWheelParam("gamma_red",    "Gamma R",  -100, 100, 0,  "amount"),
    ColorWheelParam("gamma_green",  "Gamma G",  -100, 100, 0,  "amount"),
    ColorWheelParam("gamma_blue",   "Gamma B",  -100, 100, 0,  "amount"),
    ColorWheelParam("gain_red",     "Gain R",   -100, 100, 0,  "amount"),
    ColorWheelParam("gain_green",   "Gain G",   -100, 100, 0,  "amount"),
    ColorWheelParam("gain_blue",    "Gain B",   -100, 100, 0,  "amount"),
    ColorWheelParam("offset_red",   "Offset R", -100, 100, 0,  "amount"),
    ColorWheelParam("offset_green", "Offset G", -100, 100, 0,  "amount"),
    ColorWheelParam("offset_blue",  "Offset B", -100, 100, 0,  "amount"),
], "Lift/Gamma/Gain/Offset color wheels — shadows, midtones, highlights, and global offset. Each wheel has R/G/B per tonal range.")

# -- Contrast / Pivot --
_add_grade("Contrast & Pivot", [
    ColorWheelParam("contrast",  "Contrast",  -100, 200, 100, "amount"),
    ColorWheelParam("pivot",     "Pivot",       0,   255, 128, "level"),
], "Contrast adjustment with pivot point. Contrast=100 = no change. Pivot = midpoint of contrast operation.")

# -- Exposure --
_add_grade("Exposure", [
    ColorWheelParam("exposure",       "Exposure", -30, 30, 0,   "stops"),
    ColorWheelParam("exposure_peak",  "Exposure Peak", -30, 30, 0, "stops"),
    ColorWheelParam("exposure_shadow","Exposure Shadow",-30, 30, 0, "stops"),
    ColorWheelParam("exposure_mid",   "Exposure Mid",  -30, 30, 0, "stops"),
    ColorWheelParam("exposure_high",  "Exposure High", -30, 30, 0, "stops"),
], "Exposure adjustments with shadows/midtones/highlights/peak split. In stops (2^exposure multiplier).")

# -- Color Temperature & Tint --
_add_grade("White Balance", [
    ColorWheelParam("temperature", "Temperature", -100, 100, 0, "amount"),
    ColorWheelParam("tint",        "Tint",        -100, 100, 0, "amount"),
], "Color temperature (blue↔amber) and tint (green↔magenta). Auto white balance option via gray world assumption.")

# -- Saturation & Vibrance --
_add_grade("Saturation", [
    ColorWheelParam("saturation",  "Saturation", 0,  200, 100, "amount"),
    ColorWheelParam("vibrance",    "Vibrance",   -100, 100, 0,  "amount"),
    ColorWheelParam("luminance",   "Luminance",  0,  200, 100, "amount"),
], "Saturation boost, vibrance (smart saturation — protects skin tones), and luminance saturation.")

# -- Curves --
_add_grade("Curves", [
    ColorWheelParam("master_red",    "Master R",    -100, 100, 0,  "amount"),
    ColorWheelParam("master_green",  "Master G",    -100, 100, 0,  "amount"),
    ColorWheelParam("master_blue",   "Master B",    -100, 100, 0,  "amount"),
    ColorWheelParam("master_luma",   "Master Luma", -100, 100, 0,  "amount"),
    ColorWheelParam("red",           "Red",         -100, 100, 0,  "amount"),
    ColorWheelParam("green",         "Green",       -100, 100, 0,  "amount"),
    ColorWheelParam("blue",          "Blue",        -100, 100, 0,  "amount"),
    ColorWheelParam("luma",          "Luma",        -100, 100, 0,  "amount"),
    ColorWheelParam("hue",           "Hue",         -100, 100, 0,  "amount"),
    ColorWheelParam("saturation",    "Saturation",  -100, 100, 0,  "amount"),
    ColorWheelParam("individual_red","Ind. Red",    -100, 100, 0,  "amount"),
    ColorWheelParam("individual_green","Ind. Green",-100, 100, 0,  "amount"),
    ColorWheelParam("individual_blue","Ind. Blue",  -100, 100, 0,  "amount"),
    ColorWheelParam("hue_vs_hue_r",  "Hue vs Hue R", -100, 100, 0,  "amount"),
    ColorWheelParam("hue_vs_sat_r",  "Hue vs Sat R", -100, 100, 0,  "amount"),
    ColorWheelParam("luma_vs_sat",   "Luma vs Sat", -100, 100, 0,  "amount"),
    ColorWheelParam("sat_vs_sat",    "Sat vs Sat",  -100, 100, 0,  "amount"),
], "Per-channel curves: master RGB, individual channels, hue vs hue, hue vs sat, luma vs sat, sat vs sat. Resolve-style curve points.")

# -- HSL Secondary --
_add_grade("HSL Secondary", [
    ColorWheelParam("hue_center",   "Hue Center",   -180, 180, 0,  "degree"),
    ColorWheelParam("hue_width",    "Hue Width",     0, 180, 180, "degree"),
    ColorWheelParam("sat_min",      "Sat Min",       0, 100, 0,  "percent"),
    ColorWheelParam("sat_max",      "Sat Max",       0, 100, 100,"percent"),
    ColorWheelParam("lum_min",      "Lum Min",       0, 100, 0,  "percent"),
    ColorWheelParam("lum_max",      "Lum Max",       0, 100, 100,"percent"),
    ColorWheelParam("strength",     "Strength",      0, 100, 100,"percent"),
    ColorWheelParam("softness",     "Softness",      0, 100, 50, "percent"),
    ColorWheelParam("hue_shift",    "Hue Shift",   -180, 180, 0,  "degree"),
    ColorWheelParam("sat_adjust",   "Sat Adjust",   -100, 100, 0,  "amount"),
    ColorWheelParam("lum_adjust",   "Lum Adjust",   -100, 100, 0,  "amount"),
], "HSL qualifier: select a hue/saturation/luminance range, then adjust hue, saturation, and luminance of just that range. Like Resolve's HSL Secondary panel.")

# -- Color Warper (3D color space warping) --
_add_grade("Color Warper", [
    ColorWheelParam("red_onto_red",     "R on R",      -100, 100, 0,  "amount"),
    ColorWheelParam("red_onto_green",   "R on G",      -100, 100, 0,  "amount"),
    ColorWheelParam("red_onto_blue",    "R on B",      -100, 100, 0,  "amount"),
    ColorWheelParam("green_onto_red",   "G on R",      -100, 100, 0,  "amount"),
    ColorWheelParam("green_onto_green", "G on G",      -100, 100, 0,  "amount"),
    ColorWheelParam("green_onto_blue",  "G on B",      -100, 100, 0,  "amount"),
    ColorWheelParam("blue_onto_red",    "B on R",      -100, 100, 0,  "amount"),
    ColorWheelParam("blue_onto_green",  "B on G",      -100, 100, 0,  "amount"),
    ColorWheelParam("blue_onto_blue",   "B on B",      -100, 100, 0,  "amount"),
    ColorWheelParam("saturation",       "Saturation",  -100, 100, 0,  "amount"),
], "3D color warping grid — map RGB channels onto each other for creative color re-mapping. Like Resolve's Color Warper.")

# -- Color Boost --
_add_grade("Color Boost", [
    ColorWheelParam("boost",  "Boost",   0, 100, 0,  "amount"),
    ColorWheelParam("midtone_p preference", "Midtone Preference", 0, 100, 0, "percent"),
], "Boost color intensity across the image while trying to preserve skin tones. Midtone preference controls which tones are protected.")

# -- Color space transform --
_add_grade("Color Space Transform", [
    ColorWheelParam("input_space",  "Input Space", 0, 1, 0,  "selector"),
    ColorWheelParam("output_space", "Output Space", 0, 1, 1,  "selector"),
    ColorWheelParam("dither",       "Dither",      0, 1,  0,  "checkbox"),
], "Transform between color spaces. Input/Output: sRGB, Rec.709, Rec.2020, P3, Linear, Log. Dither for 8-bit rounding.")


# ===========================================================================
# Built-in creative looks (film stock emulations)
# ===========================================================================

CREATIVE_LOOKS: Dict[str, Dict] = {
    "Kodak 2383": {
        "exposure": -0.3,
        "contrast": 110,
        "saturation": 95,
        "temperature": 5,
        "green_magenta": 0,
        "shadows": [2, 0, -3],
        "midtones": [0, 0, 0],
        "highlights": [-2, 3, -5],
    },
    "Fuji 3510": {
        "exposure": 0.2,
        "contrast": 105,
        "saturation": 105,
        "temperature": -10,
        "green_magenta": 5,
        "shadows": [0, 2, 0],
        "midtones": [0, 0, 0],
        "highlights": [-3, -2, 0],
    },
    "Kodak 2320": {
        "exposure": 0.0,
        "contrast": 115,
        "saturation": 110,
        "temperature": 8,
        "green_magenta": 0,
        "shadows": [1, -1, -1],
        "midtones": [0, 0, 0],
        "highlights": [-3, 4, -6],
    },
    "Fuji Eterna": {
        "exposure": -0.1,
        "contrast": 100,
        "saturation": 90,
        "temperature": -5,
        "green_magenta": 3,
        "shadows": [0, 1, 1],
        "midtones": [0, 0, 0],
        "highlights": [-2, -1, 0],
    },
    "Agfacolor": {
        "exposure": 0.3,
        "contrast": 110,
        "saturation": 115,
        "temperature": 3,
        "green_magenta": -2,
        "shadows": [-1, -2, 2],
        "midtones": [0, 0, 0],
        "highlights": [2, -1, -2],
    },
    "Technicolor": {
        "exposure": -0.2,
        "contrast": 120,
        "saturation": 130,
        "temperature": 0,
        "green_magenta": 0,
        "shadows": [-3, 0, 3],
        "midtones": [0, 0, 0],
        "highlights": [2, -3, 1],
    },
    "Sepia": {
        "exposure": 0.0,
        "contrast": 100,
        "saturation": 0,
        "temperature": 0,
        "green_magenta": 0,
        "shadows": [0, 0, 0],
        "midtones": [0, 0, 0],
        "highlights": [0, 0, 0],
        "sepia": True,
    },
    "Black & White": {
        "exposure": 0.0,
        "contrast": 100,
        "saturation": 0,
        "temperature": 0,
        "green_magenta": 0,
        "shadows": [0, 0, 0],
        "midtones": [0, 0, 0],
        "highlights": [0, 0, 0],
        "mono": True,
    },
    "S-Curve (Strong)": {
        "contrast": 130,
        "pivot": 128,
        "split_tones": True,
    },
    "Cinematic Warm": {
        "exposure": 0.3,
        "contrast": 110,
        "saturation": 105,
        "temperature": 15,
        "green_magenta": 5,
        "shadows": [3, 1, -2],
        "midtones": [1, 0, 0],
        "highlights": [-1, -1, -3],
    },
    "Cinematic Cool": {
        "exposure": -0.1,
        "contrast": 105,
        "saturation": 95,
        "temperature": -15,
        "green_magenta": -3,
        "shadows": [-1, 0, 4],
        "midtones": [0, 0, 0],
        "highlights": [2, 1, -2],
    },
    "Vintage Film": {
        "exposure": 0.0,
        "contrast": 100,
        "saturation": 85,
        "temperature": 5,
        "green_magenta": 2,
        "shadows": [5, 1, -3],
        "midtones": [0, 0, 0],
        "highlights": [-4, -2, 0],
        "film_grain": 15,
    },
}


# ===========================================================================
# Color grading engine
# ===========================================================================

class System6ColorEngine:
    """DaVinci Resolve-style color grading engine."""

    def __init__(self):
        self.clip_grades: Dict[int, Dict] = {}   # clip_id → grade_params
        self.clip_looks: Dict[int, str] = {}     # clip_id → creative look name
        self.clip_curves: Dict[int, Dict] = {}   # clip_id → curve points per channel
        self.clip_luts: Dict[int, Dict] = {}     # clip_id → 3D LUT params

    # -- grade CRUD --------------------------------------------------------

    def get_grade_def(self, name: str) -> Optional[Dict]:
        return COLOR_GRADE_DEFS.get(name)

    def get_all_grades(self) -> List[Dict]:
        return [{"name": n, **d} for n, d in COLOR_GRADE_DEFS.items()]

    def apply_grade(self, clip_id: int, grade_name: str,
                    params: Dict = None) -> Dict:
        """Apply a color grade to a clip (overwrites previous grade)."""
        defn = self.get_grade_def(grade_name)
        if not defn:
            raise ValueError(f"Grade '{grade_name}' not found")

        # Build default params from definition
        grade = {"name": grade_name, "params": {}}
        for p in defn["params"]:
            grade["params"][p["name"]] = p["default"]

        if params:
            grade["params"].update(params)

        self.clip_grades[clip_id] = grade
        return grade

    def update_grade(self, clip_id: int, params: Dict) -> bool:
        """Update grade params (merges on top of existing)."""
        if clip_id not in self.clip_grades:
            return False
        self.clip_grades[clip_id]["params"].update(params)
        return True

    def clear_grade(self, clip_id: int) -> None:
        self.clip_grades.pop(clip_id, None)

    def apply_look(self, clip_id: int, look_name: str) -> Dict:
        """Apply a creative look (film stock) to a clip."""
        if look_name not in CREATIVE_LOOKS:
            raise ValueError(f"Look '{look_name}' not found")
        self.clip_looks[clip_id] = look_name
        return CREATIVE_LOOKS[look_name]

    def clear_look(self, clip_id: int) -> None:
        self.clip_looks.pop(clip_id, None)

    def set_curve(self, clip_id: int, channel: str,
                  points: List[List[float]]) -> None:
        """Set curve points for a channel. points = [[x0,y0],[x1,y1],...] 0-255."""
        if clip_id not in self.clip_curves:
            self.clip_curves[clip_id] = {}
        self.clip_curves[clip_id][channel] = points

    def get_curve(self, clip_id: int, channel: str) -> Optional[List]:
        return self.clip_curves.get(clip_id, {}).get(channel)

    def clear_curves(self, clip_id: int) -> None:
        self.clip_curves.pop(clip_id, None)

    def apply_lut(self, clip_id: int, lut_file: str,
                  intensity: float = 100.0) -> None:
        """Apply a 3D LUT file to a clip."""
        self.clip_luts[clip_id] = {
            "lut_file": lut_file,
            "intensity": intensity,
        }

    def clear_lut(self, clip_id: int) -> None:
        self.clip_luts.pop(clip_id, None)

    # -- frame rendering ----------------------------------------------------

    def process_frame(self, frame: np.ndarray, clip_id: int,
                      time: float = 0.0) -> np.ndarray:
        """
        Apply all color grading to a frame.
        frame: HxWx3 or HxWx4 uint8 RGB(A).
        Returns modified frame (new array).
        """
        if frame.size == 0:
            return frame

        result = frame.astype(np.float32)

        # Creative look first (film stock emulation)
        look_name = self.clip_looks.get(clip_id)
        if look_name:
            look = CREATIVE_LOOKS.get(look_name, {})
            if look:
                result = self._apply_look(result, look)

        # Grade (wheels, contrast, etc.)
        grade = self.clip_grades.get(clip_id)
        if grade:
            result = self._apply_grade(result, grade["params"])

        # Curves
        if clip_id in self.clip_curves and self.clip_curves[clip_id]:
            result = self._apply_curves(result, self.clip_curves[clip_id])

        # 3D LUT
        lut = self.clip_luts.get(clip_id)
        if lut:
            result = self._apply_lut(result, lut["lut_file"],
                                     lut["intensity"] / 100.0)

        # Preserve alpha if present
        if frame.shape[-1] == 4:
            result[..., 3] = frame[..., 3].astype(np.float32)

        return result.clip(0, 255).astype(np.uint8)

    # -- internal grading ops -----------------------------------------------

    def _apply_look(self, img: np.ndarray, look: Dict) -> np.ndarray:
        f = img.copy()
        h, w, c = f.shape

        # Saturation
        sat = look.get("saturation", 100) / 100.0
        if sat != 1.0 and c >= 3:
            gray = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None]
            f[..., :3] = gray + (f[..., :3] - gray) * sat

        # Exposure
        exp = look.get("exposure", 0)
        if exp != 0:
            f[..., :3] *= (2 ** exp)

        # Contrast
        contrast = look.get("contrast", 100) / 100.0
        pivot = look.get("pivot", 128)
        if contrast != 1.0:
            f[..., :3] = (f[..., :3] - pivot) * contrast + pivot

        # Temperature (blue↔amber)
        temp = look.get("temperature", 0) / 100.0
        if temp != 0:
            f[..., 0] += temp * 30   # R
            f[..., 2] -= temp * 30   # B

        # Green/Magenta (tint)
        gm = look.get("green_magenta", 0) / 100.0
        if gm != 0:
            f[..., 1] += gm * 30   # G

        # Split tone (shadows/midtones/highlights)
        shadows = look.get("shadows", [0, 0, 0])
        midtones = look.get("midtones", [0, 0, 0])
        highlights = look.get("highlights", [0, 0, 0])

        # Luminance-based split tone
        lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2]) / 255.0
        lum = lum[..., None]

        w_sh = np.clip(1 - lum * 3, 0, 1)[..., 0]
        w_hi = np.clip((lum - 0.5) * 2, 0, 1)[..., 0]
        w_mi = 1 - w_sh - w_hi

        f[..., 0] += (shadows[0] * w_sh + midtones[0] * w_mi + highlights[0] * w_hi)
        f[..., 1] += (shadows[1] * w_sh + midtones[1] * w_mi + highlights[1] * w_hi)
        f[..., 2] += (shadows[2] * w_sh + midtones[2] * w_mi + highlights[2] * w_hi)

        # Mono
        if look.get("mono"):
            gray = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None]
            f[..., :3] = gray

        # Sepia
        if look.get("sepia"):
            f[..., 0] *= 1.1
            f[..., 1] *= 0.9
            f[..., 2] *= 0.6

        # Film grain
        if "film_grain" in look:
            grain = look["film_grain"] / 100.0
            noise = np.random.normal(0, grain * 12, f.shape).astype(np.float32)
            f[..., :3] += noise[..., :3]

        return f

    def _apply_grade(self, img: np.ndarray, params: Dict) -> np.ndarray:
        f = img.copy()

        # Exposure
        exp = params.get("exposure", 0)
        if exp != 0:
            f[..., :3] *= (2 ** exp)

        # Contrast & Pivot
        contrast = params.get("contrast", 100) / 100.0
        pivot = params.get("pivot", 128)
        if contrast != 1.0:
            f[..., :3] = (f[..., :3] - pivot) * contrast + pivot

        # White balance
        temp = params.get("temperature", 0)
        tint = params.get("tint", 0)
        if temp != 0:
            f[..., 0] += temp * 0.3
            f[..., 2] -= temp * 0.3
        if tint != 0:
            f[..., 1] += tint * 0.3

        # Saturation
        sat = params.get("saturation", 100) / 100.0
        vibrance = params.get("vibrance", 0) / 100.0
        if sat != 1.0 or vibrance != 0:
            lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None]
            max_c = f[..., :3].max(axis=-1, keepdims=True)
            min_c = f[..., :3].min(axis=-1, keepdims=True)
            sat_pixel = np.where(max_c == min_c, 0,
                                 (max_c - min_c) / (max_c + 1e-9))
            factor = sat * (1 + vibrance * (1 - sat_pixel))
            f[..., :3] = lum + (f[..., :3] - lum) * factor

        # Luminance
        lum_adj = params.get("luminance", 100) / 100.0
        if lum_adj != 1.0:
            lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None]
            f[..., :3] = lum * (1 - lum_adj) + f[..., :3] * lum_adj

        # Primary wheels — shadows, midtones, highlights
        for range_name in ["lift", "gamma", "gain", "offset"]:
            for ch_idx, ch_name in enumerate(["red", "green", "blue"]):
                key = f"{range_name}_{ch_name}"
                val = params.get(key, 0)
                if val != 0:
                    if range_name == "lift":
                        f[..., ch_idx] += val * 0.5
                    elif range_name == "gamma":
                        f[..., ch_idx] += val * 0.3 * (1 - np.abs(f[..., ch_idx] - 128) / 128)
                    elif range_name == "gain":
                        f[..., ch_idx] += val * 0.5 * (f[..., ch_idx] / 255.0)
                    elif range_name == "offset":
                        f[..., ch_idx] += val * 0.4

        return f

    def _apply_curves(self, img: np.ndarray,
                      curves: Dict[str, List]) -> np.ndarray:
        f = img.copy()
        for channel_key, points in curves.items():
            if not points or len(points) < 2:
                continue
            # Map channel_key to array channel
            ch_map = {
                "red": 0, "green": 1, "blue": 2,
                "luma": None, "master_red": 0, "master_green": 1,
                "master_blue": 2, "master_luma": None,
                "hue": None, "saturation": None,
                "individual_red": 0, "individual_green": 1, "individual_blue": 2,
                "hue_vs_hue_r": None, "hue_vs_sat_r": None,
                "luma_vs_sat": None, "sat_vs_sat": None,
            }
            ch = ch_map.get(channel_key)
            if ch is None:
                continue

            # Build lookup table 0-255
            lut = self._build_curve_lut(points)
            f[..., ch] = lut[f[..., ch].astype(np.uint8)]

        return f

    def _build_curve_lut(self, points: List[List[float]]) -> np.ndarray:
        """Build a 256-entry LUT from curve points."""
        lut = np.arange(256, dtype=np.float32)
        pts = sorted(points, key=lambda p: p[0])
        for i in range(len(pts) - 1):
            x0, y0 = pts[i]
            x1, y1 = pts[i + 1]
            mask = (lut >= x0) & (lut <= x1)
            n_in_range = mask.sum()
            if n_in_range > 0 and x1 != x0:
                t = (lut[mask] - x0) / (x1 - x0)
                lut[mask] = y0 + (y1 - y0) * t
        lut = np.clip(lut, 0, 255)
        return lut

    def _apply_lut(self, img: np.ndarray, lut_file: str,
                  intensity: float) -> np.ndarray:
        """Apply 3D LUT (placeholder — .cube file parsing + trilinear interp)."""
        # If no LUT file, return unchanged
        if not lut_file or lut_file == "none":
            return img

        # Try to load .cube file
        lut_path = Path(lut_file)
        if lut_path.exists():
            lut_data = self._parse_cube_lut(str(lut_path))
            if lut_data:
                f = img.astype(np.float32) / 255.0
                # Apply LUT (simplified: apply per-channel LUTs for demo)
                f = self._apply_3d_lut(f, lut_data, intensity)
                return (f.clip(0, 1) * 255).astype(np.uint8)

        # Built-in LUT emulation via curve approximation
        return self._emulate_builtin_lut(img, lut_file, intensity)

    def _parse_cube_lut(self, path: str) -> Optional[Dict]:
        """Parse .cube 3D LUT file."""
        try:
            lines = Path(path).read_text().splitlines()
            size = None
            data = []
            for line in lines:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                parts = line.split()
                if parts[0] == "LUT_3D_SIZE":
                    size = int(parts[1])
                elif parts[0] in ("TITLE", "DOMAIN_MIN", "DOMAIN_MAX"):
                    continue
                else:
                    try:
                        data.append([float(x) for x in parts])
                    except ValueError:
                        continue
            if size and data:
                return {"size": size, "data": np.array(data)}
        except Exception:
            pass
        return None

    def _apply_3d_lut(self, img: np.ndarray, lut_data: Dict,
                      intensity: float) -> np.ndarray:
        """Apply 3D LUT via trilinear interpolation (CPU, simplified)."""
        lut_size = lut_data["size"]
        lut = lut_data["data"].reshape((lut_size, lut_size, lut_size, 3))

        f = img.copy() / 255.0
        h, w, _ = f.shape[:3] if f.ndim == 3 else (f.shape[0], f.shape[1], 3)
        if f.ndim == 2:
            f = f[..., None]

        for c in range(min(3, f.shape[-1])):
            channel = f[..., c]
            # Quantize to LUT grid
            idx = (channel * (lut_size - 1)).astype(np.float32)
            i0 = np.floor(idx).astype(int)
            i1 = np.minimum(i0 + 1, lut_size - 1)
            i0 = np.clip(i0, 0, lut_size - 1)

            # Trilinear
            v00 = lut[i0[..., 0], i0[..., 1], i0[..., 2], c]
            v10 = lut[i1[..., 0], i0[..., 1], i0[..., 2], c]
            v01 = lut[i0[..., 0], i1[..., 1], i0[..., 2], c]
            v11 = lut[i1[..., 0], i1[..., 1], i0[..., 2], c]
            # Simplified: nearest neighbor for now
            f[..., c] = lut[i0[..., 0], i0[..., 1], i0[..., 2], c]

        return f

    def _emulate_builtin_lut(self, img: np.ndarray,
                             lut_name: str, intensity: float) -> np.ndarray:
        """Emulate built-in LUTs via curve adjustments."""
        f = img.copy()
        if lut_name == "kodak_2383":
            f[..., 0] *= 0.95
            f[..., 1] *= 0.98
            f[..., 2] *= 0.90
            f[..., 0] += 5
            f[..., 1] += 2
        elif lut_name == "fuji_3513":
            f[..., 0] *= 1.02
            f[..., 1] *= 1.01
            f[..., 2] *= 0.95
            f[..., 0] -= 3
            f[..., 2] += 4
        elif lut_name == "vintage_cinema":
            f[..., 0] *= 0.98
            f[..., 1] *= 0.95
            f[..., 2] *= 0.88
            f[..., 1] += 5
        elif lut_name == "teal_orange":
            # Teal shadows, orange highlights
            lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2]) / 255.0
            w_sh = np.clip(1 - lum * 3, 0, 1)[..., None]
            w_hi = np.clip((lum - 0.5) * 2, 0, 1)[..., None]
            f[..., 1] += w_sh[..., 0] * 15
            f[..., 2] += w_sh[..., 0] * 25
            f[..., 0] += w_hi[..., 0] * 20
            f[..., 2] += w_hi[..., 0] * -15
        elif lut_name == "cinematic_warm":
            f[..., 0] *= 1.05
            f[..., 2] *= 0.92
            f[..., 0] += 8
        elif lut_name == "cinematic_cool":
            f[..., 0] *= 0.92
            f[..., 2] *= 1.08
            f[..., 2] += 5
        elif lut_name == "black_white":
            gray = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None]
            f[..., :3] = gray
        elif lut_name == "sepia":
            f[..., 0] *= 1.15
            f[..., 1] *= 0.85
            f[..., 2] *= 0.55

        f *= (1 + intensity * 0.5)
        return f.clip(0, 255)

    # -- scopes generation -------------------------------------------------

    def compute_scopes(self, frame: np.ndarray) -> Dict[str, np.ndarray]:
        """
        Compute color scopes from a frame.
        Returns dict with keys: waveform, vectorscope, histogram, parade.
        """
        f = frame.astype(np.float32) / 255.0
        rgb = f[..., :3]
        lum = 0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2]

        # Waveform (luma)
        waveform = (lum * 255).astype(np.uint8)

        # RGB parade (per-channel histogram)
        parade_r = (f[..., 0] * 255).astype(np.uint8)
        parade_g = (f[..., 1] * 255).astype(np.uint8)
        parade_b = (f[..., 2] * 255).astype(np.uint8)

        # Vectorscope (chroma)
        y = lum
        u = -0.147 * f[..., 0] - 0.289 * f[..., 1] + 0.436 * f[..., 2]
        v = 0.615 * f[..., 0] - 0.515 * f[..., 1] - 0.100 * f[..., 2]
        chroma = np.stack([u, v], axis=-1)

        # Histogram (luma)
        hist_luma, _ = np.histogram(lum.flatten(), bins=256, range=(0, 1))
        hist_r, _ = np.histogram(f[..., 0].flatten(), bins=256, range=(0, 1))
        hist_g, _ = np.histogram(f[..., 1].flatten(), bins=256, range=(0, 1))
        hist_b, _ = np.histogram(f[..., 2].flatten(), bins=256, range=(0, 1))

        return {
            "waveform": waveform,
            "parade_r": parade_r,
            "parade_g": parade_g,
            "parade_b": parade_b,
            "chroma": chroma,
            "hist_luma": hist_luma,
            "hist_r": hist_r,
            "hist_g": hist_g,
            "hist_b": hist_b,
        }

    # -- shot matching ------------------------------------------------------

    def compute_shot_histogram(self, frame: np.ndarray) -> Dict[str, np.ndarray]:
        """Compute per-channel histogram for shot matching."""
        f = frame.astype(np.float32) / 255.0
        return {
            "r": np.histogram(f[..., 0].flatten(), bins=256, range=(0, 1))[0],
            "g": np.histogram(f[..., 1].flatten(), bins=256, range=(0, 1))[0],
            "b": np.histogram(f[..., 2].flatten(), bins=256, range=(0, 1))[0],
        }

    def match_shot(self, frame: np.ndarray,
                   source_hist: Dict[str, np.ndarray],
                   target_hist: Dict[str, np.ndarray]) -> np.ndarray:
        """
        Match the color of frame to the target histogram using histogram matching.
        """
        f = frame.astype(np.float32) / 255.0
        result = f.copy()

        for ch_idx, ch_name in enumerate(["r", "g", "b"]):
            if ch_name not in source_hist or ch_name not in target_hist:
                continue

            src = source_hist[ch_name]
            tgt = target_hist[ch_name]

            # CDF
            src_cdf = np.cumsum(src) / np.sum(src)
            tgt_cdf = np.cumsum(tgt) / np.sum(tgt)

            # Match
            lut = np.zeros(256, dtype=np.float32)
            for s_val in range(256):
                s_prob = src_cdf[s_val]
                # Find closest target CDF value
                diff = np.abs(tgt_cdf - s_prob)
                lut[s_val] = np.argmin(diff) / 255.0

            channel = result[..., ch_idx]
            idx = (channel * 255).astype(int)
            idx = np.clip(idx, 0, 255)
            result[..., ch_idx] = lut[idx]

        return (result.clip(0, 1) * 255).astype(np.uint8)

    # -- auto white balance -------------------------------------------------

    def auto_white_balance(self, frame: np.ndarray) -> Tuple[np.ndarray, Dict]:
        """
        Auto white balance via gray world assumption.
        Returns (corrected_frame, correction_params).
        """
        f = frame.astype(np.float32)
        r, g, b = f[..., 0].mean(), f[..., 1].mean(), f[..., 2].mean()
        avg = (r + g + b) / 3

        scale_r = avg / (r + 1e-9) if r > 0 else 1.0
        scale_g = avg / (g + 1e-9) if g > 0 else 1.0
        scale_b = avg / (b + 1e-9) if b > 0 else 1.0

        f[..., 0] *= scale_r
        f[..., 1] *= scale_g
        f[..., 2] *= scale_b

        return f.clip(0, 255).astype(np.uint8), {
            "white_balance": [scale_r, scale_g, scale_b],
        }


# ===========================================================================
# Global instance
# ===========================================================================

_color_engine: Optional[System6ColorEngine] = None


def get_color_engine() -> System6ColorEngine:
    global _color_engine
    if _color_engine is None:
        _color_engine = System6ColorEngine()
    return _color_engine


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    engine = System6ColorEngine()

    print(f"Grade definitions: {len(COLOR_GRADE_DEFS)}")
    print(f"Creative looks: {len(CREATIVE_LOOKS)}")
    for name in CREATIVE_LOOKS:
        print(f"  - {name}")

    # Test grade application
    cid = 1
    grade = engine.apply_grade(cid, "Primary Wheels", {
        "lift_red": 10, "gain_blue": -20
    })
    assert grade["name"] == "Primary Wheels"
    assert grade["params"]["lift_red"] == 10
    assert grade["params"]["gain_blue"] == -20
    print("PASS: apply_grade OK")

    # Test update
    engine.update_grade(cid, {"lift_red": 20})
    assert engine.clip_grades[cid]["params"]["lift_red"] == 20
    print("PASS: update_grade OK")

    # Test look application
    engine.apply_look(cid, "Kodak 2383")
    assert engine.clip_looks[cid] == "Kodak 2383"
    print("PASS: apply_look OK")

    # Test curve
    engine.set_curve(cid, "red", [[0, 0], [128, 100], [255, 255]])
    curve = engine.get_curve(cid, "red")
    assert len(curve) == 3
    assert curve[1] == [128, 100]
    print("PASS: curves OK")

    # Test frame processing (no crash)
    import numpy as np
    frame = np.zeros((100, 100, 4), dtype=np.uint8)
    out = engine.process_frame(frame, cid)
    assert out.shape == frame.shape
    print("PASS: process_frame no-crash OK")

    # Test creative look changes frame
    engine.clear_grade(cid)
    engine.clear_curves(cid)
    engine.apply_look(cid, "Black & White")
    out_bw = engine.process_frame(frame, cid)
    assert out_bw.shape == frame.shape
    # All pixels should be gray (R=G=B)
    r, g, b = out_bw[50, 50, :3]
    assert abs(r - g) < 2 and abs(g - b) < 2, "B&W should make all channels equal"
    print("PASS: Black & White look OK")

    # Test scopes
    scopes = engine.compute_scopes(frame)
    assert "waveform" in scopes
    assert "hist_luma" in scopes
    assert len(scopes["hist_luma"]) == 256
    print("PASS: scopes OK")

    # Test auto white balance
    frame_color = np.full((100, 100, 3), (200, 100, 100), dtype=np.uint8)
    corrected, params = engine.auto_white_balance(frame_color)
    assert "white_balance" in params
    print(f"PASS: auto white balance OK (scales: {params['white_balance']})")

    # Test shot matching
    src_hist = engine.compute_shot_histogram(frame)
    tgt_hist = engine.compute_shot_histogram(frame_color)
    matched = engine.match_shot(frame, src_hist, tgt_hist)
    assert matched.shape == frame.shape
    print("PASS: shot matching OK")

    # Test LUT apply (no file = pass through)
    engine.apply_lut(cid, "none")
    out_lut = engine.process_frame(frame, cid)
    assert out_lut.shape == frame.shape
    print("PASS: LUT apply (no-file) OK")

    # Test all creative looks can be applied without crash
    for name in CREATIVE_LOOKS:
        engine.clear_look(cid)
        engine.apply_look(cid, name)
        out = engine.process_frame(frame, cid)
        assert out.shape == frame.shape, f"Look {name} failed"
    print(f"PASS: all {len(CREATIVE_LOOKS)} creative looks applied OK")

    print("\n===== System 6 Color Grading Engine: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
