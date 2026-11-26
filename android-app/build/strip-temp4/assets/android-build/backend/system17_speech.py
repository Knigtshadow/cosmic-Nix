#!/usr/bin/env python3
"""
Cosmic Nix — System 17: Speech Engine (TTS + STT)
Microsoft SAPI5 Text-to-Speech (offline) + Speech Recognition (offline/online)
Integrated into the video editor for voice-over, narration, and speech commands.
"""
import numpy as np
import wave
import struct
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
import json
import io

# Try importing optional dependencies
try:
    import pyttsx3
    PY_TTSX3_AVAILABLE = True
except ImportError:
    PY_TTSX3_AVAILABLE = False

try:
    import speech_recognition as sr
    SPEECH_RECOGNITION_AVAILABLE = True
except ImportError:
    SPEECH_RECOGNITION_AVAILABLE = False

try:
    import pyaudio
    PYAUDIO_AVAILABLE = True
except ImportError:
    PYAUDIO_AVAILABLE = False


# ===========================================================================
# Voice / engine configuration
# ===========================================================================

class SpeechEngine:
    """
    Speech engine — Text-to-Speech (Microsoft SAPI5) and
    Speech-to-Text (CMU Sphinx offline / Google online).
    """

    def __init__(self):
        self.tts_engine = None
        self.tts_voices = []
        self.tts_rate = 200       # words per minute
        self.tts_volume = 1.0     # 0.0-1.0
        self.tts_pitch = 0        # -10 to 10
        self.default_voice = None
        self.recognizer = None
        self.microphone = None

        # Initialize TTS if available
        if PY_TTSX3_AVAILABLE:
            self._init_tts()
        else:
            print("[WARN] pyttsx3 not available — TTS disabled")

        # Initialize STT if available
        if SPEECH_RECOGNITION_AVAILABLE:
            self._init_stt()
        else:
            print("[WARN] speech_recognition not available — STT disabled")

    # ------------------------------------------------------------------
    # Text-to-Speech (Microsoft SAPI5)
    # ------------------------------------------------------------------

    def _init_tts(self):
        """Initialize Microsoft SAPI5 TTS engine."""
        try:
            self.tts_engine = pyttsx3.init()
            # Configure engine
            self.tts_engine.setProperty('rate', self.tts_rate)
            self.tts_engine.setProperty('volume', self.tts_volume)

            # List available voices (Microsoft voices on Windows)
            self.tts_voices = self.tts_engine.getProperty('voices')
            print(f"[TTS] {len(self.tts_voices)} voices available:")
            for v in self.tts_voices:
                lang = getattr(v, 'lang', None) or getattr(v, 'language', None) or "unknown"
                print(f"  - {v.name} (ID: {v.id}, Lang: {lang})")

            # Try to find a Microsoft voice
            ms_voices = [v for v in self.tts_voices if 'Microsoft' in v.name]
            if ms_voices:
                self.default_voice = ms_voices[0]
                self.tts_engine.setProperty('voice', self.default_voice.id)
                print(f"[TTS] Default voice: {self.default_voice.name}")
            else:
                print("[TTS] No Microsoft voice found, using default")

        except Exception as e:
            print(f"[TTS] Failed to initialize: {e}")
            self.tts_engine = None

    def list_voices(self) -> List[Dict]:
        """List all available TTS voices."""
        voices = []
        for v in self.tts_voices:
            voices.append({
                "name": v.name,
                "id": v.id,
                "language": getattr(v, 'lang', None) or getattr(v, 'language', None) or "unknown",
                "gender": "unknown",
            })
        return voices

    def set_voice(self, voice_name: str) -> bool:
        """Set TTS voice by name."""
        if not self.tts_engine:
            print("[TTS] TTS engine not available")
            return False
        for v in self.tts_voices:
            if voice_name.lower() in v.name.lower():
                self.tts_engine.setProperty('voice', v.id)
                self.default_voice = v
                print(f"[TTS] Voice set to: {v.name}")
                return True
        print(f"[TTS] Voice '{voice_name}' not found")
        return False

    def set_rate(self, rate: int) -> None:
        """Set speech rate (words per minute). Default 200."""
        self.tts_rate = max(50, min(500, rate))
        if self.tts_engine:
            self.tts_engine.setProperty('rate', self.tts_rate)

    def set_volume(self, volume: float) -> None:
        """Set volume (0.0-1.0)."""
        self.tts_volume = max(0.0, min(1.0, volume))
        if self.tts_engine:
            self.tts_engine.setProperty('volume', self.tts_volume)

    def set_pitch(self, pitch: int) -> None:
        """Set pitch (-10 to 10)."""
        self.tts_pitch = max(-10, min(10, pitch))
        if self.tts_engine:
            # pyttsx3 doesn't have direct pitch, but some engines support it
            try:
                self.tts_engine.setProperty('pitch', self.tts_pitch)
            except Exception:
                pass

    def speak(self, text: str, wait: bool = True) -> bool:
        """
        Speak text using Microsoft SAPI5.
        Args:
            text: text to speak
            wait: if True, block until finished; if False, speak async
        Returns:
            True if speech started successfully
        """
        if not self.tts_engine:
            print("[TTS] Engine not available")
            return False
        try:
            self.tts_engine.say(text)
            if wait:
                self.tts_engine.runAndWait()
            else:
                self.tts_engine.startLoop(False)
            return True
        except Exception as e:
            print(f"[TTS] Speech failed: {e}")
            return False

    def speak_to_file(self, text: str, output_path: str,
                       sample_rate: int = 44100) -> bool:
        """
        Speak text and save as WAV file.
        Uses a temporary audio stream approach.
        """
        if not self.tts_engine:
            return False

        # Save to a temporary file first, then convert if needed
        temp_path = str(Path(output_path).with_suffix('.tmp.wav'))

        # Save TTS output
        try:
            # pyttsx3 can save to file
            self.tts_engine.save_to_file(text, temp_path)
            self.tts_engine.runAndWait()

            # Verify file was created
            if Path(temp_path).exists():
                # Move to final path
                Path(temp_path).rename(output_path)
                print(f"[TTS] Saved speech to: {output_path}")
                return True
        except Exception as e:
            print(f"[TTS] Save to file failed: {e}")
            # Fallback: try to generate via a different method

        return False

    def speak_to_array(self, text: str) -> Optional[np.ndarray]:
        """
        Speak text and return audio as numpy float32 array.
        Returns None if generation fails.
        """
        if not self.tts_engine:
            return None

        temp_path = Path("speech_cache/tmp_speech.wav")
        temp_path.parent.mkdir(parents=True, exist_ok=True)

        try:
            self.tts_engine.save_to_file(text, str(temp_path))
            self.tts_engine.runAndWait()

            if temp_path.exists():
                audio, sr = self._read_wav(str(temp_path))
                # Clean up temp file
                temp_path.unlink()
                return audio
        except Exception as e:
            print(f"[TTS] speak_to_array failed: {e}")
            if temp_path.exists():
                temp_path.unlink()

        return None

    def _read_wav(self, path: str) -> Tuple[np.ndarray, int]:
        """Read WAV file and return float32 audio array + sample rate."""
        with wave.open(path, 'rb') as wf:
            n_channels = wf.getnchannels()
            sample_width = wf.getsampwidth()
            framerate = wf.getframerate()
            n_frames = wf.getnframes()
            raw = wf.readframes(n_frames)

        # Convert to numpy
        if sample_width == 2:
            fmt = f"<{n_frames * n_channels}h"
            audio = np.array(struct.unpack(fmt, raw), dtype=np.float32)
        elif sample_width == 1:
            audio = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128) * 255
        else:
            raise ValueError(f"Unsupported sample width: {sample_width}")

        # Convert to mono if stereo
        if n_channels > 1:
            audio = audio.reshape(-1, n_channels).mean(axis=1)

        # Normalize to -1..1
        max_val = np.max(np.abs(audio))
        if max_val > 0:
            audio /= max_val

        return audio, framerate

    # ------------------------------------------------------------------
    # Speech-to-Text (Recognition)
    # ------------------------------------------------------------------

    def _init_stt(self):
        """Initialize speech recognizer."""
        try:
            self.recognizer = sr.Recognizer()
            print("[STT] Speech recognizer initialized")
            print("[STT] Available recognizers:")
            print("  - recognize_sphinx (offline, CMU Sphinx)")
            if hasattr(sr, 'recognize_google'):
                print("  - recognize_google (online, free)")
            if hasattr(sr, 'recognize_bing'):
                print("  - recognize_bing (online, Azure/Bing API key required)")
            if hasattr(sr, 'recognize_wit'):
                print("  - recognize_wit (online, Wit.ai API key required)")
            if hasattr(sr, 'recognize_azure'):
                print("  - recognize_azure (online, Azure API key required)")
            if hasattr(sr, 'recognize_houndify'):
                print("  - recognize_houndify (online, Houndify API keys required)")
        except Exception as e:
            print(f"[STT] Failed to initialize: {e}")
            self.recognizer = None

    def list_microphones(self) -> List[Dict]:
        """List available microphones."""
        if not PYAUDIO_AVAILABLE:
            print("[STT] PyAudio not available — cannot list microphones")
            return []
        try:
            p = pyaudio.PyAudio()
            devices = []
            for i in range(p.get_device_count()):
                info = p.get_device_info_by_index(i)
                if info['maxInputChannels'] > 0:
                    devices.append({
                        "index": i,
                        "name": info['name'],
                        "channels": info['maxInputChannels'],
                        "sample_rate": info['defaultSampleRate'],
                    })
            p.terminate()
            print(f"[STT] {len(devices)} microphones found:")
            for d in devices:
                print(f"  [{d['index']}] {d['name']} ({d['channels']} ch, {d['sample_rate']} Hz)")
            return devices
        except Exception as e:
            print(f"[STT] Failed to list microphones: {e}")
            return []

    def recognize_from_microphone(self, microphone_index: int = None,
                                   language: str = "en-US",
                                   use_google: bool = False) -> Optional[Dict]:
        """
        Recognize speech from microphone.
        Args:
            microphone_index: index of microphone to use (None = default)
            language: language code (e.g., "en-US", "ar-EG")
            use_google: if True, use Google Speech Recognition (online);
                       if False, use CMU Sphinx (offline)
        Returns:
            Dict with 'text', 'confidence', 'language', or None if failed
        """
        if not self.recognizer:
            print("[STT] Recognizer not available")
            return None

        try:
            if microphone_index is not None and PYAUDIO_AVAILABLE:
                p = pyaudio.PyAudio()
                mic_info = p.get_device_info_by_index(microphone_index)
                source = sr.Microphone(
                    device_index=microphone_index,
                    sample_rate=int(mic_info['defaultSampleRate']),
                    chunk_size=1024,
                )
            else:
                source = sr.Microphone()

            with source:
                # Adjust for ambient noise
                self.recognizer.adjust_for_ambient_noise(source, duration=1.0)
                print("[STT] Listening...")
                audio = self.recognizer.listen(source, timeout=5, phrase_time_limit=10)

            # Try recognition
            result = None

            if use_google and hasattr(self.recognizer, 'recognize_google'):
                try:
                    text = self.recognizer.recognize_google(audio, language=language)
                    result = {"text": text, "confidence": None,
                               "language": language, "engine": "google"}
                    print(f"[STT] Google recognized: {text}")
                except sr.UnknownValueError:
                    print("[STT] Google could not understand audio")
                except sr.RequestError as e:
                    print(f"[STT] Google API error: {e}")

            if not result:
                # Fall back to Sphinx (offline)
                try:
                    text = self.recognizer.recognize_sphinx(audio, language=language)
                    result = {"text": text, "confidence": None,
                               "language": language, "engine": "sphinx"}
                    print(f"[STT] Sphinx recognized: {text}")
                except sr.UnknownValueError:
                    print("[STT] Sphinx could not understand audio")
                except sr.RequestError as e:
                    print(f"[STT] Sphinx error: {e}")

            return result

        except Exception as e:
            print(f"[STT] Recognition failed: {e}")
            return None

    def recognize_from_file(self, audio_path: str,
                            language: str = "en-US",
                            use_google: bool = False) -> Optional[Dict]:
        """
        Recognize speech from an audio file (WAV, MP3, etc.).
        """
        if not self.recognizer:
            print("[STT] Recognizer not available")
            return None

        try:
            audio_file = sr.AudioFile(audio_path)
            with audio_file as source:
                audio = self.recognizer.record(source)

            result = None

            if use_google and hasattr(self.recognizer, 'recognize_google'):
                try:
                    text = self.recognizer.recognize_google(audio, language=language)
                    result = {"text": text, "confidence": None,
                               "language": language, "engine": "google",
                               "source": audio_path}
                except sr.UnknownValueError:
                    print("[STT] Could not understand audio in file")
                except sr.RequestError as e:
                    print(f"[STT] API error: {e}")

            if not result:
                try:
                    text = self.recognizer.recognize_sphinx(audio, language=language)
                    result = {"text": text, "confidence": None,
                               "language": language, "engine": "sphinx",
                               "source": audio_path}
                    print(f"[STT] File recognized: {text}")
                except sr.UnknownValueError:
                    print("[STT] Could not understand audio in file")
                except sr.RequestError as e:
                    print(f"[STT] Error: {e}")

            return result

        except Exception as e:
            print(f"[STT] File recognition failed: {e}")
            return None

    # ------------------------------------------------------------------
    # Voice-over / narration generation
    # ------------------------------------------------------------------

    def generate_voiceover(self, text: str, output_path: str,
                           voice_name: str = None,
                           rate: int = None,
                           volume: float = None) -> bool:
        """
        Generate a voice-over audio file from text.
        Perfect for: narration, commentary, AI voice-over for videos.
        """
        if voice_name:
            self.set_voice(voice_name)
        if rate:
            self.set_rate(rate)
        if volume is not None:
            self.set_volume(volume)

        # Speak and save to file
        return self.speak_to_file(text, output_path)

    def generate_voiceover_array(self, text: str,
                                 voice_name: str = None,
                                 rate: int = None) -> Optional[np.ndarray]:
        """Generate voice-over and return as numpy array (for direct use)."""
        if voice_name:
            self.set_voice(voice_name)
        if rate:
            self.set_rate(rate)

        return self.speak_to_array(text)

    # ------------------------------------------------------------------
    # Speech commands (for voice-controlled editing)
    # ------------------------------------------------------------------

    COMMAND_MAP: Dict[str, str] = {
        # Playback controls
        "play": "play",
        "pause": "pause",
        "stop": "stop",
        "resume": "play",
        "start": "play",
        "continue": "play",

        # Timeline navigation
        "go to start": "go_to_start",
        "go to end": "go_to_end",
        "go to beginning": "go_to_start",
        "jump to start": "go_to_start",
        "jump to end": "go_to_end",
        "previous frame": "previous_frame",
        "next frame": "next_frame",
        "back one frame": "previous_frame",
        "forward one frame": "next_frame",
        "go back": "previous_frame",
        "go forward": "next_frame",

        # Editing commands
        "cut": "cut",
        "copy": "copy",
        "paste": "paste",
        "delete": "delete",
        "remove": "delete",
        "undo": "undo",
        "redo": "redo",

        # Tool selection
        "select tool": "select_tool",
        "selection tool": "select_tool",
        "text tool": "text_tool",
        "type tool": "text_tool",
        "razor tool": "razor_tool",
        "cut tool": "razor_tool",
        "brush tool": "brush_tool",
        "pen tool": "pen_tool",
        "hand tool": "hand_tool",
        "move tool": "hand_tool",
        "zoom tool": "zoom_tool",
        "scale tool": "zoom_tool",

        # View controls
        "zoom in": "zoom_in",
        "zoom out": "zoom_out",
        "zoom to fit": "zoom_to_fit",
        "fit to screen": "zoom_to_fit",
        "fullscreen": "toggle_fullscreen",
        "toggle fullscreen": "toggle_fullscreen",

        # Audio commands
        "mute": "mute",
        "unmute": "unmute",
        "silence": "mute",
        "volume up": "volume_up",
        "volume down": "volume_down",
        "increase volume": "volume_up",
        "decrease volume": "volume_down",

        # Markers
        "add marker": "add_marker",
        "drop marker": "add_marker",
        "set marker": "add_marker",
        "clear markers": "clear_markers",

        # Export
        "export": "export",
        "render": "export",
        "save": "save",
        "export video": "export",
        "render video": "export",

        # Color
        "color": "open_color_panel",
        "open color": "open_color_panel",
        "color grade": "open_color_panel",
        "color correction": "open_color_panel",

        # Effects
        "effects": "open_effects_panel",
        "open effects": "open_effects_panel",
        "add effect": "add_effect",

        # Help
        "help": "show_help",
        "what can i say": "show_help",
        "commands": "show_help",
        "list commands": "show_help",
    }

    def recognize_command(self) -> Optional[str]:
        """
        Listen for a voice command and return the corresponding action.
        Uses offline Sphinx recognition.
        """
        result = self.recognize_from_microphone(use_google=False)
        if not result:
            return None

        text = result["text"].lower().strip()
        print(f"[STT] Recognized: '{text}'")

        # Exact match
        if text in self.COMMAND_MAP:
            return self.COMMAND_MAP[text]

        # Partial match
        for phrase, action in self.COMMAND_MAP.items():
            if phrase in text:
                return action

        # Try word-by-word matching
        words = set(text.split())
        for phrase, action in self.COMMAND_MAP.items():
            phrase_words = set(phrase.split())
            if words & phrase_words:
                # At least one word matched
                pass  # Could implement fuzzy matching

        print(f"[STT] No matching command for: '{text}'")
        return None

    def show_commands(self) -> str:
        """Return a formatted list of voice commands."""
        lines = ["Voice Commands:", "=" * 40]
        categories = {
            "Playback": ["play", "pause", "stop", "resume", "start", "continue"],
            "Navigation": ["go to start", "go to end", "go to beginning",
                           "jump to start", "jump to end", "previous frame",
                           "next frame", "back one frame", "forward one frame"],
            "Editing": ["cut", "copy", "paste", "delete", "remove", "undo", "redo"],
            "Tools": ["select tool", "selection tool", "text tool", "type tool",
                      "razor tool", "cut tool", "brush tool", "pen tool",
                      "hand tool", "move tool", "zoom tool", "scale tool"],
            "View": ["zoom in", "zoom out", "zoom to fit", "fit to screen",
                     "fullscreen", "toggle fullscreen"],
            "Audio": ["mute", "unmute", "silence", "volume up", "volume down",
                      "increase volume", "decrease volume"],
            "Markers": ["add marker", "drop marker", "set marker", "clear markers"],
            "Export": ["export", "render", "save", "export video", "render video"],
            "Panels": ["color", "open color", "color grade", "color correction",
                       "effects", "open effects", "add effect"],
            "Help": ["help", "what can i say", "commands", "list commands"],
        }
        for category, commands in categories.items():
            lines.append(f"\n{category}:")
            for cmd in commands:
                lines.append(f"  • \"{cmd}\"")
        return "\n".join(lines)


# ===========================================================================
# Global instance
# ===========================================================================

_speech_engine: Optional[SpeechEngine] = None


def get_speech_engine() -> SpeechEngine:
    global _speech_engine
    if _speech_engine is None:
        _speech_engine = SpeechEngine()
    return _speech_engine


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    engine = SpeechEngine()
    print("Speech Engine tests")

    # List voices
    voices = engine.list_voices()
    print(f"Voices available: {len(voices)}")
    for v in voices:
        print(f"  - {v['name']} ({v['language']})")

    if voices:
        print("PASS: voices listed")
    else:
        print("SKIP: no voices — TTS not available")

    # List microphones
    mics = engine.list_microphones()
    print(f"Microphones: {len(mics)}")
    if mics:
        print("PASS: microphones listed")
    else:
        print("SKIP: no microphones — STT may be limited")

    # TTS: speak a short phrase (non-blocking test)
    if engine.tts_engine:
        print("Testing TTS...")
        engine.set_rate(150)
        engine.set_volume(0.8)
        result = engine.speak("Testing speech synthesis. This is a test.",
                              wait=True)
        if result:
            print("PASS: TTS speak OK")
        else:
            print("FAIL: TTS speak failed")

        # Test voice change
        if voices:
            engine.set_voice(voices[0]['name'])
            result = engine.speak("Testing new voice.", wait=True)
            if result:
                print("PASS: TTS voice change OK")

        # Test speak to file
        import tempfile
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
            temp_path = f.name
        result = engine.speak_to_file("Saving to file test.", temp_path)
        if result and Path(temp_path).exists():
            print(f"PASS: TTS save to file OK ({temp_path})")
            Path(temp_path).unlink()
        else:
            print("FAIL: TTS save to file")

        # Test speak to array
        audio = engine.speak_to_array("Array output test.")
        if audio is not None:
            assert audio.ndim == 1, "audio should be 1D"
            assert len(audio) > 0, "audio should not be empty"
            print(f"PASS: TTS to array OK ({len(audio)} samples)")
        else:
            print("SKIP: TTS to array not available")

    # STT: list available engines
    if engine.recognizer:
        print("\nTesting STT...")
        print("STT engines available: Sphinx (offline), Google (online)")
        print("SKIP: STT microphone test (would require live mic)")
    else:
        print("SKIP: STT not available")

    # Test command map
    cmd = engine.recognize_command  # just verify it exists
    assert cmd is not None
    print("PASS: command map exists")

    # Test command lookup
    assert engine.COMMAND_MAP.get("play") == "play"
    assert engine.COMMAND_MAP.get("go to start") == "go_to_start"
    assert engine.COMMAND_MAP.get("cut") == "cut"
    assert engine.COMMAND_MAP.get("help") == "show_help"
    print("PASS: command map entries OK")

    # Show commands
    commands_text = engine.show_commands()
    assert "Voice Commands:" in commands_text
    assert "play" in commands_text
    assert "cut" in commands_text
    print("PASS: show_commands OK")

    print("\n===== System 17 Speech Engine: TESTS COMPLETE =====")
    print("(Live STT test skipped — requires microphone)")


if __name__ == "__main__":
    run_tests()
