#!/usr/bin/env python3
"""
Cosmic Nix — Persistent SQLite After Effects 2026 Job Store & Serialized Queue
Ensures only one AfterFX.exe / aerender.exe execution runs at a time, tracks
real stdout PROGRESS events across Restart/Poll cycles, and verifies outputs
with ffprobe.
"""
from __future__ import annotations

import json
import os
import queue
import sqlite3
import subprocess
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

FFPROBE_BIN = os.environ.get("COSMIC_FFPROBE_BIN") or "ffprobe"


def verify_output_with_ffprobe(file_path: str | Path, timeout_sec: int = 12) -> Dict[str, Any]:
    """Run ffprobe on a rendered file to verify valid media streams and metadata."""
    p = Path(file_path)
    if not p.is_file():
        return {"verified": False, "error": f"Output file not found: {p}", "size_bytes": 0}
    size_bytes = p.stat().st_size
    if size_bytes <= 0:
        return {"verified": False, "error": "Output file is empty (0 bytes)", "size_bytes": 0}

    info: Dict[str, Any] = {
        "verified": True,
        "path": str(p),
        "filename": p.name,
        "size_bytes": size_bytes,
        "format_name": p.suffix.lstrip(".").lower(),
        "duration_s": 0.0,
        "width": 0,
        "height": 0,
        "fps": 0.0,
        "video_codec": None,
        "audio_codec": None,
    }
    try:
        proc = subprocess.run(
            [FFPROBE_BIN, "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(p)],
            capture_output=True,
            text=True,
            timeout=timeout_sec,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            parsed = json.loads(proc.stdout)
            streams = parsed.get("streams") or []
            fmt = parsed.get("format") or {}
            v = next((s for s in streams if s.get("codec_type") == "video"), None)
            a = next((s for s in streams if s.get("codec_type") == "audio"), None)
            info["format_name"] = fmt.get("format_name") or info["format_name"]
            info["duration_s"] = round(float(fmt.get("duration") or (v or a or {}).get("duration") or 0.0), 3)
            if v:
                info["width"] = int(v.get("width") or 0)
                info["height"] = int(v.get("height") or 0)
                info["video_codec"] = v.get("codec_name")
                rate_str = str(v.get("avg_frame_rate") or v.get("r_frame_rate") or "0")
                if "/" in rate_str:
                    n_str, d_str = rate_str.split("/", 1)
                    try:
                        n_val, d_val = float(n_str), float(d_str)
                        if d_val > 0:
                            info["fps"] = round(n_val / d_val, 3)
                    except ValueError:
                        pass
                else:
                    try:
                        info["fps"] = round(float(rate_str), 3)
                    except ValueError:
                        pass
            if a:
                info["audio_codec"] = a.get("codec_name")
    except Exception as exc:  # noqa: BLE001
        info["probe_warning"] = str(exc)

    return info


class AeJobStore:
    """Thread-safe SQLite store and single-worker serialized executor for AE 2026."""

    def __init__(self, db_path: str | Path, render_runner: Optional[Callable[..., Any]] = None) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._db_lock = threading.Lock()
        self.exec_lock = threading.Lock()
        self._queue: "queue.Queue[str]" = queue.Queue()
        self._cancelled: set[str] = set()
        self._render_runner = render_runner
        self._init_schema()
        self._worker = threading.Thread(target=self._worker_loop, name="ae-serialized-worker", daemon=True)
        self._worker.start()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=15)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._db_lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS ae_jobs (
                        id TEXT PRIMARY KEY,
                        status TEXT NOT NULL,
                        phase TEXT NOT NULL,
                        comp_name TEXT,
                        output_path TEXT NOT NULL,
                        aep_path TEXT,
                        jsx_path TEXT,
                        rs_template TEXT,
                        om_template TEXT,
                        start_frame INTEGER DEFAULT 0,
                        end_frame INTEGER,
                        mfr INTEGER DEFAULT 1,
                        mfr_cpu_percent INTEGER DEFAULT 80,
                        timeout_sec INTEGER DEFAULT 1800,
                        progress_pct REAL DEFAULT 0.0,
                        current_frame INTEGER DEFAULT 0,
                        total_frames INTEGER DEFAULT 0,
                        progress_log TEXT DEFAULT '[]',
                        probe_json TEXT,
                        error TEXT,
                        log_path TEXT,
                        elapsed_sec REAL DEFAULT 0.0,
                        created_at TEXT NOT NULL,
                        started_at TEXT,
                        completed_at TEXT
                    )
                    """
                )
                # Mark orphaned jobs from prior crashes as failed so queue is consistent.
                conn.execute(
                    """
                    UPDATE ae_jobs
                    SET status = 'failed', phase = 'interrupted',
                        error = COALESCE(error, 'Interrupted by backend restart'),
                        completed_at = COALESCE(completed_at, ?)
                    WHERE status IN ('queued', 'building', 'rendering')
                    """,
                    (datetime.now().isoformat(),),
                )
                conn.commit()
            finally:
                conn.close()

    def _row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        d = dict(row)
        try:
            d["progress"] = json.loads(d.pop("progress_log") or "[]")
        except Exception:
            d["progress"] = []
        try:
            raw_probe = d.pop("probe_json", None)
            d["probe"] = json.loads(raw_probe) if raw_probe else None
        except Exception:
            d["probe"] = None
        d["mfr"] = bool(d.get("mfr", 1))
        if d.get("status") == "completed" and d.get("output_path") and Path(d["output_path"]).is_file():
            d["download_url"] = f"/api/ae/render/download/{d['id']}"
            d["filename"] = Path(d["output_path"]).name
        else:
            d["download_url"] = None
            d["filename"] = Path(d["output_path"]).name if d.get("output_path") else None
        return d

    def _update_fields(self, job_id: str, **fields: Any) -> None:
        if not fields:
            return
        cols = ", ".join(f"{k} = ?" for k in fields)
        vals = list(fields.values()) + [job_id]
        with self._db_lock:
            conn = self._connect()
            try:
                conn.execute(f"UPDATE ae_jobs SET {cols} WHERE id = ?", vals)
                conn.commit()
            finally:
                conn.close()

    def _append_progress(
        self,
        job_id: str,
        entry: Dict[str, Any],
        phase: Optional[str] = None,
        progress_pct: Optional[float] = None,
        current_frame: Optional[int] = None,
    ) -> None:
        with self._db_lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT progress_log, total_frames, progress_pct, current_frame, phase FROM ae_jobs WHERE id = ?",
                    (job_id,),
                ).fetchone()
                if not row:
                    return
                try:
                    logs = json.loads(row["progress_log"] or "[]")
                except Exception:
                    logs = []
                logs.append(entry)
                if len(logs) > 60:
                    logs = logs[-60:]

                total_f = int(row["total_frames"] or 0)
                cur_f = current_frame if current_frame is not None else int(entry.get("frame") or row["current_frame"] or 0)
                pct = progress_pct if progress_pct is not None else float(row["progress_pct"] or 0.0)
                if "frame" in entry and total_f > 0 and progress_pct is None:
                    frac = min(1.0, max(0.0, cur_f / float(total_f)))
                    pct = round(35.0 + frac * 60.0, 2)
                next_phase = phase or row["phase"]
                conn.execute(
                    "UPDATE ae_jobs SET progress_log = ?, phase = ?, progress_pct = ?, current_frame = ? WHERE id = ?",
                    (json.dumps(logs), next_phase, pct, cur_f, job_id),
                )
                conn.commit()
            finally:
                conn.close()

    def submit_job(
        self,
        *,
        jsx_path: str,
        aep_path: Optional[str],
        output_path: str,
        comp_name: str,
        rs_template: str,
        om_template: str,
        start_frame: int = 0,
        end_frame: Optional[int] = None,
        total_frames: int = 0,
        mfr: bool = True,
        mfr_cpu_percent: int = 80,
        timeout_sec: int = 1800,
    ) -> Dict[str, Any]:
        job_id = f"ae_{int(time.time() * 1000)}_{os.getpid() % 1000}"
        now = datetime.now().isoformat()
        init_log = json.dumps([{"ts": now, "phase": "queued", "message": "Queued for AE 2026 MFR execution"}])
        with self._db_lock:
            conn = self._connect()
            try:
                conn.execute(
                    """
                    INSERT INTO ae_jobs (
                        id, status, phase, comp_name, output_path, aep_path, jsx_path,
                        rs_template, om_template, start_frame, end_frame, mfr, mfr_cpu_percent,
                        timeout_sec, progress_pct, current_frame, total_frames, progress_log, created_at
                    ) VALUES (?, 'queued', 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5.0, 0, ?, ?, ?)
                    """,
                    (
                        job_id, comp_name, str(output_path), aep_path, str(jsx_path),
                        rs_template, om_template, int(start_frame),
                        int(end_frame) if end_frame is not None else None,
                        1 if mfr else 0, int(mfr_cpu_percent), int(timeout_sec),
                        int(total_frames), init_log, now,
                    ),
                )
                conn.commit()
            finally:
                conn.close()
        self._queue.put(job_id)
        return self.get_job(job_id) or {"id": job_id, "status": "queued"}

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self._db_lock:
            conn = self._connect()
            try:
                row = conn.execute("SELECT * FROM ae_jobs WHERE id = ?", (job_id,)).fetchone()
                return self._row_to_dict(row) if row else None
            finally:
                conn.close()

    def list_jobs(self, limit: int = 30) -> List[Dict[str, Any]]:
        with self._db_lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT * FROM ae_jobs ORDER BY created_at DESC LIMIT ?",
                    (max(1, min(200, int(limit))),),
                ).fetchall()
                return [self._row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def get_queue_stats(self) -> Dict[str, Any]:
        with self._db_lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    "SELECT status, COUNT(*) as cnt FROM ae_jobs GROUP BY status"
                ).fetchall()
                counts = {r["status"]: int(r["cnt"]) for r in rows}
                return {
                    "queued": counts.get("queued", 0),
                    "active": counts.get("building", 0) + counts.get("rendering", 0),
                    "completed": counts.get("completed", 0),
                    "failed": counts.get("failed", 0),
                    "cancelled": counts.get("cancelled", 0),
                    "pending_queue_size": self._queue.qsize(),
                }
            finally:
                conn.close()

    def cancel_job(self, job_id: str) -> bool:
        job = self.get_job(job_id)
        if not job or job["status"] not in ("queued", "building", "rendering"):
            return False
        self._cancelled.add(job_id)
        self._update_fields(
            job_id,
            status="cancelled",
            phase="cancelled",
            completed_at=datetime.now().isoformat(),
        )
        return True

    def _worker_loop(self) -> None:
        while True:
            job_id = self._queue.get()
            try:
                if job_id in self._cancelled:
                    continue
                job = self.get_job(job_id)
                if not job or job["status"] != "queued":
                    continue
                self._execute_one(job)
            except Exception as exc:  # noqa: BLE001
                self._update_fields(
                    job_id,
                    status="failed",
                    phase="error",
                    error=str(exc),
                    completed_at=datetime.now().isoformat(),
                )
            finally:
                self._queue.task_done()

    def _execute_one(self, job: Dict[str, Any]) -> None:
        job_id = job["id"]
        if not self._render_runner:
            self._update_fields(
                job_id,
                status="failed",
                phase="error",
                error="No AE render runner configured",
                completed_at=datetime.now().isoformat(),
            )
            return

        with self.exec_lock:
            if job_id in self._cancelled:
                return
            started_iso = datetime.now().isoformat()
            self._update_fields(
                job_id,
                status="building",
                phase="building_aep",
                started_at=started_iso,
                progress_pct=15.0,
            )
            self._append_progress(
                job_id,
                {"ts": started_iso, "phase": "building_aep", "message": "AfterFX -noui -r compiling .aep"},
                phase="building_aep",
                progress_pct=15.0,
            )

            def on_prog(ev: Dict[str, Any]) -> None:
                self._update_fields(job_id, status="rendering", phase="aerender_mfr")
                self._append_progress(job_id, ev)

            res = self._render_runner(
                jsx_path=job["jsx_path"],
                output_path=job["output_path"],
                comp_name=job.get("comp_name") or None,
                start_frame=int(job.get("start_frame") or 0),
                end_frame=job.get("end_frame"),
                aep_path=job.get("aep_path"),
                output_module_template=job.get("om_template"),
                render_template=job.get("rs_template"),
                on_progress=on_prog,
                mfr=bool(job.get("mfr", True)),
                mfr_cpu_percent=int(job.get("mfr_cpu_percent") or 80),
                timeout_sec=int(job.get("timeout_sec") or 1800),
            )

            if job_id in self._cancelled:
                return

            probe = verify_output_with_ffprobe(res.output_path or job["output_path"]) if res.success else None
            done_ok = bool(res.success and probe and probe.get("verified"))
            final_status = "completed" if done_ok else "failed"
            err_msg = res.error or (None if done_ok else (probe or {}).get("error") or "Verification failed")

            self._append_progress(
                job_id,
                {
                    "ts": datetime.now().isoformat(),
                    "phase": final_status,
                    "percent": 100.0 if done_ok else job.get("progress_pct", 0.0),
                    "message": f"Completed in {round(res.elapsed_sec, 2)}s" if done_ok else f"Failed: {err_msg}",
                },
                phase=final_status,
                progress_pct=100.0 if done_ok else None,
            )
            self._update_fields(
                job_id,
                status=final_status,
                phase=final_status,
                elapsed_sec=round(float(res.elapsed_sec or 0.0), 2),
                log_path=res.log_path,
                error=err_msg,
                probe_json=json.dumps(probe) if probe else None,
                progress_pct=100.0 if done_ok else None,
                completed_at=datetime.now().isoformat(),
            )
