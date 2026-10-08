"""Local HTTP API for the UI Update Engine.

Documented JSON interface on localhost for programmatic callers.
No cloud dependency. No external network calls.
"""
import json
import sys
import tempfile
from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from typing import Dict, Optional
from urllib.parse import urlparse, parse_qs

from . import __version__, config, store
from .adapters import detect_adapter
from .analysis import analyse_project
from .backup import list_backups, rollback
from .history import summary_stats
from .intake import create_update, import_archive, import_directory, import_file, scan_workspace
from .models import Status
from .pipeline import run_pipeline
from .planner import create_plan, plan_summary
from .report import generate_dashboard_report, generate_update_report
from .validate import validate_all, validation_summary


class APIHandler(BaseHTTPRequestHandler):
    """JSON API handler."""

    def log_message(self, format, *args):
        """Suppress default logging."""
        pass

    def _send_json(self, data, status=200):
        body = json.dumps(data, indent=2, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, message, status=400):
        self._send_json({"error": message}, status)

    def _send_html(self, content, status=200):
        body = content.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        qs = parse_qs(parsed.query)

        if path == "/app":
            app = config.WORKSPACE / "updater-frontend" / "index.html"
            if not app.is_file():
                self._send_error("updater dashboard is unavailable", 404)
                return
            self._send_html(app.read_text(encoding="utf-8"))
        elif path == "/":
            self._send_json({
                "name": "UI Update Engine",
                "version": __version__,
                "endpoints": [
                    "GET  /health",
                    "GET  /app",
                    "GET  /dashboard",
                    "GET  /updates",
                    "GET  /updates/<id>",
                    "GET  /projects",
                    "GET  /projects/<id>",
                    "GET  /backups",
                    "POST /import",
                    "POST /analyse",
                    "POST /plan",
                    "POST /apply",
                    "POST /validate",
                    "POST /pipeline",
                    "POST /rollback",
                ],
            })
        elif path == "/health":
            self._send_json({"status": "ok", "version": __version__})
        elif path == "/dashboard":
            self._send_json(summary_stats())
        elif path == "/updates":
            updates = store.list_updates()
            self._send_json([u.to_dict() for u in updates])
        elif path.startswith("/updates/"):
            uid = path.split("/")[-1]
            upd = store.load_update(uid)
            if not upd:
                self._send_error("update not found", 404)
                return
            self._send_json(upd.to_dict())
        elif path == "/projects":
            projects = store.list_projects()
            self._send_json([p.to_dict() for p in projects])
        elif path.startswith("/projects/"):
            pid = path.split("/")[-1]
            proj = store.load_project(pid)
            if not proj:
                self._send_error("project not found", 404)
                return
            self._send_json(proj.to_dict())
        elif path == "/backups":
            self._send_json(list_backups())
        elif path == "/scan":
            files = scan_workspace()
            from .intake import intake_summary
            self._send_json(intake_summary())
        else:
            self._send_error("not found", 404)

    def _handle_file_upload(self):
        """Handle multipart file upload for the import endpoint."""
        content_type = self.headers.get("Content-Type", "")
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            self._send_error("invalid Content-Length", 400)
            return
        if not length or length > config.MAX_ARCHIVE_BYTES:
            self._send_error("invalid or oversized upload", 413)
            return

        # Python 3.14 removed cgi.  Parse the multipart payload using the
        # supported email parser and only retain the file field.
        from email.parser import BytesParser
        from email.policy import default
        body = self.rfile.read(length)
        try:
            message = BytesParser(policy=default).parsebytes(
                f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode()
                + body
            )
            file_item = next(
                (part for part in message.iter_parts()
                 if part.get_param("name", header="content-disposition") == "file"),
                None,
            )
        except (TypeError, ValueError):
            self._send_error("invalid multipart upload", 400)
            return
        if file_item is None:
            self._send_error("no file in upload")
            return

        filename = Path(file_item.get_filename() or "").name
        if not filename:
            self._send_error("no filename")
            return

        payload = file_item.get_payload(decode=True) or b""
        if len(payload) > config.MAX_FILE_BYTES:
            self._send_error("uploaded file is too large", 413)
            return

        suffix = Path(filename).suffix.lower()
        with tempfile.TemporaryDirectory(prefix="updater-upload-") as tmp_dir:
            tmp_path = Path(tmp_dir) / filename
            tmp_path.write_bytes(payload)
            # Import the file.
            if suffix.lower() == ".zip":
                files, rejected = import_archive(tmp_path)
            else:
                sf = import_file(tmp_path)
                files = [sf] if sf else []

            if not files:
                self._send_error("no supported files in upload")
                return

            update = create_update(filename, files, filename)
            self._send_json(update.to_dict())

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"

        # Handle multipart file upload.
        content_type = self.headers.get("Content-Type", "")
        if path == "/import" and content_type.startswith("multipart/form-data"):
            self._handle_file_upload()
            return

        # Read body.
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length) if length else b""
        try:
            data = json.loads(body) if body else {}
        except json.JSONDecodeError:
            self._send_error("invalid JSON body")
            return

        if path == "/import":
            source = data.get("source", "")
            if not source:
                self._send_error("source required")
                return
            src = Path(source)
            if src.is_file() and src.suffix.lower() == ".zip":
                files, rejected = import_archive(src)
            elif src.is_file():
                sf = import_file(src)
                files = [sf] if sf else []
            elif src.is_dir():
                files = import_directory(src)
            else:
                self._send_error(f"source not found: {source}")
                return
            update = create_update(src.name, files, str(src))
            self._send_json(update.to_dict())

        elif path == "/analyse":
            root = data.get("root", "")
            if not root:
                self._send_error("root required")
                return
            try:
                project, arch = analyse_project(Path(root), data.get("name", ""))
                self._send_json(project.to_dict())
            except Exception as e:
                self._send_error(str(e))

        elif path == "/plan":
            uid = data.get("update_id", "")
            pid = data.get("project_id", "")
            if not uid or not pid:
                self._send_error("update_id and project_id required")
                return
            upd = store.load_update(uid)
            proj = store.load_project(pid)
            if not upd or not proj:
                self._send_error("update or project not found", 404)
                return
            root = Path(proj.root)
            adapter, _ = detect_adapter(root)
            if not adapter:
                self._send_error("no adapter detected")
                return
            arch = adapter.analyse(root)
            plan = create_plan(upd, proj, arch, adapter)
            self._send_json(plan.to_dict())

        elif path == "/apply":
            uid = data.get("update_id", "")
            if not uid:
                self._send_error("update_id required")
                return
            upd = store.load_update(uid)
            plan = store.latest_plan_for(uid)
            if not upd or not plan:
                self._send_error("update or plan not found", 404)
                return
            proj = store.load_project(plan.project_id)
            if not proj:
                self._send_error("project not found", 404)
                return
            from .apply import apply_plan, can_apply
            can, reason = can_apply(plan)
            if not can:
                self._send_error(reason, 403)
                return
            success, messages = apply_plan(plan, Path(proj.root))
            self._send_json({"success": success, "messages": messages})

        elif path == "/validate":
            uid = data.get("update_id", "")
            if not uid:
                self._send_error("update_id required")
                return
            upd = store.load_update(uid)
            plan = store.latest_plan_for(uid)
            if not upd or not plan:
                self._send_error("update or plan not found", 404)
                return
            proj = store.load_project(plan.project_id)
            if not proj:
                self._send_error("project not found", 404)
                return
            root = Path(proj.root)
            adapter, _ = detect_adapter(root)
            arch = adapter.analyse(root) if adapter else {}
            results = validate_all(proj, arch, plan)
            self._send_json([r.to_dict() for r in results])

        elif path == "/pipeline":
            source = data.get("source", "")
            if not source:
                self._send_error("source required")
                return
            project_root = data.get("project_root", "")
            update, plan, messages = run_pipeline(
                Path(source),
                Path(project_root) if project_root else None,
                auto_apply=not data.get("dry_run", False),
            )
            self._send_json({
                "update": update.to_dict() if update else None,
                "plan": plan.to_dict() if plan else None,
                "messages": messages,
            })

        elif path == "/rollback":
            uid = data.get("update_id", "")
            if not uid:
                self._send_error("update_id required")
                return
            upd = store.load_update(uid)
            plan = store.latest_plan_for(uid)
            if not upd or not plan:
                self._send_error("update or plan not found", 404)
                return
            proj = store.load_project(plan.project_id)
            if not proj:
                self._send_error("project not found", 404)
                return
            backup_dir = data.get("backup_dir", "")
            ok = rollback(plan, Path(proj.root), Path(backup_dir) if backup_dir else None)
            self._send_json({"success": ok})

        else:
            self._send_error("not found", 404)


def serve(host: str = config.DEFAULT_HOST, port: int = config.DEFAULT_PORT):
    """Start the HTTP API server."""
    server = HTTPServer((host, port), APIHandler)
    print(f"UI Update Engine API listening on http://{host}:{port}")
    print(f"Version: {__version__}")
    print("Press Ctrl+C to stop")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped")
        server.server_close()
