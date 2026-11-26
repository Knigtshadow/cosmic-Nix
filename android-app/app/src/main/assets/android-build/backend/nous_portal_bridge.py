#!/usr/bin/env python3
"""
Nous Portal Free Models & Hermes OAuth Bridge for Cosmic Nix.

Integrates:
- Hermes CLI local proxy on http://127.0.0.1:8645/v1 (attaches portal JWT automatically)
- Nous Portal RFC 8628 Device Authorization Flow (client_id="hermes-cli")
- Live `:free` model catalog discovery & prioritized smart fallback routing
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

HERMES_EXE = Path(os.path.expanduser("~")) / "AppData" / "Local" / "hermes" / "bin" / "hermes.exe"
PROXY_BASE = os.environ.get("COSMIC_NOUS_PROXY_URL", "http://127.0.0.1:8645/v1").rstrip("/")
PORTAL_BASE = "https://portal.nousresearch.com"
DIRECT_API_BASE = "https://inference-api.nousresearch.com/v1"
CLIENT_ID = "hermes-cli"
SCOPE = "inference:invoke"
TOKEN_CACHE_PATH = Path(__file__).resolve().parent / ".nous_oauth_token.json"

PRIORITY_FREE_MODELS = [
    "qwen/qwen4-max:free",
    "meituan/longcat-2.5:free",
    "tencent/hy4-flash:free",
    "upstage/solar-mini4:free",
    "stepfun/step-3.7-flash:free",
]

_models_cache: List[Dict[str, Any]] = []
_models_cache_at: float = 0.0
_last_oauth_poll_at: float = 0.0
_oauth_min_interval: float = 5.0


def _find_hermes_exe() -> Optional[str]:
    if HERMES_EXE.is_file():
        return str(HERMES_EXE)
    which = shutil.which("hermes")
    return which


def _read_cached_token() -> Optional[Dict[str, Any]]:
    if not TOKEN_CACHE_PATH.is_file():
        return None
    try:
        data = json.loads(TOKEN_CACHE_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("access_token"):
            return data
    except Exception:
        pass
    return None


def _save_cached_token(payload: Dict[str, Any]) -> None:
    try:
        payload = dict(payload)
        payload["saved_at"] = time.time()
        TOKEN_CACHE_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    except Exception:
        pass


def _http_json(
    url: str,
    method: str = "GET",
    payload: Optional[Dict[str, Any]] = None,
    headers: Optional[Dict[str, str]] = None,
    timeout: float = 12.0,
) -> Tuple[int, Dict[str, Any]]:
    hdrs = {"Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    body = None
    if payload is not None:
        hdrs["Content-Type"] = "application/json"
        body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as he:
        raw = he.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw) if raw else {"error": he.reason}
        except Exception:
            parsed = {"error": raw or str(he)}
        return he.code, parsed
    except Exception as exc:
        return 0, {"error": str(exc)}


def _probe_hermes_cli_auth() -> Dict[str, Any]:
    exe = _find_hermes_exe()
    if not exe:
        return {"installed": False, "loggedIn": False, "account": None}
    try:
        proc = subprocess.run(
            [exe, "auth", "status", "nous"],
            capture_output=True,
            text=True,
            timeout=6.0,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        out = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        logged_in = "logged in" in out.lower()
        account = None
        for line in out.splitlines():
            if "signed in as" in line.lower():
                m_email = re.search(r"[\w.+-]+@[\w.-]+\.\w+", line)
                if m_email:
                    account = m_email.group(0)
                else:
                    idx = line.lower().find("signed in as")
                    account = line[idx + len("signed in as"):].split(".")[0].strip(" ):\t")
                break
        return {"installed": True, "loggedIn": logged_in, "account": account, "raw": out}
    except Exception as exc:
        return {"installed": True, "loggedIn": False, "account": None, "error": str(exc)}


def _probe_proxy() -> Tuple[bool, int]:
    status, data = _http_json(f"{PROXY_BASE}/models", timeout=2.5)
    if status == 200 and isinstance(data.get("data"), list):
        return True, len(data["data"])
    return False, 0


def ensure_nous_proxy() -> Dict[str, Any]:
    running, count = _probe_proxy()
    if running:
        return {"status": "success", "running": True, "modelCount": count, "proxyUrl": PROXY_BASE}
    exe = _find_hermes_exe()
    if not exe:
        return {"status": "error", "running": False, "message": "hermes CLI not found"}
    try:
        subprocess.Popen(
            [exe, "proxy", "start", "--provider", "nous"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            stdin=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)
            | getattr(subprocess, "DETACHED_PROCESS", 0),
        )
        deadline = time.time() + 6.0
        while time.time() < deadline:
            time.sleep(0.4)
            running, count = _probe_proxy()
            if running:
                return {"status": "success", "running": True, "modelCount": count, "proxyUrl": PROXY_BASE}
        return {"status": "error", "running": False, "message": "Nous proxy started but timed out waiting on :8645"}
    except Exception as exc:
        return {"status": "error", "running": False, "message": str(exc)}


def get_nous_status() -> Dict[str, Any]:
    cli = _probe_hermes_cli_auth()
    proxy_up, proxy_models = _probe_proxy()
    token = _read_cached_token()
    logged_in = bool(cli.get("loggedIn") or proxy_up or (token and token.get("access_token")))
    free_models = list_free_models(force_refresh=False) if logged_in else []
    return {
        "status": "success",
        "hermesInstalled": bool(cli.get("installed")),
        "loggedIn": logged_in,
        "account": cli.get("account") or (token.get("account") if token else None) or ("Nous OAuth Session" if logged_in else None),
        "proxyRunning": proxy_up,
        "proxyUrl": PROXY_BASE,
        "proxyModelCount": proxy_models,
        "freeModelCount": len(free_models),
        "defaultModel": free_models[0]["id"] if free_models else PRIORITY_FREE_MODELS[0],
        "hasDirectToken": bool(token and token.get("access_token")),
    }


def start_device_oauth(open_browser: bool = False) -> Dict[str, Any]:
    global _oauth_min_interval
    status, data = _http_json(
        f"{PORTAL_BASE}/api/oauth/device/code",
        method="POST",
        payload={"client_id": CLIENT_ID, "scope": SCOPE},
        timeout=10.0,
    )
    if status not in (200, 201) or not data.get("device_code"):
        return {
            "status": "error",
            "message": data.get("error_description") or data.get("error") or f"HTTP {status} requesting device code",
        }
    interval = max(5, int(data.get("interval") or 5))
    _oauth_min_interval = float(interval)
    verify_url = data.get("verification_uri_complete") or data.get("verification_uri") or PORTAL_BASE
    if open_browser and verify_url.startswith("https://"):
        try:
            import webbrowser
            webbrowser.open(verify_url)
        except Exception:
            pass
    return {
        "status": "success",
        "device_code": data["device_code"],
        "user_code": data.get("user_code", ""),
        "verification_uri": data.get("verification_uri", PORTAL_BASE),
        "verification_uri_complete": verify_url,
        "expires_in": int(data.get("expires_in") or 600),
        "interval": interval,
    }


def poll_device_oauth(device_code: str) -> Dict[str, Any]:
    global _last_oauth_poll_at, _oauth_min_interval, _models_cache_at
    now = time.time()
    if now - _last_oauth_poll_at < max(4.5, _oauth_min_interval - 0.5):
        return {"status": "pending", "retryAfterSec": round(_oauth_min_interval - (now - _last_oauth_poll_at), 1)}
    _last_oauth_poll_at = now

    status, data = _http_json(
        f"{PORTAL_BASE}/api/oauth/token",
        method="POST",
        payload={
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
            "device_code": device_code,
            "client_id": CLIENT_ID,
        },
        timeout=10.0,
    )
    if status == 200 and data.get("access_token"):
        _save_cached_token(data)
        _models_cache_at = 0.0
        ensure_nous_proxy()
        return {"status": "authorized", "tokenType": data.get("token_type", "Bearer")}
    err = str(data.get("error") or "")
    if err == "slow_down":
        _oauth_min_interval = min(15.0, _oauth_min_interval + 2.0)
        return {"status": "pending", "slowDown": True, "interval": _oauth_min_interval}
    if err == "authorization_pending":
        return {"status": "pending", "interval": _oauth_min_interval}
    if status == 429:
        _oauth_min_interval = min(15.0, _oauth_min_interval + 3.0)
        return {"status": "pending", "rateLimited": True, "interval": _oauth_min_interval}
    return {"status": "error", "message": data.get("error_description") or err or f"HTTP {status}"}


def _is_free_model(item: Dict[str, Any]) -> bool:
    mid = str(item.get("id") or "")
    if ":free" in mid.lower():
        return True
    pricing = item.get("pricing")
    if isinstance(pricing, dict):
        try:
            p_in = float(pricing.get("prompt", 1))
            p_out = float(pricing.get("completion", 1))
            return p_in == 0.0 and p_out == 0.0
        except Exception:
            pass
    return False


def list_free_models(force_refresh: bool = False) -> List[Dict[str, Any]]:
    global _models_cache, _models_cache_at
    if not force_refresh and _models_cache and (time.time() - _models_cache_at) < 120.0:
        return _models_cache

    raw_models: List[Dict[str, Any]] = []
    proxy_up, _ = _probe_proxy()
    if not proxy_up and _find_hermes_exe():
        ensure_nous_proxy()
        proxy_up, _ = _probe_proxy()

    if proxy_up:
        st, data = _http_json(f"{PROXY_BASE}/models", timeout=5.0)
        if st == 200 and isinstance(data.get("data"), list):
            raw_models = data["data"]

    if not raw_models:
        token = _read_cached_token()
        if token and token.get("access_token"):
            st, data = _http_json(
                f"{DIRECT_API_BASE}/models",
                headers={"Authorization": f"Bearer {token['access_token']}"},
                timeout=6.0,
            )
            if st == 200 and isinstance(data.get("data"), list):
                raw_models = data["data"]

    free: List[Dict[str, Any]] = []
    for item in raw_models:
        if not isinstance(item, dict) or not item.get("id"):
            continue
        if _is_free_model(item):
            mid = str(item["id"])
            ctx_len = int(item.get("context_length") or 131072)
            free.append({
                "id": mid,
                "name": str(item.get("name") or mid),
                "contextLength": ctx_len,
                "free": True,
            })

    rank_map = {m: idx for idx, m in enumerate(PRIORITY_FREE_MODELS)}
    free.sort(key=lambda x: (rank_map.get(x["id"], 999), -x["contextLength"], x["id"]))

    if free:
        _models_cache = free
        _models_cache_at = time.time()
    elif not _models_cache:
        return [{"id": m, "name": m, "contextLength": 262144, "free": True} for m in PRIORITY_FREE_MODELS]
    return _models_cache


def chat_completion(
    messages: List[Dict[str, Any]],
    model: Optional[str] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
    temperature: float = 0.25,
    max_tokens: int = 1200,
) -> Dict[str, Any]:
    proxy_up, _ = _probe_proxy()
    token = _read_cached_token()
    if not proxy_up and not (token and token.get("access_token")):
        res = ensure_nous_proxy()
        proxy_up = bool(res.get("running"))

    endpoints: List[Tuple[str, Dict[str, str]]] = []
    if proxy_up:
        endpoints.append((f"{PROXY_BASE}/chat/completions", {"Authorization": "Bearer cosmic-nix-nous"}))
    if token and token.get("access_token"):
        endpoints.append((f"{DIRECT_API_BASE}/chat/completions", {"Authorization": f"Bearer {token['access_token']}"}))

    if not endpoints:
        return {"ok": False, "error": "Nous Portal not signed in or proxy offline"}

    free_list = [m["id"] for m in list_free_models()]
    candidates: List[str] = []
    if model:
        candidates.append(model)
    for m in PRIORITY_FREE_MODELS + free_list:
        if m not in candidates:
            candidates.append(m)

    last_err = "No free model candidates responded"
    for cand_model in candidates[:5]:
        for url, hdrs in endpoints:
            body: Dict[str, Any] = {
                "model": cand_model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
            }
            if tools:
                body["tools"] = tools
                body["tool_choice"] = "auto"

            st, data = _http_json(url, method="POST", payload=body, headers=hdrs, timeout=45.0)
            if st == 200 and isinstance(data.get("choices"), list) and data["choices"]:
                return {
                    "ok": True,
                    "model": cand_model,
                    "choice": data["choices"][0],
                    "usage": data.get("usage"),
                }
            # If tool_choice failed on a model, retry same model without tools parameter
            if tools and st in (400, 422):
                body_no_tools = dict(body)
                body_no_tools.pop("tools", None)
                body_no_tools.pop("tool_choice", None)
                st2, data2 = _http_json(url, method="POST", payload=body_no_tools, headers=hdrs, timeout=45.0)
                if st2 == 200 and isinstance(data2.get("choices"), list) and data2["choices"]:
                    return {
                        "ok": True,
                        "model": cand_model,
                        "choice": data2["choices"][0],
                        "usage": data2.get("usage"),
                    }
            last_err = f"HTTP {st}: {data.get('error') or data}"
    return {"ok": False, "error": last_err}
