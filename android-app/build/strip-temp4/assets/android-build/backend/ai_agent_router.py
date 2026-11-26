#!/usr/bin/env python3
"""
Hybrid Local + Nous Portal Free Cloud + Frontier AI Agent Router for Cosmic Nix.

Combines:
- Nous Portal Free Models via Hermes Proxy (:8645) or Direct OAuth Token
- Local RTX 5050 Compute Engine (PyTorch CUDA, ONNX Runtime, ZeroMQ AI Daemon :5555)
- Local LLM endpoints (Ollama :11434, LM Studio / OpenAI-compatible :1234)
- Optional BYOK Cloud Providers (Gemini, OpenAI, Anthropic, OpenRouter)

Supports multi-turn history, server-side ReAct inspection tools, and full AE timeline/compositor actions.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

import nous_portal_bridge

CONFIG_PATH = Path(__file__).resolve().parent / "ai_agent_config.json"

DEFAULT_CONFIG: Dict[str, Any] = {
    "mode": "hybrid",  # hybrid | local | cloud
    "preferredCloudProvider": "nous",  # nous | gemini | openai | anthropic | openrouter
    "preferredLocalProvider": "native",  # native | ollama | openai_compat
    "nousModel": "qwen/qwen4-max:free",
    "ollamaUrl": "http://127.0.0.1:11434",
    "ollamaModel": "",
    "localOpenAiUrl": "http://127.0.0.1:1234/v1",
    "localOpenAiModel": "",
    "geminiModel": "gemini-2.5-flash",
    "openaiModel": "gpt-4o-mini",
    "anthropicModel": "claude-sonnet-4-20250514",
    "openrouterModel": "google/gemini-2.5-flash",
    "apiKeys": {},
}

SYSTEM_PROMPT = """You are Cosmic AI, an elite Adobe After Effects compositing director, motion graphics engineer, and GPU VFX assistant embedded inside Cosmic Nix (Noir Workstation).
You control the live composition, layers, keyframes, expressions, WebGL2 shaders, 3D cameras/lights, rigid-body physics, and RTX neural VFX tools.

If you need to check what third-party `.aex` plugins or hardware capabilities are installed, call `inspect_installed_ae_plugins` or `inspect_hardware_status`.

For editing commands, ALWAYS return crisp, concise advice AND a JSON object `{"reply": "...", "actions": [...]}` with executable actions from this catalog:
- {"type": "apply_effect", "name": "Keylight 1.2" | "Roto Brush / AI Isolate Background" | "Gaussian Blur" | "Directional Blur" | "Glow" | "Lumetri Color" | "Hue/Saturation" | "Levels" | "Tint" | "Drop Shadow" | "Chromatic Aberration" | "Wave Warp" | "Gradient Ramp" | "Linear Wipe" | "Radial Wipe" | "Fractal Noise" | "Turbulent Displace" | "Particle Playground" | "Shatter" | "Wave World", "params": {...}, "colorParams": {...}}
- {"type": "remove_effect", "name": str}
- {"type": "color_grade", "exposure": float, "contrast": float, "saturation": float, "vignette": float, "glowIntensity": float}
- {"type": "add_layer", "kind": "solid" | "text" | "shape" | "null" | "adjustment" | "camera" | "light", "name": str}
- {"type": "update_transform", "position": [x, y, z], "scale": [sx, sy, sz], "rotation": [rx, ry, rz], "opacity": float}
- {"type": "update_text", "content": str, "fontSize": float, "color": "#rrggbb"}
- {"type": "set_parent", "parentId": str | null}
- {"type": "set_blend_mode", "blendMode": "source-over" | "screen" | "multiply" | "overlay" | "lighter"}
- {"type": "set_expression", "property": "position.x" | "position.y" | "rotation" | "opacity" | "scale", "expression": str}
- {"type": "add_keyframe", "property": "position.x" | "position.y" | "rotation" | "opacity" | "scale", "frame": int, "value": float, "easing": "linear" | "easeIn" | "easeOut" | "easeInOut" | "hold"}
- {"type": "set_physics", "enabled": bool, "bodyType": "dynamic" | "static" | "kinematic", "gravityY": float, "bounce": float, "friction": float, "initialVx": float, "initialVy": float, "angularVelocity": float}
- {"type": "bake_physics"}
- {"type": "set_playhead", "frame": int}
- {"type": "open_panel", "panelId": "plugins" | "effect" | "properties" | "physics" | "scopes" | "metadata" | "character"}
- {"type": "ram_preview"}
- {"type": "open_render_queue"}

Return strictly valid JSON: {"reply": "...", "actions": [...]} when ready to respond to the user."""

AGENT_TOOLS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "inspect_installed_ae_plugins",
            "description": "Inspect scanned Adobe After Effects .aex plugins, presets (.ffx), and AI VFX capabilities on the host workstation.",
            "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "inspect_hardware_status",
            "description": "Inspect live GPU (RTX CUDA/WebGL), VRAM, NVENC encoder, ONNX Runtime, and ZeroMQ AI daemon readiness.",
            "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
        },
    },
]


def _load_config() -> Dict[str, Any]:
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    if CONFIG_PATH.is_file():
        try:
            saved = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                for k, v in saved.items():
                    if k == "apiKeys" and isinstance(v, dict):
                        cfg["apiKeys"].update(v)
                    else:
                        cfg[k] = v
        except Exception:
            pass
    return cfg


def save_config(patch: Dict[str, Any]) -> Dict[str, Any]:
    cfg = _load_config()
    for k, v in patch.items():
        if k == "apiKeys" and isinstance(v, dict):
            for ak, av in v.items():
                if isinstance(av, str):
                    if av.strip():
                        cfg["apiKeys"][ak] = av.strip()
                    else:
                        cfg["apiKeys"].pop(ak, None)
        elif k in DEFAULT_CONFIG:
            cfg[k] = v
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    return get_public_config()


def _resolve_api_key(cfg: Dict[str, Any], provider: str) -> str:
    if provider == "nous":
        st = nous_portal_bridge.get_nous_status()
        return "nous-oauth" if st.get("loggedIn") else ""
    env_map = {
        "gemini": ("GEMINI_API_KEY", "GOOGLE_API_KEY"),
        "openai": ("OPENAI_API_KEY",),
        "anthropic": ("ANTHROPIC_API_KEY",),
        "openrouter": ("OPENROUTER_API_KEY",),
    }
    saved = cfg.get("apiKeys", {}).get(provider, "")
    if isinstance(saved, str) and saved.strip():
        return saved.strip()
    for env_name in env_map.get(provider, ()):
        val = os.environ.get(env_name, "").strip()
        if val:
            return val
    return ""


def get_public_config() -> Dict[str, Any]:
    cfg = _load_config()
    masked = {}
    for p in ("nous", "gemini", "openai", "anthropic", "openrouter"):
        k = _resolve_api_key(cfg, p)
        if p == "nous":
            masked[p] = "authenticated" if k else ""
        else:
            masked[p] = (k[:4] + "…" + k[-4:]) if len(k) > 10 else ("configured" if k else "")
    pub = dict(cfg)
    pub["apiKeys"] = masked
    return pub


def _http_json(url: str, payload: Optional[Dict[str, Any]] = None, headers: Optional[Dict[str, str]] = None, timeout: float = 20.0) -> Any:
    hdrs = {"Content-Type": "application/json", **(headers or {})}
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=hdrs, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", errors="replace"))


def probe_providers() -> Dict[str, Any]:
    cfg = _load_config()
    providers: List[Dict[str, Any]] = []

    torch_cuda = False
    device_name = "CPU"
    try:
        import torch  # type: ignore
        torch_cuda = bool(torch.cuda.is_available())
        if torch_cuda:
            device_name = torch.cuda.get_device_name(0)
    except Exception:
        pass

    providers.append({
        "id": "native",
        "kind": "local",
        "name": "Cosmic Local RTX Planner + Neural Engine",
        "available": True,
        "model": "cosmic-rtx-planner-v3" + (f" ({device_name})" if torch_cuda else ""),
        "detail": f"CUDA={torch_cuda} · Zero-latency local VFX/Physics/Timeline planner & ZMQ Neural Vision",
    })

    # Nous Portal Free Models (default smart cloud provider)
    nous_st = nous_portal_bridge.get_nous_status()
    nous_models = [m["id"] for m in nous_portal_bridge.list_free_models()] if nous_st.get("loggedIn") else list(nous_portal_bridge.PRIORITY_FREE_MODELS)
    providers.append({
        "id": "nous",
        "kind": "cloud",
        "name": "Nous Portal (Free Models · OAuth)",
        "available": bool(nous_st.get("loggedIn")),
        "models": nous_models,
        "model": cfg.get("nousModel") or nous_st.get("defaultModel") or "qwen/qwen4-max:free",
        "account": nous_st.get("account"),
        "proxyRunning": bool(nous_st.get("proxyRunning")),
        "detail": (
            f"Signed in ({nous_st.get('account')}) · {len(nous_models)} free model(s)"
            if nous_st.get("loggedIn")
            else "Sign in via Nous Portal OAuth to unlock free frontier models"
        ),
    })

    # Ollama local server probe
    ollama_models: List[str] = []
    try:
        tags = _http_json(f"{cfg['ollamaUrl'].rstrip('/')}/api/tags", timeout=1.0)
        ollama_models = [m.get("name", "") for m in tags.get("models", []) if m.get("name")]
    except Exception:
        pass
    providers.append({
        "id": "ollama",
        "kind": "local",
        "name": "Ollama Local LLM",
        "available": len(ollama_models) > 0,
        "models": ollama_models,
        "model": cfg.get("ollamaModel") or (ollama_models[0] if ollama_models else ""),
        "detail": f"{len(ollama_models)} model(s) on {cfg['ollamaUrl']}" if ollama_models else f"Not listening on {cfg['ollamaUrl']}",
    })

    # Local OpenAI-Compatible
    compat_models: List[str] = []
    try:
        ms = _http_json(f"{cfg['localOpenAiUrl'].rstrip('/')}/models", timeout=0.8)
        compat_models = [m.get("id", "") for m in ms.get("data", []) if m.get("id")]
    except Exception:
        pass
    providers.append({
        "id": "openai_compat",
        "kind": "local",
        "name": "Local OpenAI-Compatible (LM Studio / vLLM)",
        "available": len(compat_models) > 0,
        "models": compat_models,
        "model": cfg.get("localOpenAiModel") or (compat_models[0] if compat_models else ""),
        "detail": f"{len(compat_models)} model(s) on {cfg['localOpenAiUrl']}" if compat_models else f"Not listening on {cfg['localOpenAiUrl']}",
    })

    for cid, cname, mkey in (
        ("gemini", "Google Gemini API", "geminiModel"),
        ("openai", "OpenAI API", "openaiModel"),
        ("anthropic", "Anthropic Claude API", "anthropicModel"),
        ("openrouter", "OpenRouter Cloud", "openrouterModel"),
    ):
        has_key = bool(_resolve_api_key(cfg, cid))
        providers.append({
            "id": cid,
            "kind": "cloud",
            "name": cname,
            "available": has_key,
            "model": cfg.get(mkey, ""),
            "detail": f"Configured ({cfg.get(mkey, '')})" if has_key else "API key not configured",
        })

    return {
        "status": "success",
        "config": get_public_config(),
        "providers": providers,
    }


def _execute_backend_tool(name: str) -> str:
    if name == "inspect_installed_ae_plugins":
        try:
            from ae_plugin_scanner import scan_ae_plugins  # type: ignore
            res = scan_ae_plugins()
            plugins = [p.get("name") for p in (res.get("plugins") or [])[:25]]
            presets = [p.get("name") for p in (res.get("presets") or [])[:15]]
            return json.dumps({
                "aeVersion": res.get("aeVersion"),
                "pluginCount": res.get("pluginCount"),
                "presetCount": res.get("presetCount"),
                "samplePlugins": plugins,
                "samplePresets": presets,
            })
        except Exception as exc:
            return json.dumps({"error": str(exc)})
    if name == "inspect_hardware_status":
        info: Dict[str, Any] = {}
        try:
            import torch  # type: ignore
            info["cudaAvailable"] = bool(torch.cuda.is_available())
            if info["cudaAvailable"]:
                info["gpuName"] = torch.cuda.get_device_name(0)
        except Exception:
            pass
        try:
            import onnxruntime as ort  # type: ignore
            info["onnxProviders"] = ort.get_available_providers()
        except Exception:
            pass
        return json.dumps(info)
    return json.dumps({"error": f"Unknown tool: {name}"})


def _parse_hermes_tool_markup(text: str) -> Optional[Dict[str, Any]]:
    if "<|tool_call:start|>" not in text:
        return None
    actions: List[Dict[str, Any]] = []
    call_pat = re.compile(r"<\|tool_call:start\|>([^<\s]+)(.*?)<\|tool_call:end\|>", re.DOTALL)
    arg_pat = re.compile(r"<\|tool_arg:start\|>([^<]+)<\|tool_arg:value\|>(.*?)<\|tool_arg:end\|>", re.DOTALL)

    for m in call_pat.finditer(text):
        fn_name = m.group(1).strip()
        body = m.group(2)
        act: Dict[str, Any] = {"type": fn_name}
        for am in arg_pat.finditer(body):
            k = am.group(1).strip()
            raw_v = am.group(2).strip()
            try:
                act[k] = json.loads(raw_v)
            except Exception:
                try:
                    act[k] = float(raw_v) if "." in raw_v else int(raw_v)
                except Exception:
                    act[k] = raw_v
        actions.append(act)

    if not actions:
        return None
    cleaned = call_pat.sub("", text).replace("<|tool_call:start|>", "").replace("<|tool_call:end|>", "").strip()
    if not cleaned:
        names = [str(a.get("name") or a.get("type") or "edit") for a in actions]
        cleaned = f"Executed {len(actions)} action(s): {', '.join(names)}."
    return {"reply": cleaned, "actions": actions}


def _extract_json_block(text: str) -> Dict[str, Any]:
    raw = (text or "").strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", raw, re.DOTALL)
    if fence:
        raw = fence.group(1)
    else:
        brace = re.search(r"(\{.*\})", raw, re.DOTALL)
        if brace:
            candidate = brace.group(1)
            try:
                parsed = json.loads(candidate)
                if isinstance(parsed, dict) and ("reply" in parsed or "actions" in parsed):
                    return {
                        "reply": str(parsed.get("reply") or ""),
                        "actions": parsed.get("actions", []) if isinstance(parsed.get("actions"), list) else [],
                    }
            except Exception:
                pass
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict) and ("reply" in parsed or "actions" in parsed):
            return {
                "reply": str(parsed.get("reply", "")),
                "actions": parsed.get("actions", []) if isinstance(parsed.get("actions"), list) else [],
            }
    except Exception:
        pass
    markup = _parse_hermes_tool_markup(raw)
    if markup is not None:
        return markup
    return {"reply": (text or "").strip(), "actions": []}


def _run_native_local_planner(prompt: str, context: Dict[str, Any]) -> Dict[str, Any]:
    p = prompt.lower().strip()
    actions: List[Dict[str, Any]] = []
    notes: List[str] = []

    selected = context.get("selectedClip") or {}
    layer_name = selected.get("name") or "selected layer"

    if any(k in p for k in ("isolate background", "remove background", "roto", "cutout", "cut out", "subject", "segment")):
        actions.append({
            "type": "apply_effect",
            "name": "Roto Brush / AI Isolate Background",
            "params": {"softness": 3.0, "threshold": 50.0, "feather": 2.0, "invertMatte": 0},
        })
        notes.append(f"Applied RTX Neural **Roto Brush / AI Isolate Background** onto `{layer_name}`.")

    if any(k in p for k in ("green screen", "greenscreen", "chroma", "keylight", "key out", "keying", "blue screen")):
        is_blue = "blue" in p
        color = "#0047bb" if is_blue else "#00b140"
        actions.append({
            "type": "apply_effect",
            "name": "Keylight 1.2",
            "params": {"tolerance": 38, "feather": 14, "despill": 65, "choke": 0, "invertMatte": 0},
            "colorParams": {"screenColor": color},
        })
        notes.append(f"Applied real-time GPU **Keylight 1.2** ({'Blue' if is_blue else 'Green'} Screen spill suppression) to `{layer_name}`.")

    if any(k in p for k in ("glow", "bloom", "neon", "halate")):
        actions.append({"type": "apply_effect", "name": "Glow", "params": {"threshold": 55, "radius": 24, "intensity": 1.6}})
        notes.append("Added GPU HDR Bloom **Glow**.")

    if any(k in p for k in ("drop shadow", "shadow")):
        actions.append({"type": "apply_effect", "name": "Drop Shadow", "params": {"opacity": 78, "distance": 18, "softness": 14, "direction": 135}})
        notes.append("Added GPU **Drop Shadow**.")

    if any(k in p for k in ("particle", "spark", "bokeh")):
        actions.append({"type": "apply_effect", "name": "Particle Playground", "params": {"birthRate": 95, "velocity": 48, "size": 10}})
        notes.append("Added **Particle Playground** GPU emitter.")

    if any(k in p for k in ("shatter", "shatter glass", "explode")):
        actions.append({"type": "apply_effect", "name": "Shatter", "params": {"force": 48, "repetitions": 14, "gravity": 40}})
        notes.append("Added **Shatter** voronoi fracture effect.")

    if any(k in p for k in ("physics", "gravity", "bounce", "rigid body", "fall")):
        actions.append({"type": "set_physics", "enabled": True, "bodyType": "dynamic", "gravityY": 1100, "bounce": 0.72, "friction": 0.18, "initialVx": 90, "initialVy": -100, "angularVelocity": 35})
        actions.append({"type": "open_panel", "panelId": "physics"})
        notes.append(f"Enabled 2D Rigid-Body **Physics & Simulation** (gravity + bounce) on `{layer_name}`.")

    if any(k in p for k in ("blur", "defocus", "soften")):
        if "directional" in p or "motion" in p:
            actions.append({"type": "apply_effect", "name": "Directional Blur", "params": {"angle": 15, "length": 22}})
            notes.append("Added **Directional Blur**.")
        else:
            actions.append({"type": "apply_effect", "name": "Gaussian Blur", "params": {"blurriness": 14}})
            notes.append("Added GPU separable **Gaussian Blur**.")

    if any(k in p for k in ("noir", "cinematic", "dark", "moody", "contrast", "grade", "lut", "teal")):
        actions.append({
            "type": "color_grade",
            "exposure": -0.15 if "noir" in p or "dark" in p else 0.2,
            "contrast": 1.32,
            "saturation": 0.72 if "noir" in p else 1.15,
            "vignette": 0.42,
            "glowIntensity": 0.45,
        })
        notes.append("Applied Noir cinematic grading curve.")

    if any(k in p for k in ("glitch", "chromatic", "rgb split")):
        actions.append({"type": "apply_effect", "name": "Chromatic Aberration", "params": {"intensity": 12, "dispersion": 8}})
        notes.append("Added **Chromatic Aberration**.")

    if any(k in p for k in ("wiggle", "shake", "handheld")):
        actions.append({"type": "set_expression", "property": "position.x", "expression": "wiggle(3, 18)"})
        notes.append("Bound `wiggle(3, 18)` expression to `position.x`.")

    if any(k in p for k in ("add solid", "new solid")):
        actions.append({"type": "add_layer", "kind": "solid", "name": "Noir Solid"})
        notes.append("Created new Solid layer.")
    elif any(k in p for k in ("add text", "new text", "title layer")):
        actions.append({"type": "add_layer", "kind": "text", "name": "Kinetic Title"})
        notes.append("Created new Text layer.")
    elif any(k in p for k in ("adjustment layer", "new adjustment")):
        actions.append({"type": "add_layer", "kind": "adjustment", "name": "Grade Adjustment"})
        notes.append("Created new Adjustment layer.")
    elif any(k in p for k in ("add camera", "new camera", "3d camera")):
        actions.append({"type": "add_layer", "kind": "camera", "name": "3D Camera 50mm"})
        notes.append("Created new 3D Camera layer.")

    if any(k in p for k in ("plugin", "after effects", "aex", "install")):
        actions.append({"type": "open_panel", "panelId": "plugins"})
        notes.append("Opened **AE Plugins & Hub**.")

    if "ram preview" in p:
        actions.append({"type": "ram_preview"})
        notes.append("Triggered GPU RAM Preview pre-bake.")
    elif any(k in p for k in ("export", "render queue", "render video")):
        actions.append({"type": "open_render_queue"})
        notes.append("Opened Export / Render Queue.")

    if not notes:
        reply = (
            f"Ready on RTX Local Agent (`{layer_name}`). Sign in to Nous Portal above for free frontier reasoning models, "
            "or ask me to isolate backgrounds, key green screen, apply Glow/Shatter/Particles/Physics, add wiggle expressions, or export."
        )
    else:
        reply = " ".join(notes)

    return {"reply": reply, "actions": actions}


def _call_nous(
    cfg: Dict[str, Any],
    prompt: str,
    context: Dict[str, Any],
    history: Optional[List[Dict[str, str]]] = None,
    model_override: Optional[str] = None,
) -> Dict[str, Any]:
    model = model_override or cfg.get("nousModel") or "qwen/qwen4-max:free"
    messages: List[Dict[str, Any]] = [{"role": "system", "content": SYSTEM_PROMPT}]
    if history:
        for msg in history[-8:]:
            role = msg.get("role")
            content = str(msg.get("text") or msg.get("content") or "").strip()
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content[:2000]})
    user_msg = f"Context: {json.dumps(context, ensure_ascii=False)[:4000]}\n\nUser request: {prompt}"
    messages.append({"role": "user", "content": user_msg})

    tool_trace: List[str] = []
    chosen_model = model
    needs_inspection = any(
        k in prompt.lower()
        for k in ("plugin", "installed", "hardware", "gpu", "vram", "audit", "system", "spec", "device")
    )
    for _round in range(2):
        res = nous_portal_bridge.chat_completion(
            messages=messages,
            model=chosen_model,
            tools=(AGENT_TOOLS if (_round == 0 and needs_inspection) else None),
        )
        if not res.get("ok"):
            raise RuntimeError(res.get("error") or "Nous chat failed")
        chosen_model = res.get("model") or chosen_model
        choice = res["choice"]
        msg_obj = choice.get("message") or {}
        tool_calls = msg_obj.get("tool_calls") or []
        if tool_calls and _round == 0:
            messages.append({
                "role": "assistant",
                "content": msg_obj.get("content") or "",
                "tool_calls": tool_calls,
            })
            for tc in tool_calls:
                fn = (tc.get("function") or {}).get("name") or ""
                tool_trace.append(fn)
                result_str = _execute_backend_tool(fn)
                messages.append({
                    "role": "tool",
                    "tool_call_id": tc.get("id") or fn,
                    "content": result_str,
                })
            continue
        parsed = _extract_json_block(str(msg_obj.get("content") or ""))
        parsed["model"] = chosen_model
        parsed["toolTrace"] = tool_trace
        return parsed

    raise RuntimeError("Nous agent exceeded tool rounds")


def _call_gemini(cfg: Dict[str, Any], prompt: str, context: Dict[str, Any]) -> Dict[str, Any]:
    key = _resolve_api_key(cfg, "gemini")
    model = cfg.get("geminiModel") or "gemini-2.5-flash"
    user_msg = f"Context: {json.dumps(context, ensure_ascii=False)[:3000]}\n\nUser request: {prompt}"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
    resp = _http_json(
        url,
        {
            "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "contents": [{"role": "user", "parts": [{"text": user_msg}]}],
            "generationConfig": {"temperature": 0.3, "responseMimeType": "application/json"},
        },
        timeout=25.0,
    )
    txt = resp["candidates"][0]["content"]["parts"][0]["text"]
    return _extract_json_block(txt)


def _call_openai_style(url: str, key: str, model: str, prompt: str, context: Dict[str, Any]) -> Dict[str, Any]:
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    user_msg = f"Context: {json.dumps(context, ensure_ascii=False)[:3000]}\n\nUser request: {prompt}"
    resp = _http_json(
        f"{url.rstrip('/')}/chat/completions",
        {
            "model": model,
            "temperature": 0.3,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_msg},
            ],
        },
        headers=headers,
        timeout=25.0,
    )
    txt = resp["choices"][0]["message"]["content"]
    return _extract_json_block(txt)


def _call_anthropic(cfg: Dict[str, Any], prompt: str, context: Dict[str, Any]) -> Dict[str, Any]:
    key = _resolve_api_key(cfg, "anthropic")
    model = cfg.get("anthropicModel") or "claude-sonnet-4-20250514"
    user_msg = f"Context: {json.dumps(context, ensure_ascii=False)[:3000]}\n\nUser request: {prompt}"
    resp = _http_json(
        "https://api.anthropic.com/v1/messages",
        {
            "model": model,
            "max_tokens": 1024,
            "system": SYSTEM_PROMPT,
            "messages": [{"role": "user", "content": user_msg}],
        },
        headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
        timeout=25.0,
    )
    txt = "".join(b.get("text", "") for b in resp.get("content", []) if b.get("type") == "text")
    return _extract_json_block(txt)


def _call_ollama(cfg: Dict[str, Any], model: str, prompt: str, context: Dict[str, Any]) -> Dict[str, Any]:
    user_msg = f"Context: {json.dumps(context, ensure_ascii=False)[:3000]}\n\nUser request: {prompt}"
    resp = _http_json(
        f"{cfg['ollamaUrl'].rstrip('/')}/api/chat",
        {
            "model": model,
            "stream": False,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_msg},
            ],
        },
        timeout=30.0,
    )
    txt = resp.get("message", {}).get("content", "")
    return _extract_json_block(txt)


def run_agent_chat(
    prompt: str,
    context: Optional[Dict[str, Any]] = None,
    mode: Optional[str] = None,
    provider: Optional[str] = None,
    history: Optional[List[Dict[str, str]]] = None,
    model_override: Optional[str] = None,
) -> Dict[str, Any]:
    t0 = time.perf_counter()
    cfg = _load_config()
    ctx = context or {}
    chosen_mode = mode or cfg.get("mode", "hybrid")

    cloud_pref = (
        provider
        if provider in ("nous", "gemini", "openai", "anthropic", "openrouter")
        else cfg.get("preferredCloudProvider", "nous")
    )
    local_pref = (
        provider
        if provider in ("native", "ollama", "openai_compat")
        else cfg.get("preferredLocalProvider", "native")
    )

    cloud_key = _resolve_api_key(cfg, cloud_pref)
    local_vision_intent = any(
        k in prompt.lower()
        for k in ("isolate background", "remove background", "roto", "keylight", "green screen", "blue screen", "ram preview")
    )

    used = "native"
    used_model = "cosmic-rtx-planner-v3"
    tool_trace: List[str] = []
    fallback_note = None
    out: Optional[Dict[str, Any]] = None

    try:
        should_call_cloud = chosen_mode == "cloud" or (
            chosen_mode == "hybrid" and cloud_key and not local_vision_intent
        )
        if chosen_mode == "cloud" and not cloud_key:
            raise RuntimeError(f"Cloud provider '{cloud_pref}' is not authenticated/configured.")

        if should_call_cloud:
            if cloud_pref == "nous":
                out = _call_nous(cfg, prompt, ctx, history=history, model_override=model_override)
                used_model = out.get("model") or model_override or cfg.get("nousModel", "qwen/qwen4-max:free")
                tool_trace = out.get("toolTrace") or []
                used = f"cloud:nous:{used_model}"
            elif cloud_pref == "gemini":
                out = _call_gemini(cfg, prompt, ctx)
                used = "cloud:gemini"
                used_model = cfg.get("geminiModel", "gemini-2.5-flash")
            elif cloud_pref == "openai":
                out = _call_openai_style("https://api.openai.com/v1", cloud_key, cfg.get("openaiModel", "gpt-4o-mini"), prompt, ctx)
                used = "cloud:openai"
                used_model = cfg.get("openaiModel", "gpt-4o-mini")
            elif cloud_pref == "openrouter":
                out = _call_openai_style("https://openrouter.ai/api/v1", cloud_key, cfg.get("openrouterModel", "google/gemini-2.5-flash"), prompt, ctx)
                used = "cloud:openrouter"
                used_model = cfg.get("openrouterModel", "google/gemini-2.5-flash")
            elif cloud_pref == "anthropic":
                out = _call_anthropic(cfg, prompt, ctx)
                used = "cloud:anthropic"
                used_model = cfg.get("anthropicModel", "claude-sonnet-4-20250514")
    except Exception as exc:
        fallback_note = f"Cloud {cloud_pref} fallback to local ({exc})"

    if out is None:
        if local_pref == "ollama":
            model = cfg.get("ollamaModel", "")
            if not model:
                try:
                    tags = _http_json(f"{cfg['ollamaUrl'].rstrip('/')}/api/tags", timeout=1.0)
                    models = [m.get("name", "") for m in tags.get("models", []) if m.get("name")]
                    model = models[0] if models else ""
                except Exception:
                    model = ""
            if model:
                try:
                    out = _call_ollama(cfg, model, prompt, ctx)
                    used = f"local:ollama:{model}"
                    used_model = model
                except Exception as exc:
                    fallback_note = f"Ollama fallback to native ({exc})"
        elif local_pref == "openai_compat":
            model = cfg.get("localOpenAiModel") or "local-model"
            try:
                out = _call_openai_style(cfg["localOpenAiUrl"], "lm-studio", model, prompt, ctx)
                used = f"local:openai_compat:{model}"
                used_model = model
            except Exception as exc:
                fallback_note = f"Local LLM fallback to native ({exc})"

    if out is None:
        out = _run_native_local_planner(prompt, ctx)
        used = "local:rtx-native"
        used_model = "cosmic-rtx-planner-v3"

    return {
        "status": "success",
        "mode": chosen_mode,
        "providerUsed": used,
        "model": used_model,
        "toolTrace": tool_trace,
        "fallbackNote": fallback_note,
        "latencyMs": round((time.perf_counter() - t0) * 1000.0, 2),
        "reply": out.get("reply", ""),
        "actions": out.get("actions", []),
    }
