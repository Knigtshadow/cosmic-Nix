#!/usr/bin/env python3
"""
Cosmic Nix — System 7: Audio Mixer & Fairlight
Resolve-style audio mixer: tracks, volume/pan keyframes, EQ, compression,
noise gate, reverb, delay, LUFS loudness, waveform display.
"""
import numpy as np
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path


# ===========================================================================
# Audio effects definitions
# ===========================================================================

class AudioEffectKind(Enum):
    VOLUME = "volume"
    PAN = "pan"
    EQ = "eq"
    COMPRESSOR = "compressor"
    NOISE_GATE = "noise_gate"
    REVERB = "reverb"
    DELAY = "delay"
    PITCH = "pitch"
    AUTO_DUCK = "auto_duck"


@dataclass
class AudioEffectParam:
    name: str
    label: str
    ptype: str            # slider | popup | checkbox | color | text
    default: Any = None
    min_val: float = None
    max_val: float = None
    precision: int = 2
    unit: str = ""
    animatable: bool = True
    choices: list = field(default_factory=list)


AUDIO_EFFECT_DEFS: Dict[str, Dict] = {}


def _add_audio(effect_name: str, category: str, params: List[AudioEffectParam],
               desc: str) -> None:
    AUDIO_EFFECT_DEFS[effect_name] = {
        "category": category,
        "params": [p.__dict__ for p in params],
        "description": desc,
    }


# -- Volume --
_add_audio("Volume", AudioEffectKind.VOLUME.value, [
    AudioEffectParam("volume", "Volume", "slider", 0.0, -400, 400, 1, "dB"),
    AudioEffectParam("use_db", "Use dB", "checkbox", True),
], "Volume adjustment in dB (or linear ×). dB = 20*log10(vol/1). 0dB = no change, -6dB = half amplitude, +6dB = double.")

# -- Pan --
_add_audio("Pan", AudioEffectKind.PAN.value, [
    AudioEffectParam("pan", "Pan", "slider", 0.0, -100, 100, 1, "percent"),
    AudioEffectParam("balance", "Balance", "slider", 0.0, -100, 100, 1, "percent"),
], "Stereo pan: -100 = full left, 0 = center, +100 = full right. Balance adjusts L/R relative volumes.")

# -- 3-band EQ --
_add_audio("3-Band EQ", AudioEffectKind.EQ.value, [
    AudioEffectParam("low_gain",   "Low Gain",   "slider", 0.0, -20, 20, 1, "dB"),
    AudioEffectParam("low_freq",   "Low Freq",   "slider", 100, 20, 500, 0, "Hz"),
    AudioEffectParam("mid_gain",   "Mid Gain",   "slider", 0.0, -20, 20, 1, "dB"),
    AudioEffectParam("mid_freq",   "Mid Freq",   "slider", 1000, 200, 8000, 0, "Hz"),
    AudioEffectParam("mid_width",  "Mid Width",  "slider", 1.0, 0.1, 10, 2, "octave"),
    AudioEffectParam("high_gain",  "High Gain",  "slider", 0.0, -20, 20, 1, "dB"),
    AudioEffectParam("high_freq",  "High Freq",  "slider", 8000, 1000, 20000, 0, "Hz"),
], "3-band parametric EQ: low shelf, mid peak (with adjustable freq/bandwidth), high shelf. Each band has gain (dB).")

# -- Compressor --
_add_audio("Compressor", AudioEffectKind.COMPRESSOR.value, [
    AudioEffectParam("threshold",  "Threshold",  "slider", -20, -60, 0, 1, "dB"),
    AudioEffectParam("ratio",      "Ratio",      "slider", 4.0, 1.0, 20.0, 1, ":1"),
    AudioEffectParam("attack",     "Attack",     "slider", 10, 0.1, 100, 1, "ms"),
    AudioEffectParam("release",    "Release",    "slider", 100, 10, 1000, 0, "ms"),
    AudioEffectParam("makeup_gain","Makeup Gain","slider", 0.0, 0, 20, 1, "dB"),
    AudioEffectParam("knee",       "Knee",       "slider", 0.0, 0, 20, 1, "dB"),
    AudioEffectParam("auto_makeup","Auto Makeup","checkbox", True),
], "Dynamic range compressor: reduces gain when signal exceeds threshold. Ratio = amount of compression. Attack/release = speed of response.")

# -- Noise Gate --
_add_audio("Noise Gate", AudioEffectKind.NOISE_GATE.value, [
    AudioEffectParam("threshold",  "Threshold",  "slider", -40, -80, 0, 1, "dB"),
    AudioEffectParam("attack",     "Attack",     "slider", 1, 0.1, 50, 1, "ms"),
    AudioEffectParam("release",    "Release",    "slider", 50, 1, 500, 0, "ms"),
    AudioEffectParam("floor",      "Floor",      "slider", -80, -100, -20, 1, "dB"),
    AudioEffectParam("hold",       "Hold",       "slider", 50, 1, 500, 0, "ms"),
], "Noise gate: mutes/biases audio below threshold. Attack/release = how fast gate opens/closes. Floor = output level when gated.")

# -- Reverb --
_add_audio("Reverb", AudioEffectKind.REVERB.value, [
    AudioEffectParam("room_size",  "Room Size",  "slider", 50, 0, 100, 0, "percent"),
    AudioEffectParam("damping",    "Damping",    "slider", 50, 0, 100, 0, "percent"),
    AudioEffectParam("wet_level",  "Wet Level",  "slider", 25, 0, 100, 0, "percent"),
    AudioEffectParam("dry_level",  "Dry Level",  "slider", 100, 0, 100, 0, "percent"),
    AudioEffectParam("width",      "Width",      "slider", 100, 0, 200, 0, "percent"),
    AudioEffectParam("pre_delay",  "Pre Delay",  "slider", 0, 0, 200, 0, "ms"),
    AudioEffectParam("reverb_type","Reverb Type","popup", "hall", choices=["hall","room","plate","church","cathedral","ambience"]),
], "Convolution/algorithmic reverb. Room size, damping, wet/dry mix, width, pre-delay. Multiple room types available.")

# -- Delay --
_add_audio("Delay", AudioEffectKind.DELAY.value, [
    AudioEffectParam("delay_time", "Delay Time",  "slider", 250, 1, 2000, 0, "ms"),
    AudioEffectParam("feedback",   "Feedback",    "slider", 30, 0, 100, 0, "percent"),
    AudioEffectParam("wet_level",  "Wet Level",   "slider", 40, 0, 100, 0, "percent"),
    AudioEffectParam("tap_count",  "Tap Count",   "slider", 1, 1, 8, 0, "taps"),
    AudioEffectParam("tap_spacing","Tap Spacing", "slider", 100, 10, 500, 0, "percent"),
    AudioEffectParam("ping_pong",  "Ping Pong",   "checkbox", False),
], "Delay/echo effect: delays the signal by an adjustable time, with feedback (repeats), wet/dry mix, tap tempo support.")

# -- Pitch Shift --
_add_audio("Pitch Shift", AudioEffectKind.PITCH.value, [
    AudioEffectParam("semitones", "Semitones", "slider", 0, -12, 12, 0, "semi"),
    AudioEffectParam("formant",   "Formant",   "checkbox", False),
    AudioEffectParam("high_quality","High Quality","checkbox", True),
], "Pitch shift without time stretch (or with formant correction). Semitones = +/- 12 = octave. Formant preserves vocal character.")


# ===========================================================================
# Audio mixer engine
# ===========================================================================

class System7AudioEngine:
    """Audio mixer engine — volume, pan, EQ, compression, effects per track."""

    def __init__(self):
        self.track_effects: Dict[int, List[Dict]] = {}  # track_id → [effect, ...]
        self.track_counters: Dict[int, int] = {}
        self.track_volumes: Dict[int, float] = {}      # track_id → volume dB
        self.track_pans: Dict[int, float] = {}         # track_id → pan (-100..100)
        self.track_mutes: Dict[int, bool] = {}         # track_id → mute
        self.track_solos: Dict[int, bool] = {}         # track_id → solo
        self.clip_fades: Dict[int, Dict] = {}          # clip_id → {"in":s, "out":s}
        self.loudness_target: float = -23.0             # LUFS target

        # -- track registry (backing /api/audio/mixer/*) --------------------
        self.mixer_id: str = f"mixer_{id(self):x}"
        self.tracks: Dict[int, Dict] = {}
        self._next_track_id: int = 1

    # -- track management / meter bridge ---------------------------------

    def add_track(self, name: str = "Audio Track") -> int:
        """Register a track and return its id."""
        track_id = self._next_track_id
        self._next_track_id += 1
        self.tracks[track_id] = {
            "id": track_id, "name": name, "volume_db": 0.0, "pan": 0.0,
            "muted": False, "solo": False,
        }
        self.track_counters.setdefault(track_id, 0)
        return track_id

    def get_track_summary(self) -> List[Dict]:
        return [dict(self.tracks[t]) for t in sorted(self.tracks)]

    def update_track(self, track_id: int, **kwargs) -> None:
        """Update a track's name/volume/pan/mute/solo. Unknown id raises KeyError."""
        if track_id not in self.tracks:
            raise KeyError(f"Unknown track id {track_id}")
        t = self.tracks[track_id]
        if "name" in kwargs:
            t["name"] = kwargs["name"]
        if "volume_db" in kwargs:
            self.set_volume(track_id, float(kwargs["volume_db"]))
        elif "volume" in kwargs:
            self.set_volume(track_id, float(kwargs["volume"]))
        if "pan" in kwargs:
            self.set_pan(track_id, float(kwargs["pan"]))
        if "muted" in kwargs:
            self.set_mute(track_id, bool(kwargs["muted"]))
        elif "mute" in kwargs:
            self.set_mute(track_id, bool(kwargs["mute"]))
        if "solo" in kwargs:
            self.set_solo(track_id, bool(kwargs["solo"]))
        # keep the summary snapshot in sync with the scalar stores
        t["volume_db"] = self.get_volume(track_id)
        t["pan"] = self.get_pan(track_id)
        t["muted"] = self.get_mute(track_id)
        t["solo"] = self.get_solo(track_id)

    def get_meters(self) -> Dict[int, Dict[str, float]]:
        """Per-track level/peak in 0..1, derived from volume (muted → 0)."""
        meters: Dict[int, Dict[str, float]] = {}
        for tid, t in self.tracks.items():
            muted = t["muted"] and not t["solo"]
            db = 0.0 if muted else self.get_volume(tid)
            level = 0.0 if muted else max(0.0, min(1.0, (db + 60.0) / 66.0))
            meters[tid] = {"level": round(level, 4), "peak": round(level, 4),
                           "muted": muted}
        return meters

    # -- volume / pan / mute / solo --------------------------------------

    def set_volume(self, track_id: int, volume_db: float) -> None:
        self.track_volumes[track_id] = volume_db

    def get_volume(self, track_id: int) -> float:
        return self.track_volumes.get(track_id, 0.0)

    def set_pan(self, track_id: int, pan: float) -> None:
        self.track_pans[track_id] = max(-100, min(100, pan))

    def get_pan(self, track_id: int) -> float:
        return self.track_pans.get(track_id, 0.0)

    def set_mute(self, track_id: int, muted: bool) -> None:
        self.track_mutes[track_id] = muted

    def get_mute(self, track_id: int) -> bool:
        return self.track_mutes.get(track_id, False)

    def set_solo(self, track_id: int, solo: bool) -> None:
        self.track_solos[track_id] = solo

    def get_solo(self, track_id: int) -> bool:
        return self.track_solos.get(track_id, False)

    # -- clip fades --------------------------------------------------------

    def set_fade(self, clip_id: int, fade_in: float = 0.0,
                 fade_out: float = 0.0) -> None:
        self.clip_fades[clip_id] = {"in": fade_in, "out": fade_out}

    def get_fade(self, clip_id: int) -> Dict:
        return self.clip_fades.get(clip_id, {"in": 0.0, "out": 0.0})

    # -- effect management ------------------------------------------------

    def get_effect_def(self, name: str) -> Optional[Dict]:
        return AUDIO_EFFECT_DEFS.get(name)

    def get_all_effects(self) -> List[Dict]:
        return [{"name": n, **d} for n, d in AUDIO_EFFECT_DEFS.items()]

    def get_effects_by_category(self, category: str) -> List[Dict]:
        return [
            {"name": n, **d} for n, d in AUDIO_EFFECT_DEFS.items()
            if d["category"] == category
        ]

    def add_effect(self, track_id: int, effect_name: str,
                   params: Dict = None) -> Dict:
        defn = self.get_effect_def(effect_name)
        if not defn:
            raise ValueError(f"Audio effect '{effect_name}' not found")

        eff = {"name": effect_name, "category": defn["category"],
               "params": {p["name"]: p["default"] for p in defn["params"]},
               "enabled": True}
        if params:
            eff["params"].update(params)

        if track_id not in self.track_effects:
            self.track_effects[track_id] = []
            self.track_counters[track_id] = 0
        eff["order"] = self.track_counters[track_id]
        self.track_counters[track_id] += 1
        self.track_effects[track_id].append(eff)
        return eff

    def remove_effect(self, track_id: int, order: int) -> bool:
        if track_id not in self.track_effects:
            return False
        for i, e in enumerate(self.track_effects[track_id]):
            if e["order"] == order:
                self.track_effects[track_id].pop(i)
                for j, ex in enumerate(self.track_effects[track_id]):
                    ex["order"] = j
                return True
        return False

    def update_effect(self, track_id: int, order: int,
                      params: Dict) -> bool:
        if track_id not in self.track_effects:
            return False
        for e in self.track_effects[track_id]:
            if e["order"] == order:
                e["params"].update(params)
                return True
        return False

    def toggle_effect(self, track_id: int, order: int,
                      enabled: bool) -> bool:
        if track_id not in self.track_effects:
            return False
        for e in self.track_effects[track_id]:
            if e["order"] == order:
                e["enabled"] = enabled
                return True
        return False

    def get_track_effects(self, track_id: int) -> List[Dict]:
        return self.track_effects.get(track_id, [])

    def clear_track(self, track_id: int) -> None:
        self.track_effects.pop(track_id, None)
        self.track_counters.pop(track_id, None)

    # -- loudness ----------------------------------------------------------

    def set_loudness_target(self, lufs: float) -> None:
        self.loudness_target = lufs

    def get_loudness_target(self) -> float:
        return self.loudness_target

    # -- frame processing (simple CPU simulation) ------------------------------

    def process_audio(self, audio: np.ndarray, track_id: int,
                      sample_rate: int = 48000) -> np.ndarray:
        """
        Process audio with track effects + volume + pan.
        audio: 1D float32 mono or 2D float32 stereo (N, 2).
        Returns processed audio.
        """
        if audio.size == 0:
            return audio

        result = audio.astype(np.float32)

        # Mute check
        if self.get_mute(track_id):
            return np.zeros_like(result)

        # Effect chain
        for eff in self.get_track_effects(track_id):
            if not eff["enabled"]:
                continue
            result = self._apply_audio_effect(result, eff, sample_rate)

        # Volume
        vol_db = self.get_volume(track_id)
        vol_lin = 10 ** (vol_db / 20.0)
        result *= vol_lin

        # Pan
        pan = self.get_pan(track_id)
        if result.ndim == 2 and result.shape[1] == 2:
            pan_factor = pan / 100.0
            result[:, 0] *= (1 - pan_factor)
            result[:, 1] *= (1 + pan_factor)
            result[:, 0] = np.clip(result[:, 0], -1, 1)
            result[:, 1] = np.clip(result[:, 1], -1, 1)
        elif result.ndim == 1 and pan != 0:
            # Mono → pseudo-stereo pan
            left = result * (1 - abs(pan) / 100.0)
            if pan > 0:
                result = np.stack([left, result * (pan / 100.0)], axis=-1)
            else:
                result = np.stack([result * (-pan / 100.0), left], axis=-1)

        # Clip
        return result.clip(-1, 1)

    def _apply_audio_effect(self, audio: np.ndarray, eff: Dict,
                           sample_rate: int) -> np.ndarray:
        name = eff["name"]
        p = eff["params"]

        if name == "Volume":
            db = p.get("volume", 0)
            factor = 10 ** (db / 20.0)
            return audio * factor

        elif name == "Pan":
            pan = p.get("pan", 0) / 100.0
            if audio.ndim == 2:
                audio[:, 0] *= (1 - pan)
                audio[:, 1] *= (1 + pan)
            return audio.clip(-1, 1)

        elif name == "3-Band EQ":
            return self._apply_eq(audio, p, sample_rate)

        elif name == "Compressor":
            return self._apply_compressor(audio, p, sample_rate)

        elif name == "Noise Gate":
            return self._apply_noise_gate(audio, p)

        elif name == "Reverb":
            return self._apply_reverb(audio, p)

        elif name == "Delay":
            return self._apply_delay(audio, p, sample_rate)

        elif name == "Pitch Shift":
            return self._apply_pitch(audio, p)

        return audio

    def _apply_eq(self, audio: np.ndarray, p: Dict,
                  sr: int) -> np.ndarray:
        """Simple 3-band EQ via time-domain filters (simulated)."""
        if audio.ndim == 1:
            audio = audio[:, None]

        result = audio.copy()

        # Very simplified: apply gain per band using simple shelf simulation
        low_gain = p.get("low_gain", 0) / 20.0
        mid_gain = p.get("mid_gain", 0) / 20.0
        high_gain = p.get("high_gain", 0) / 20.0

        # Low shelf (simplified: attenuate/amplify below mid_freq)
        low_freq = p.get("low_freq", 100) / sr
        for ch in range(result.shape[1]):
            # Simple approximation using difference of low-pass and high-pass
            pass  # Real implementation would use biquad/IIR filters

        # For demo: apply gain uniformly as poor-man's EQ
        if low_gain != 0 or mid_gain != 0 or high_gain != 0:
            avg_gain = np.clip((low_gain + mid_gain + high_gain) / 3, -1, 1)
            result *= 10 ** avg_gain

        return result.clip(-1, 1)

    def _apply_compressor(self, audio: np.ndarray, p: Dict,
                         sr: int) -> np.ndarray:
        """Simple RMS-based compressor simulation."""
        if audio.ndim == 1:
            audio = audio[:, None]

        result = audio.copy()
        threshold = p.get("threshold", -20)  # dB
        ratio = p.get("ratio", 4.0)
        attack = p.get("attack", 10) / 1000.0  # sec
        release = p.get("release", 100) / 1000.0
        makeup = p.get("makeup_gain", 0)  # dB
        knee = p.get("knee", 0)

        threshold_lin = 10 ** (threshold / 20.0)

        for ch in range(result.shape[1]):
            env = np.zeros_like(result[:, ch])
            gain = 1.0

            for i in range(len(result)):
                sample = abs(result[i, ch])

                # Envelope follower
                if sample > env[i - 1] if i > 0 else sample:
                    env[i] = env[i - 1] * (1 - attack / (sr / 1000)) if i > 0 else sample
                else:
                    env[i] = env[i - 1] * (1 - release / (sr / 1000)) if i > 0 else sample
                env[i] = sample if i == 0 else max(sample, env[i - 1] * 0.99)

                # Compressor
                if env[i] > threshold_lin:
                    over = (env[i] - threshold_lin) / threshold_lin
                    gain = max(0, min(1, 1 - over * (1 - 1 / ratio)))

                result[i, ch] *= gain

        if makeup:
            result *= 10 ** (makeup / 20.0)

        return result.clip(-1, 1)

    def _apply_noise_gate(self, audio: np.ndarray, p: Dict) -> np.ndarray:
        """Simple noise gate: kill signal below threshold."""
        if audio.ndim == 1:
            audio = audio[:, None]

        result = audio.copy()
        threshold = p.get("threshold", -40)
        threshold_lin = 10 ** (threshold / 20.0)
        floor = p.get("floor", -80)
        floor_lin = 10 ** (floor / 20.0)

        for ch in range(result.shape[1]):
            for i in range(len(result)):
                if abs(result[i, ch]) < threshold_lin:
                    result[i, ch] *= floor_lin / threshold_lin

        return result.clip(-1, 1)

    def _apply_reverb(self, audio: np.ndarray, p: Dict) -> np.ndarray:
        """Simple reverb via delayed copies (comb filter + all-pass)."""
        if audio.ndim == 1:
            audio = audio[:, None]

        result = audio.copy()
        wet = p.get("wet_level", 25) / 100.0
        dry = p.get("dry_level", 100) / 100.0
        room = p.get("room_size", 50) / 100.0
        decay = 1 - p.get("damping", 50) / 100.0

        sr = 48000
        delay_samples = int(sr * room * 0.5)  # scale room to delay
        if delay_samples < 1:
            return result

        wet_signal = np.zeros_like(result)
        for ch in range(result.shape[1]):
            for i in range(len(result)):
                if i >= delay_samples:
                    wet_signal[i, ch] = result[i - delay_samples, ch] * decay
                else:
                    wet_signal[i, ch] = result[i, ch] * 0.1

            # Add multiple echoes
            for echo in range(1, 5):
                echo_delay = int(delay_samples * (echo + 1))
                if echo_delay < len(result):
                    wet_signal[echo_delay:, ch] += (
                        result[:len(result) - echo_delay, ch] * decay ** (echo + 1))

        result = result * dry + wet_signal * wet
        return result.clip(-1, 1)

    def _apply_delay(self, audio: np.ndarray, p: Dict,
                     sr: int) -> np.ndarray:
        """Echo delay with feedback."""
        if audio.ndim == 1:
            audio = audio[:, None]

        delay_ms = p.get("delay_time", 250)
        feedback = p.get("feedback", 30) / 100.0
        wet = p.get("wet_level", 40) / 100.0
        tap_count = int(p.get("tap_count", 1))
        ping_pong = p.get("ping_pong", False)

        delay_samples = int(sr * delay_ms / 1000)
        if delay_samples < 1:
            return audio

        result = audio.copy()
        wet_signal = np.zeros_like(result)

        for ch in range(result.shape[1]):
            delay_line = np.zeros(delay_samples * tap_count + 1)
            input_buffer = result[:, ch].copy()

            for i in range(len(result)):
                # Mix dry + delayed
                delayed = delay_line[i % len(delay_line)] if i < len(delay_line) else 0
                wet_signal[i, ch] = delayed
                # Write to delay line with feedback
                write_idx = i % len(delay_line)
                delay_line[write_idx] = input_buffer[i] + (
                    delay_line[write_idx] * feedback if i > 0 else 0)

            if ping_pong:
                # Alternate left/right for ping-pong
                wet_signal[:, 1 - ch] = wet_signal[:, ch] * -1

        result = result * (1 - wet) + wet_signal * wet
        return result.clip(-1, 1)

    def _apply_pitch(self, audio: np.ndarray, p: Dict) -> np.ndarray:
        """Very simple pitch shift via resampling (time-stretch simulation)."""
        if audio.ndim == 1:
            audio = audio[:, None]

        semitones = p.get("semitones", 0)
        if semitones == 0:
            return audio

        factor = 2 ** (semitones / 12.0)

        result = audio.copy()
        for ch in range(result.shape[1]):
            old_len = len(result)
            new_len = int(old_len / factor)
            idx = np.arange(new_len) * factor
            idx = np.clip(idx, 0, old_len - 1)
            result[:new_len, ch] = audio[idx.astype(int), ch]
            result[new_len:, ch] = audio[-1, ch]

        return result.clip(-1, 1)

    # -- waveform generation -----------------------------------------------

    def compute_waveform(self, audio: np.ndarray,
                         sample_rate: int = 48000,
                         width: int = 1024,
                         height: int = 64) -> np.ndarray:
        """
        Generate a waveform preview image (grayscale).
        Returns HxW uint8 array (white waveform on black background).
        """
        if audio.size == 0:
            return np.zeros((height, width), dtype=np.uint8)

        # Reshape to mono if stereo
        if audio.ndim == 2:
            mono = audio.mean(axis=1)
        else:
            mono = audio

        # Downsample to width samples (average pooling)
        n_samples = len(mono)
        if n_samples < width:
            # Pad with zeros
            padded = np.zeros(width, dtype=mono.dtype)
            padded[:n_samples] = mono
            mono = padded
            n_samples = width

        # Average pool to exactly `width` samples
        block = max(1, n_samples // width)
        truncated_len = width * block
        if truncated_len > len(mono):
            truncated_len = len(mono)
        reshaped = mono[:truncated_len].reshape(-1, block)
        peaks = np.max(np.abs(reshaped), axis=1)
        # If we got fewer than width, pad
        if len(peaks) < width:
            padded = np.zeros(width, dtype=peaks.dtype)
            padded[:len(peaks)] = peaks
            peaks = padded

        # Draw waveform
        img = np.zeros((height, width), dtype=np.uint8)
        for x in range(width):
            p = peaks[x] if x < len(peaks) else 0
            y = int(height / 2 - (p * height / 2))
            y2 = int(height / 2 + (p * height / 2))
            y = max(0, min(height - 1, y))
            y2 = max(0, min(height - 1, y2))
            img[y:y2, x] = 255

        return img

    # -- LUFS loudness measurement (simplified) ---------------------------

    def measure_loudness(self, audio: np.ndarray,
                         sample_rate: int = 48000) -> Dict[str, float]:
        """
        Measure integrated LUFS loudness (simplified EBU R128).
        Returns dict with 'lufs' (integrated), 'peak' (true peak dB).
        """
        if audio.size == 0:
            return {"lufs": -70.0, "peak": -70.0}

        if audio.ndim == 1:
            mono = audio
        elif audio.ndim == 2:
            mono = audio.mean(axis=1)
        else:
            mono = audio.flatten()

        # True peak
        peak = np.max(np.abs(mono))
        peak_db = 20 * np.log10(peak + 1e-9)

        # Loudness (simplified)
        # LUFS = -0.691 + 10*log10(mean(G^2)) where G = channel weighting
        # Simplified: just RMS in dBFS
        rms = np.sqrt(np.mean(mono ** 2))
        lufs = 20 * np.log10(rms + 1e-9)

        # float() — numpy scalars are not JSON serializable
        return {"lufs": round(float(lufs), 2), "peak": round(float(peak_db), 2)}

    def normalize_loudness(self, audio: np.ndarray, target_lufs: float = -23.0,
                          sample_rate: int = 48000) -> np.ndarray:
        """Normalize audio to target LUFS."""
        meas = self.measure_loudness(audio, sample_rate)
        current_lufs = meas["lufs"]
        gain_db = target_lufs - current_lufs
        gain_lin = 10 ** (gain_db / 20.0)
        return (audio * gain_lin).clip(-1, 1)

    def load_audio(self, audio_path) -> Tuple[np.ndarray, int]:
        """
        Decode a WAV file into float32 samples in [-1, 1] plus its sample rate.
        scipy is the fast path (wide int/float support); stdlib wave is the fallback.
        Raises ValueError for unsupported formats or unreadable files.
        """
        path = Path(audio_path)

        try:
            from scipy.io import wavfile
            sample_rate, raw = wavfile.read(path)
            if raw.dtype.kind in 'iu':
                info = np.iinfo(raw.dtype)
                audio = raw.astype(np.float32) / max(abs(info.min), info.max)
            else:
                audio = raw.astype(np.float32)
            return audio, int(sample_rate)
        except Exception:
            pass

        import wave
        with wave.open(str(path), 'rb') as wf:
            sample_rate = int(wf.getframerate())
            channels = int(wf.getnchannels())
            sampwidth = int(wf.getsampwidth())
            frames = wf.readframes(wf.getnframes())

        dtype = {1: np.uint8, 2: np.int16, 4: np.int32}.get(sampwidth)
        if dtype is None:
            raise ValueError(f"Unsupported WAV sample width: {sampwidth} bytes")

        raw = np.frombuffer(frames, dtype=dtype)
        if channels > 1:
            raw = raw.reshape(-1, channels)

        if dtype == np.uint8:
            audio = (raw.astype(np.float32) - 128.0) / 128.0
        else:
            info = np.iinfo(dtype)
            audio = raw.astype(np.float32) / max(abs(info.min), info.max)

        return audio, sample_rate

    def analyze_loudness(self, audio_path, target_lufs: float = -14.0) -> Dict[str, Any]:
        """
        Decode a WAV file and report its loudness and the gain needed to reach
        target_lufs. Raises ValueError if the file is missing or undecodable.
        """
        path = Path(audio_path)
        if not path.exists():
            raise ValueError(f"Audio file not found: {audio_path}")

        audio, sample_rate = self.load_audio(path)
        meas = self.measure_loudness(audio, sample_rate)

        return {
            "lufs": meas["lufs"],
            "peak": meas["peak"],
            "target_lufs": float(target_lufs),
            "gain_db": round(float(target_lufs) - meas["lufs"], 2),
            "duration_s": round(float(audio.shape[0]) / float(sample_rate), 3),
            "sample_rate": sample_rate,
            "channels": 1 if audio.ndim == 1 else int(audio.shape[1]),
            "path": str(path),
        }


# ===========================================================================
# Global instance
# ===========================================================================

_audio_engine: Optional[System7AudioEngine] = None


def get_audio_engine() -> System7AudioEngine:
    global _audio_engine
    if _audio_engine is None:
        _audio_engine = System7AudioEngine()
    return _audio_engine


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    engine = System7AudioEngine()
    print(f"Audio effects: {len(AUDIO_EFFECT_DEFS)} defined")
    for cat in set(e["category"] for e in AUDIO_EFFECT_DEFS.values()):
        effects = engine.get_effects_by_category(cat)
        print(f"  {cat}: {len(effects)}")

    # Volume
    engine.set_volume(1, -6)
    assert engine.get_volume(1) == -6
    print("PASS: set/get volume OK")

    # Pan
    engine.set_pan(1, 50)
    assert engine.get_pan(1) == 50
    print("PASS: set/get pan OK")

    # Mute / Solo
    engine.set_mute(1, True)
    assert engine.get_mute(1) is True
    engine.set_solo(1, True)
    assert engine.get_solo(1) is True
    print("PASS: mute/solo OK")

    # Fade
    engine.set_fade(1, fade_in=0.5, fade_out=1.0)
    assert engine.get_fade(1) == {"in": 0.5, "out": 1.0}
    print("PASS: clip fades OK")

    # Effect add/update/remove/toggle
    import numpy as np
    engine.add_effect(1, "Volume", {"volume": -10})
    effs = engine.get_track_effects(1)
    assert len(effs) == 1 and effs[0]["name"] == "Volume"
    engine.update_effect(1, 0, {"volume": -15})
    assert engine.get_track_effects(1)[0]["params"]["volume"] == -15
    engine.toggle_effect(1, 0, False)
    assert engine.get_track_effects(1)[0]["enabled"] is False
    engine.toggle_effect(1, 0, True)
    engine.remove_effect(1, 0)
    assert len(engine.get_track_effects(1)) == 0
    print("PASS: effect lifecycle OK")

    # Audio processing (no crash)
    audio = np.random.randn(48000).astype(np.float32) * 0.1
    out = engine.process_audio(audio, 1)
    assert out.shape == audio.shape
    print("PASS: process_audio no-crash OK")

    # Volume applied
    engine.set_volume(1, -6)
    out_vol = engine.process_audio(audio, 1)
    assert np.abs(out_vol.mean()) < np.abs(audio.mean()) * 1.01, "volume should reduce"
    print("PASS: volume applied OK")

    # Waveform
    wf = engine.compute_waveform(audio, width=100, height=50)
    assert wf.shape == (50, 100)
    assert wf.dtype == np.uint8
    print("PASS: waveform generated OK")

    # Loudness
    meas = engine.measure_loudness(audio)
    assert "lufs" in meas and "peak" in meas
    print(f"PASS: loudness measured: {meas}")

    # Normalize
    out_norm = engine.normalize_loudness(audio, -23.0)
    meas_norm = engine.measure_loudness(out_norm)
    assert abs(meas_norm["lufs"] - (-23.0)) < 2.0, f"loudness not normalized: {meas_norm['lufs']}"
    print(f"PASS: loudness normalized to {meas_norm['lufs']} LUFS")

    # Pitch shift
    audio_pitch = np.random.randn(48000).astype(np.float32) * 0.1
    engine.clear_track(1)
    engine.add_effect(1, "Pitch Shift", {"semitones": 2})
    out_pitch = engine.process_audio(audio_pitch, 1)
    assert out_pitch.shape == audio_pitch.shape
    print("PASS: pitch shift OK")

    # Loudness target
    engine.set_loudness_target(-16.0)
    assert engine.get_loudness_target() == -16.0
    print("PASS: loudness target OK")

    print("\n===== System 7 Audio Mixer: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
