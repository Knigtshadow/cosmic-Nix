"""Static design adapter.

For projects where a design HTML file IS the application surface: the server
hands the file to the browser directly, and JS runs client-side (Babel in the
browser, vanilla JS, or a vendored runtime).

Integration is a controlled file replacement plus CDN -> local rewriting.
"""
import re
from pathlib import Path
from typing import Dict, List

from .base import Command, ProjectAdapter, register
from .. import security
from ..models import Surface

CDN_MAP = {
    "https://unpkg.com/react@18/umd/react.development.js": "/vite/vendor/react.production.min.js",
    "https://unpkg.com/react-dom@18/umd/react-dom.development.js": "/vite/vendor/react-dom.production.min.js",
    "https://unpkg.com/@babel/standalone/babel.min.js": "/vite/vendor/babel.min.js",
    "https://cdn.tailwindcss.com": "/vite/vendor/tailwind.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js": "/vite/vendor/three.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css": "/vite/vendor/fontawesome/css/all.min.css",
}

EXTERNAL_REF = re.compile(r"""(?:src|href)\s*=\s*["'](https?://[^"']+)["']""", re.I)


class StaticDesignAdapter(ProjectAdapter):
    name = "static_design"
    description = "HTML/CSS/JS design files served directly to the browser"

    def detect(self, root: Path) -> float:
        root = Path(root)
        if not root.is_dir():
            return 0.0
        score = 0.0
        html = list(root.rglob("*.html"))
        if html:
            score += 0.3
        # A design mock with an in-browser runtime is a strong signal.
        for h in html[:8]:
            txt = security.safe_read_text(h, 200_000)
            if not txt:
                continue
            if "babel" in txt.lower() and "type=\"text/babel\"" in txt.replace("'", '"'):
                score += 0.3
                break
            if "cdn.tailwindcss.com" in txt:
                score += 0.2
                break
        if (root / "server.py").exists() or (root / "app.py").exists():
            score += 0.2
        return min(score, 1.0)

    def analyse(self, root: Path) -> Dict:
        root = Path(root)
        html_files = [p for p in root.rglob("*.html")
                      if not security.is_secret_path(p)]
        externals: Dict[str, List[str]] = {}
        for h in html_files:
            txt = security.safe_read_text(h, 1_500_000)
            if not txt:
                continue
            refs = sorted(set(EXTERNAL_REF.findall(txt)))
            if refs:
                externals[h.relative_to(root).as_posix()] = refs

        vendor = root / "backend" / "static" / "vite" / "vendor"
        vendor_files = []
        if vendor.exists():
            vendor_files = [p.relative_to(vendor).as_posix()
                            for p in vendor.rglob("*") if p.is_file()]

        return {
            "kind": "static_design",
            "html_files": [p.relative_to(root).as_posix() for p in html_files],
            "html_count": len(html_files),
            "external_refs": externals,
            "offline": not externals,
            "vendor_dir": "backend/static/vite/vendor" if vendor.exists() else "",
            "vendor_files": vendor_files,
            "cdn_map": CDN_MAP,
        }

    def validation_commands(self, root: Path, arch: Dict) -> List[Command]:
        cmds = []
        py = root / "backend" / "server.py"
        if py.exists():
            cmds.append(Command(name="backend-import", kind="static",
                                argv=["python", "-c",
                                      "import ast,sys;ast.parse(open(r'%s',encoding='utf-8').read())" % py],
                                cwd=str(root / "backend")))
        return cmds

    def classify_surface(self, root: Path, rel_path: str) -> Surface:
        root = Path(root)
        rel = rel_path.replace("\\", "/")
        name = rel.rsplit("/", 1)[-1].lower()

        # Build output first — it can otherwise look like a design file.
        if "/vite/" in f"/{rel}" and name.endswith(".html"):
            return Surface.ARTIFACT
        if rel.startswith("frontend/src/") or "/src/" in f"/{rel}":
            return Surface.SOURCE
        if name.endswith(".html"):
            return Surface.DESIGN
        if name.endswith((".css", ".scss")):
            return Surface.DESIGN
        if name.endswith((".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg",
                          ".woff", ".woff2", ".ttf", ".ico")):
            return Surface.ASSET
        if name.endswith((".json", ".toml", ".yaml", ".yml", ".ini", ".cfg")):
            return Surface.CONFIG
        if name.endswith((".py", ".ts", ".tsx", ".jsx", ".vue")):
            return Surface.SOURCE
        return Surface.UNKNOWN

    def design_targets(self, root: Path, arch: Dict) -> List[str]:
        return [h for h in arch.get("html_files", [])
                if self.classify_surface(root, h) == Surface.DESIGN]

    def artifact_paths(self, root: Path, arch: Dict) -> List[str]:
        return [h for h in arch.get("html_files", [])
                if self.classify_surface(root, h) == Surface.ARTIFACT]

    def integration_strategy(self, update, plan) -> str:
        return "replace_design_files"


register(StaticDesignAdapter())
