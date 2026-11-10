"""Embedded self-tests for the foundation layer.

Run: python -m updater._selftest
"""
import os
import tempfile
import zipfile
from pathlib import Path

from . import security, store
from .models import (Change, Decision, IncomingUpdate, Plan, Project,
                     RiskLevel, SourceFile, Status, Surface)
from .adapters.react_vite import ReactViteAdapter


def test_security_paths():
    root = Path(tempfile.mkdtemp(prefix="upd_root_"))
    (root / "sub").mkdir()
    (root / "sub" / "a.html").write_text("<html></html>", encoding="utf-8")

    # inside -> ok
    p = security.resolve_inside(root, "sub/a.html")
    assert p.name == "a.html", p
    assert security.is_inside(root, "sub/a.html")

    # escapes -> rejected
    for bad in ["../outside.html", "sub/../../outside.html",
                "..", "sub/../../.."]:
        try:
            security.resolve_inside(root, bad)
            raise AssertionError(f"should have rejected {bad!r}")
        except security.SecurityError:
            pass

    # absolute path outside -> rejected
    try:
        security.resolve_inside(root, root.parent / "elsewhere.html")
        raise AssertionError("absolute escape not rejected")
    except security.SecurityError:
        pass

    print("PASS: path containment")


def test_secrets():
    assert security.is_secret_path(Path("x/.env"))
    assert security.is_secret_path(Path("x/.env.local"))
    assert security.is_secret_path(Path("x/server.key"))
    assert security.is_secret_path(Path("x/node_modules/pkg/a.js"))
    assert security.is_secret_path(Path("x/.git/config"))
    assert not security.is_secret_path(Path("x/app.tsx"))
    assert not security.is_secret_path(Path("x/environment.ts"))  # not .env

    txt = 'api_key = "abcdef1234567890"\ntoken: ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345\n'
    red = security.redact(txt)
    assert "abcdef1234567890" not in red, red
    assert "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345" not in red, red
    assert "<redacted" in red

    # a secret file is never read
    d = Path(tempfile.mkdtemp(prefix="upd_sec_"))
    (d / ".env").write_text("SECRET=1", encoding="utf-8")
    assert security.safe_read_text(d / ".env") == ""
    print("PASS: secret handling + redaction")


def test_archive_traversal():
    d = Path(tempfile.mkdtemp(prefix="upd_zip_"))
    z = d / "evil.zip"
    with zipfile.ZipFile(z, "w") as zf:
        zf.writestr("good/file.txt", "hello")
        zf.writestr("../escaped.txt", "bad")
        zf.writestr("/abs.txt", "bad")
        zf.writestr("C:/drive.txt", "bad")
        zf.writestr("a/../../deep.txt", "bad")

    safe, rejected = security.inspect_archive(z)
    assert "good/file.txt" in safe, safe
    assert len(rejected) == 4, rejected
    assert "../escaped.txt" in rejected
    assert "/abs.txt" in rejected
    assert "C:/drive.txt" in rejected

    dest = d / "out"
    written, rej = security.safe_extract_archive(z, dest)
    names = {p.relative_to(dest).as_posix() for p in written}
    assert names == {"good/file.txt"}, names
    assert not (d / "escaped.txt").exists(), "traversal escaped!"
    assert not (d.parent / "escaped.txt").exists(), "traversal escaped parent!"
    print("PASS: zip traversal blocked")


def test_store_roundtrip():
    # redirect config dirs into a temp workspace
    import tempfile as tf
    tmp = Path(tf.mkdtemp(prefix="upd_store_"))
    old = (store.config.PROFILES, store.config.HISTORY, store.config.REPORTS)
    store.config.PROFILES = tmp / "ProjectProfiles"
    store.config.HISTORY = tmp / "UpdateHistory"
    store.config.REPORTS = tmp / "Reports"
    store.config.ALL_DIRS = [store.config.PROFILES, store.config.HISTORY,
                             store.config.REPORTS]
    try:
        store.ensure_dirs()

        proj = Project(project_id="demo", name="Demo", root=str(tmp),
                       adapter="static_design", framework="static")
        store.save_project(proj)
        got = store.load_project("demo")
        assert got and got.name == "Demo" and got.adapter == "static_design"
        assert len(store.list_projects()) == 1
        assert store.find_project_by_root(tmp) is not None

        upd = IncomingUpdate(
            update_id="upd-1", name="n", origin="/x", imported_at=store.now_iso(),
            files=[SourceFile(rel_path="a.html", size=1, sha256="ab", kind="design")],
        )
        store.save_update(upd)
        store.set_status("upd-1", Status.ANALYZING, "started")
        back = store.load_update("upd-1")
        assert back.status == Status.ANALYZING
        assert any("ANALYZING" in n for n in back.notes)

        plan = Plan(plan_id="p1", update_id="upd-1", project_id="demo",
                    created_at=store.now_iso(), strategy="replace",
                    changes=[Change(action="modify", target="a.html",
                                    surface=Surface.DESIGN, risk=RiskLevel.LOW)])
        store.save_plan(plan)
        lp = store.latest_plan_for("upd-1")
        assert lp and lp.plan_id == "p1"
        assert lp.risk == RiskLevel.LOW
        assert lp.to_dict()["risk"] == "LOW"

        # risk inheritance takes the max
        plan.changes.append(Change(action="modify", target="b.ts",
                                   surface=Surface.SOURCE, risk=RiskLevel.CRITICAL))
        assert plan.risk == RiskLevel.CRITICAL

        rp = store.write_report("r1", "# hi")
        assert rp.exists() and rp.read_text(encoding="utf-8") == "# hi"

        # atomic write leaves no .tmp behind
        assert not list(store.config.PROFILES.glob("*.tmp"))
    finally:
        store.config.PROFILES, store.config.HISTORY, store.config.REPORTS = old
    print("PASS: store round-trip")


def test_ids():
    a = store.new_id("upd", "My Design File.html")
    assert a.startswith("upd-") and "My-Design-File" in a, a
    b = store.new_id("upd")
    assert b.startswith("upd-"), b
    assert store._slug("///") == "item"
    print("PASS: id generation")


def test_react_vite_protection():
    root = Path(tempfile.mkdtemp(prefix="upd_react_"))
    frontend = root / "frontend"
    (frontend / "src").mkdir(parents=True)
    (root / "backend" / "static" / "vite").mkdir(parents=True)
    (frontend / "package.json").write_text(
        '{"scripts":{"test:run":"vitest run"},"dependencies":{"react":"1","vite":"1"}}',
        encoding="utf-8",
    )
    (frontend / "vite.config.ts").write_text(
        'export default { build: { outDir: "../backend/static/vite", emptyOutDir: false } }',
        encoding="utf-8",
    )
    adapter = ReactViteAdapter()
    assert adapter.classify_surface(root, "frontend/src/App.tsx") == Surface.SOURCE
    assert adapter.classify_surface(root, "frontend/index.html") == Surface.CONFIG
    assert adapter.classify_surface(root, "backend/static/vite/index.html") == Surface.ARTIFACT
    assert adapter.integration_strategy(None, None) == "plan_only_requires_code_change"
    names = [command.name for command in adapter.validation_commands(root, adapter.analyse(root))]
    assert "frontend-tests" in names
    print("PASS: React/Vite source and artifact protection")


def run_tests():
    test_security_paths()
    test_secrets()
    test_archive_traversal()
    test_store_roundtrip()
    test_ids()
    test_react_vite_protection()
    print("\n===== foundation: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
