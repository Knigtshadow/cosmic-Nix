#!/usr/bin/env python3
"""
Cosmic Nix — Standalone Clean-Room Backend Verification Suite
Validates project, media, effects, standalone render capabilities, and ML routes
with zero proprietary host dependencies.
"""

import sys
import server

results = []


def check(name: str, condition: bool, detail: str = ""):
    status = "PASS" if condition else "FAIL"
    results.append((name, condition, detail))
    print(f"  [{status}] {name}" + (f" — {detail}" if detail else ""))


with server.app.test_client() as client:
    r = client.get("/api/render/capabilities")
    d = r.get_json() or {}
    caps = d.get("capabilities", {})
    check("render/capabilities (GET)", d.get("success") is True)
    check("  standalone renderer flag", caps.get("standalone") is True)
    check("  no Adobe host dependency", "ae_render" not in caps and "ae_path" not in caps)

    r = client.get("/api/effects/list")
    d = r.get_json() or {}
    check("effects/list (GET)", r.status_code == 200 and bool(d))

    r = client.get("/api/ml/capabilities")
    d = r.get_json() or {}
    check("ml/capabilities (GET)", r.status_code == 200 and d.get("success") is True and "models" in d)

    r = client.get("/api/ai/features")
    d = r.get_json() or {}
    check("ai/features (GET)", r.status_code == 200 and bool(d))

passed = sum(1 for _, ok, _ in results if ok)
failed = len(results) - passed
print(f"\nSummary: {passed}/{len(results)} checks passed.")
sys.exit(1 if failed else 0)
