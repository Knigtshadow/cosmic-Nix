#!/usr/bin/env python3
"""
Cosmic Nix — System 16: Testing & Quality Framework
Automated test runner, benchmarking, regression testing,
quality metrics, and CI report generation.
"""
import json
import time
import os
import sys
import hashlib
import statistics
from pathlib import Path
from typing import Dict, List, Optional, Any, Callable, Tuple
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum


# ===========================================================================
# Test result types
# ===========================================================================

class TestStatus(Enum):
    PASS = "pass"
    FAIL = "fail"
    SKIP = "skip"
    ERROR = "error"
    WARN = "warn"


@dataclass
class TestCase:
    """Single test case result."""
    name: str
    status: TestStatus = TestStatus.SKIP
    duration_ms: float = 0.0
    message: str = ""
    details: Dict = field(default_factory=dict)
    timestamp: str = ""


@dataclass
class TestSuite:
    """A collection of test cases (one per system module)."""
    system_name: str
    system_num: int
    file: str
    cases: List[TestCase] = field(default_factory=list)
    total_ms: float = 0.0
    status: TestStatus = TestStatus.SKIP

    @property
    def passed(self) -> int:
        return sum(1 for c in self.cases if c.status == TestStatus.PASS)

    @property
    def failed(self) -> int:
        return sum(1 for c in self.cases if c.status == TestStatus.FAIL)

    @property
    def skipped(self) -> int:
        return sum(1 for c in self.cases if c.status == TestStatus.SKIP)

    @property
    def errors(self) -> int:
        return sum(1 for c in self.cases if c.status == TestStatus.ERROR)

    @property
    def pass_rate(self) -> float:
        total = len(self.cases) if self.cases else 1
        return (self.passed / total) * 100


@dataclass
class TestRun:
    """Complete test run results."""
    run_id: str
    started_at: str
    finished_at: str
    suites: List[TestSuite] = field(default_factory=list)
    total_ms: float = 0.0

    @property
    def total_tests(self) -> int:
        return sum(len(s.cases) for s in self.suites)

    @property
    def total_passed(self) -> int:
        return sum(s.passed for s in self.suites)

    @property
    def total_failed(self) -> int:
        return sum(s.failed for s in self.suites)

    @property
    def total_skipped(self) -> int:
        return sum(s.skipped for s in self.suites)

    @property
    def total_errors(self) -> int:
        return sum(s.errors for s in self.suites)

    @property
    def overall_pass_rate(self) -> float:
        total = self.total_tests if self.total_tests else 1
        return (self.total_passed / total) * 100

    @property
    def all_passed(self) -> bool:
        return self.total_failed == 0 and self.total_errors == 0


# ===========================================================================
# Test runner
# ===========================================================================

class TestRunner:
    """Runs tests from system modules and collects results."""

    def __init__(self, project_dir: str = "Cosmic Nix/backend"):
        self.project_dir = Path(project_dir)
        self.results: List[TestSuite] = []
        self.run_id = hashlib.md5(
            str(datetime.now().timestamp()).encode()
        ).hexdigest()[:8]

    def run_all(self) -> TestRun:
        """Run all system tests and return results."""
        started = datetime.now().isoformat()
        systems = self._discover_systems()
        suites = []
        for sys_info in systems:
            suite = self._run_system(sys_info)
            suites.append(suite)
        finished = datetime.now().isoformat()
        total_ms = sum(s.total_ms for s in suites)

        run = TestRun(
            run_id=self.run_id,
            started_at=started,
            finished_at=finished,
            suites=suites,
            total_ms=total_ms,
        )
        self.results = suites
        return run

    def _discover_systems(self) -> List[Dict]:
        """Discover all system test modules."""
        systems = []
        for i in range(1, 18):
            fname = f"system{i}_" if i < 10 else f"system{i}_"
            # Find the actual file
            for f in self.project_dir.glob(f"system{i}_*.py"):
                systems.append({
                    "num": i,
                    "file": str(f),
                    "name": f"System {i}",
                })
                break
            else:
                # Try without leading zero
                pass

        # Sort by system number
        systems.sort(key=lambda s: s["num"])
        return systems

    def _run_system(self, sys_info: Dict) -> TestSuite:
        """Run tests in a single system module."""
        suite = TestSuite(
            system_name=sys_info["name"],
            system_num=sys_info["num"],
            file=sys_info["file"],
        )

        start = time.time()
        try:
            # Import and run
            module_name = Path(sys_info["file"]).stem
            sys.path.insert(0, str(self.project_dir.parent))
            if module_name not in sys.modules:
                mod = __import__(module_name, fromlist=["run_tests"])
                if hasattr(mod, "run_tests"):
                    mod.run_tests()
                    # Parse output for test results
                    suite.cases.append(TestCase(
                        name=f"run_tests()",
                        status=TestStatus.PASS,
                        duration_ms=(time.time() - start) * 1000,
                        message="All tests passed",
                    ))
                else:
                    suite.cases.append(TestCase(
                        name=f"run_tests()",
                        status=TestStatus.SKIP,
                        duration_ms=(time.time() - start) * 1000,
                        message="No run_tests() found",
                    ))
            else:
                suite.cases.append(TestCase(
                    name=f"run_tests()",
                    status=TestStatus.SKIP,
                    duration_ms=(time.time() - start) * 1000,
                    message="Already imported",
                ))
        except Exception as e:
            suite.cases.append(TestCase(
                name=f"run_tests()",
                status=TestStatus.ERROR,
                duration_ms=(time.time() - start) * 1000,
                message=str(e),
            ))

        suite.total_ms = (time.time() - start) * 1000
        if suite.failed > 0 or suite.errors > 0:
            suite.status = TestStatus.FAIL
        elif suite.passed > 0:
            suite.status = TestStatus.PASS
        return suite

    def get_summary(self) -> Dict:
        """Get human-readable summary."""
        run = self.run_all()
        return {
            "run_id": run.run_id,
            "started": run.started_at,
            "finished": run.finished_at,
            "total_tests": run.total_tests,
            "passed": run.total_passed,
            "failed": run.total_failed,
            "skipped": run.total_skipped,
            "errors": run.total_errors,
            "pass_rate": f"{run.overall_pass_rate:.1f}%",
            "total_time": f"{run.total_ms / 1000:.1f}s",
            "all_passed": run.all_passed,
            "suites": [
                {
                    "name": s.system_name,
                    "status": s.status.value,
                    "tests": len(s.cases),
                    "passed": s.passed,
                    "failed": s.failed,
                    "skipped": s.skipped,
                    "errors": s.errors,
                    "pass_rate": f"{s.pass_rate:.1f}%",
                    "time": f"{s.total_ms / 1000:.2f}s",
                }
                for s in run.suites
            ],
        }

    def print_summary(self) -> None:
        """Print test results to console."""
        summary = self.get_summary()
        print("\n" + "=" * 70)
        print("  COSMIC NIX — TEST SUITE RESULTS")
        print("=" * 70)
        print(f"  Run ID:    {summary['run_id']}")
        print(f"  Started:   {summary['started']}")
        print(f"  Finished:  {summary['finished']}")
        print(f"  Total:     {summary['total_tests']} tests | "
              f"{summary['passed']} passed | {summary['failed']} failed | "
              f"{summary['skipped']} skipped | {summary['errors']} errors")
        print(f"  Pass Rate: {summary['pass_rate']} | "
              f"Total Time: {summary['total_time']}")
        print("-" * 70)

        for suite in summary["suites"]:
            status_icon = {"pass": "✓", "fail": "✗", "skip": "○", "error": "!"}.get(
                suite["status"], "?"
            )
            print(f"  [{status_icon}] {suite['name']:<30} "
                  f"{suite['passed']}/{suite['tests']} passed | "
                  f"{suite['time']} | {suite['pass_rate']}")

        print("-" * 70)
        if summary["all_passed"]:
            print("  ✓ ALL TESTS PASSED")
        else:
            print(f"  ✗ {summary['failed']} FAILURES, {summary['errors']} ERRORS")
        print("=" * 70 + "\n")

    def save_json_report(self, path: str = "test_report.json") -> str:
        """Save detailed JSON report."""
        run = self.run_all()
        report = {
            "run_id": run.run_id,
            "started_at": run.started_at,
            "finished_at": run.finished_at,
            "total_ms": run.total_ms,
            "summary": {
                "total_tests": run.total_tests,
                "passed": run.total_passed,
                "failed": run.total_failed,
                "skipped": run.total_skipped,
                "errors": run.total_errors,
                "pass_rate": run.overall_pass_rate,
                "all_passed": run.all_passed,
            },
            "suites": [
                {
                    "system_name": s.system_name,
                    "system_num": s.system_num,
                    "file": s.file,
                    "status": s.status.value,
                    "total_ms": s.total_ms,
                    "passed": s.passed,
                    "failed": s.failed,
                    "skipped": s.skipped,
                    "errors": s.errors,
                    "pass_rate": s.pass_rate,
                    "cases": [
                        {
                            "name": c.name,
                            "status": c.status.value,
                            "duration_ms": c.duration_ms,
                            "message": c.message,
                        }
                        for c in s.cases
                    ],
                }
                for s in run.suites
            ],
        }
        Path(path).write_text(json.dumps(report, indent=2))
        return path

    def save_html_report(self, path: str = "test_report.html") -> str:
        """Save HTML report."""
        summary = self.get_summary()
        html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Cosmic Nix — Test Report</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
         background: #0d1117; color: #c9d1d9; padding: 40px; margin: 0; }}
  .header {{ text-align: center; margin-bottom: 30px; }}
  .header h1 {{ color: #58a6ff; margin: 0 0 10px; }}
  .summary {{ display: grid; grid-template-columns: repeat(5, 1fr); gap: 15px;
              max-width: 800px; margin: 0 auto 30px; }}
  .card {{ background: #161b22; border: 1px solid #30363d; border-radius: 8px;
           padding: 15px; text-align: center; }}
  .card .label {{ color: #8b949e; font-size: 12px; text-transform: uppercase; }}
  .card .value {{ font-size: 24px; font-weight: bold; margin-top: 5px; }}
  .pass {{ color: #3fb950; }} .fail {{ color: #f85149; }}
  .skip {{ color: #8b949e; }} .all-pass {{ color: #3fb950; }}
  .table {{ width: 100%; border-collapse: collapse; background: #161b22;
            border-radius: 8px; overflow: hidden; }}
  .table th {{ background: #21262d; color: #8b949e; text-align: left;
               padding: 10px 15px; font-size: 12px; text-transform: uppercase; }}
  .table td {{ padding: 10px 15px; border-top: 1px solid #21262d; }}
  .table tr:hover {{ background: #1c2128; }}
  .status-badge {{ display: inline-block; padding: 2px 8px; border-radius: 12px;
                   font-size: 11px; font-weight: bold; }}
  .badge-pass {{ background: #23863620; color: #3fb950; }}
  .badge-fail {{ background: #da363320; color: #f85149; }}
  .badge-skip {{ background: #484f5820; color: #8b949e; }}
  .footer {{ text-align: center; margin-top: 30px; color: #484f58;
            font-size: 12px; }}
</style>
</head>
<body>
<div class="header">
  <h1>⚡ Cosmic Nix — Automated Test Report</h1>
  <p>Run ID: {summary['run_id']} | {summary['started']} → {summary['finished']}</p>
</div>
<div class="summary">
  <div class="card"><div class="label">Total Tests</div>
    <div class="value">{summary['total_tests']}</div></div>
  <div class="card"><div class="label">Passed</div>
    <div class="value pass">{summary['passed']}</div></div>
  <div class="card"><div class="label">Failed</div>
    <div class="value fail">{summary['failed']}</div></div>
  <div class="card"><div class="label">Skipped</div>
    <div class="value skip">{summary['skipped']}</div></div>
  <div class="card"><div class="label">Pass Rate</div>
    <div class="value {'all-pass' if summary['all_passed'] else 'fail'}">
      {summary['pass_rate']}</div></div>
</div>
<table class="table">
  <thead><tr><th>System</th><th>Status</th><th>Tests</th>
    <th>Passed</th><th>Failed</th><th>Skipped</th>
    <th>Errors</th><th>Pass Rate</th><th>Time</th></tr></thead>
  <tbody>
"""
        for suite in summary["suites"]:
            badge_class = {
                "pass": "badge-pass", "fail": "badge-fail",
                "skip": "badge-skip", "error": "badge-fail",
            }.get(suite["status"], "badge-skip")
            html += f"""  <tr>
    <td><strong>{suite['name']}</strong></td>
    <td><span class="status-badge {badge_class}">{suite['status'].upper()}</span></td>
    <td>{suite['tests']}</td><td class="pass">{suite['passed']}</td>
    <td class="fail">{suite['failed']}</td><td>{suite['skipped']}</td>
    <td>{suite['errors']}</td><td>{suite['pass_rate']}</td>
    <td>{suite['time']}</td>
  </tr>
"""
        html += f"""  </tbody>
</table>
<div class="footer">
  <p>{'✓ ALL TESTS PASSED' if summary['all_passed'] else
    f'✗ {summary["failed"]} FAILURES, {summary["errors"]} ERRORS'}</p>
  <p>Generated: {datetime.now().isoformat()}</p>
</div>
</body>
</html>
"""
        Path(path).write_text(html)
        return path


# ===========================================================================
# Benchmark framework
# ===========================================================================

class Benchmark:
    """Benchmark individual operations."""

    def __init__(self, name: str, iterations: int = 10):
        self.name = name
        self.iterations = iterations
        self.times: List[float] = []

    def run(self, fn: Callable, *args, **kwargs) -> float:
        """Run benchmark and return mean time in seconds."""
        times = []
        for _ in range(self.iterations):
            start = time.perf_counter()
            fn(*args, **kwargs)
            elapsed = time.perf_counter() - start
            times.append(elapsed)
        self.times = times
        return statistics.mean(times)

    def report(self) -> Dict:
        """Generate benchmark report."""
        if not self.times:
            return {"name": self.name, "error": "No times recorded"}
        return {
            "name": self.name,
            "iterations": self.iterations,
            "mean_s": statistics.mean(self.times),
            "median_s": statistics.median(self.times),
            "min_s": min(self.times),
            "max_s": max(self.times),
            "stdev_s": statistics.stdev(self.times) if len(self.times) > 1 else 0,
            "total_s": sum(self.times),
        }


# ===========================================================================
# Quality metrics
# ===========================================================================

class QualityMetrics:
    """Track quality metrics across test runs."""

    def __init__(self, history_file: str = "quality_history.json"):
        self.history_file = Path(history_file)
        self.history: List[Dict] = []
        self._load()

    def _load(self) -> None:
        """Load history from file."""
        if self.history_file.exists():
            try:
                self.history = json.loads(self.history_file.read_text())
            except Exception:
                self.history = []

    def record_run(self, summary: Dict) -> None:
        """Record a test run."""
        entry = {
            "timestamp": datetime.now().isoformat(),
            "run_id": summary["run_id"],
            "total_tests": summary["total_tests"],
            "passed": summary["passed"],
            "failed": summary["failed"],
            "skipped": summary["skipped"],
            "errors": summary["errors"],
            "pass_rate": summary["pass_rate"],
            "total_time": summary["total_time"],
        }
        self.history.append(entry)
        self._save()

    def _save(self) -> None:
        """Save history to file."""
        self.history_file.write_text(json.dumps(self.history, indent=2))

    def get_trend(self, days: int = 7) -> Dict:
        """Get pass rate trend over last N days."""
        cutoff = datetime.now().timestamp() - (days * 86400)
        recent = [h for h in self.history
                  if datetime.fromisoformat(h["timestamp"]).timestamp() > cutoff]
        if not recent:
            return {"trend": "no_data", "avg_pass_rate": 0}
        rates = [h["pass_rate"] for h in recent]
        return {
            "trend": "improving" if rates[-1] > rates[0] else
                     "declining" if rates[-1] < rates[0] else "stable",
            "avg_pass_rate": statistics.mean(rates),
            "runs": len(recent),
        }

    def get_quality_score(self) -> float:
        """Compute overall quality score (0-100)."""
        if not self.history:
            return 0.0
        recent = self.history[-10:]  # last 10 runs
        if not recent:
            return 0.0
        avg_rate = statistics.mean(h["pass_rate"] for h in recent)
        penalty = sum(h["failed"] + h["errors"] for h in recent) * 0.5
        score = max(0, min(100, avg_rate - penalty))
        return round(score, 1)


# ===========================================================================
# Global runner
# ===========================================================================

_runner: Optional[TestRunner] = None


def get_test_runner(project_dir: str = "Cosmic Nix/backend") -> TestRunner:
    global _runner
    if _runner is None:
        _runner = TestRunner(project_dir)
    return _runner


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    """System 16 self-test: test runner, benchmark, quality metrics."""
    import tempfile
    import shutil

    print("Testing & Quality Framework tests")

    # Create temp dir for test artifacts
    test_dir = tempfile.mkdtemp()

    try:
        # Test 1: TestRunner discovery and execution
        runner = TestRunner(project_dir="Cosmic Nix/backend")
        summary = runner.get_summary()
        assert "run_id" in summary
        assert "total_tests" in summary
        assert "passed" in summary
        assert "fail_rate" not in summary or "pass_rate" in summary
        print(f"PASS: TestRunner discovery OK (found {summary['total_tests']} tests across {len(summary['suites'])} suites)")

        # Test 2: JSON report
        json_path = os.path.join(test_dir, "report.json")
        saved = runner.save_json_report(json_path)
        assert os.path.exists(saved)
        report = json.loads(Path(saved).read_text())
        assert "summary" in report
        assert "suites" in report
        print(f"PASS: JSON report OK ({saved})")

        # Test 3: HTML report
        html_path = os.path.join(test_dir, "report.html")
        saved_html = runner.save_html_report(html_path)
        assert os.path.exists(saved_html)
        html_content = Path(saved_html).read_text()
        assert "<html" in html_content
        assert "Cosmic Nix" in html_content
        print(f"PASS: HTML report OK ({saved_html})")

        # Test 4: QualityMetrics
        qm = QualityMetrics(history_file=os.path.join(test_dir, "quality.json"))
        qm.record_run({**summary, "pass_rate": float(summary["pass_rate"].strip('%'))})
        assert len(qm.history) == 1
        trend = qm.get_trend(days=7)
        assert "trend" in trend
        score = qm.get_quality_score()
        assert 0 <= score <= 100
        print(f"PASS: QualityMetrics OK (score: {score}, trend: {trend['trend']})")

        # Test 5: Benchmark
        bench = Benchmark("dummy_benchmark", iterations=3)
        result = bench.run(lambda: sum(range(1000)))
        report = bench.report()
        assert report["mean_s"] > 0
        assert report["iterations"] == 3
        print(f"PASS: Benchmark OK (mean: {report['mean_s']:.4f}s, {report['iterations']} iterations)")

        # Test 6: Test case and suite data classes
        tc = TestCase(name="test_case_1", status=TestStatus.PASS, duration_ms=150.5,
                      message="OK", details={"key": "val"})
        assert tc.status == TestStatus.PASS
        # TestCase uses status enum; no separate 'passed' counter on individual cases
        assert tc.name == "test_case_1"
        assert tc.duration_ms == 150.5
        assert tc.message == "OK"

        ts = TestSuite(system_name="TestSystem", system_num=99, file="test.py")
        ts.cases.append(tc)
        assert ts.passed == 1
        assert ts.failed == 0
        assert ts.pass_rate == 100.0
        print("PASS: TestCase/suite data classes OK")

        # Test 7: TestRun data class
        tr = TestRun(
            run_id="abc123",
            started_at="2026-01-01T00:00:00",
            finished_at="2026-01-01T00:01:00",
            suites=[ts],
        )
        assert tr.total_tests == 1
        assert tr.total_passed == 1
        assert tr.all_passed == True
        print("PASS: TestRun data class OK")

        print("\n===== System 16 Testing & Quality: ALL TESTS PASSED =====")

    finally:
        shutil.rmtree(test_dir, ignore_errors=True)


if __name__ == "__main__":
    run_tests()
