"""Design-to-application mapping engine.

Maps incoming design elements to existing application components using
semantic, structural, and dependency analysis — never filename matching alone.
"""
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import config, security
from .models import Change, IncomingUpdate, Plan, RiskLevel, Surface


# ---------------------------------------------------------------------------
# HTML structure extraction
# ---------------------------------------------------------------------------

def extract_html_structure(text: str) -> Dict:
    """Extract semantic structure from HTML using stdlib parser."""
    from html.parser import HTMLParser

    class StructureParser(HTMLParser):
        def __init__(self):
            super().__init__()
            self.tags: List[str] = []
            self.classes: List[str] = []
            self.ids: List[str] = []
            self.scripts: List[str] = []
            self.styles: List[str] = []
            self.links: List[str] = []
            self.images: List[str] = []
            self.forms: List[Dict] = []
            self.buttons: List[str] = []
            self.inputs: List[Dict] = []
            self._in_form = False
            self._current_form: Dict = {}

        def handle_starttag(self, tag, attrs):
            d = dict(attrs)
            self.tags.append(tag)
            if "class" in d:
                self.classes.extend(d["class"].split())
            if "id" in d:
                self.ids.append(d["id"])
            if tag == "script" and "src" in d:
                self.scripts.append(d["src"])
            if tag == "link" and "href" in d:
                self.links.append(d["href"])
            if tag == "img" and "src" in d:
                self.images.append(d["src"])
            if tag == "form":
                self._in_form = True
                self._current_form = {"action": d.get("action", ""), "method": d.get("method", "GET")}
            if tag == "button":
                self.buttons.append(d.get("class", ""))
            if tag == "input":
                self.inputs.append({"type": d.get("type", "text"), "name": d.get("name", ""), "id": d.get("id", "")})

        def handle_endtag(self, tag):
            if tag == "form" and self._in_form:
                self.forms.append(self._current_form)
                self._in_form = False

    p = StructureParser()
    try:
        p.feed(text)
    except Exception:
        pass

    return {
        "tags": sorted(set(p.tags)),
        "classes": sorted(set(p.classes)),
        "ids": sorted(set(p.ids)),
        "scripts": p.scripts,
        "styles": [l for l in p.links if l.endswith(".css")],
        "images": p.images,
        "forms": p.forms,
        "buttons": p.buttons,
        "inputs": p.inputs,
        "tag_count": len(p.tags),
    }


def extract_css_rules(text: str) -> List[str]:
    """Extract CSS class selectors from a stylesheet."""
    # Simple regex-based extraction — good enough for comparison.
    rules = re.findall(r"\.([a-zA-Z_-][a-zA-Z0-9_-]*)\s*\{", text)
    return sorted(set(rules))


def extract_js_functions(text: str) -> List[str]:
    """Extract function names from JavaScript."""
    funcs = re.findall(r"function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(", text)
    funcs += re.findall(r"(?:const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=\s*(?:async\s*)?\(", text)
    return sorted(set(funcs))


# ---------------------------------------------------------------------------
# Component mapping
# ---------------------------------------------------------------------------

def map_design_to_components(
    update: IncomingUpdate,
    project_root: Path,
    arch: Dict,
    adapter,
) -> List[Dict]:
    """Map incoming design files to existing application components.

    Returns a list of mapping entries:
    {
        "incoming_file": str,
        "incoming_structure": dict,
        "target_component": str or None,
        "target_surface": Surface,
        "confidence": float,
        "strategy": str,
        "reason": str,
    }
    """
    mappings = []
    root = Path(project_root)

    for sf in update.files:
        if sf.kind not in ("design", "style"):
            continue

        # Read the incoming file
        incoming_path = config.INCOMING / "Designs" / sf.rel_path
        if not incoming_path.exists():
            # Try other intake subdirs
            for sub in ("Components", "Features", "Assets", "Packages"):
                alt = config.INCOMING / sub / sf.rel_path
                if alt.exists():
                    incoming_path = alt
                    break

        if not incoming_path.exists():
            continue

        txt = security.safe_read_text(incoming_path, config.MAX_FILE_BYTES)
        if not txt:
            continue

        if sf.kind == "design":
            structure = extract_html_structure(txt)
        else:
            structure = {"css_rules": extract_css_rules(txt)}

        # Find the best matching target component
        target, confidence, strategy, reason = _find_best_match(
            sf, structure, root, arch, adapter
        )

        mappings.append({
            "incoming_file": sf.rel_path,
            "incoming_structure": structure,
            "target_component": target,
            "target_surface": adapter.classify_surface(root, target) if target else Surface.UNKNOWN,
            "confidence": confidence,
            "strategy": strategy,
            "reason": reason,
        })

    return mappings


def _find_best_match(
    sf: "SourceFile",
    structure: Dict,
    root: Path,
    arch: Dict,
    adapter,
) -> Tuple[Optional[str], float, str, str]:
    """Find the best existing component for an incoming design file.

    Uses semantic analysis: tag overlap, class overlap, ID overlap.
    Never matches on filename alone.
    """
    # Get candidate targets from the adapter
    design_targets = adapter.design_targets(root, arch)
    components = arch.get("components", [])

    # If there's only one design target, it's the natural match.
    if len(design_targets) == 1:
        return design_targets[0], 0.9, "replace_design", "single design surface"

    # Score each candidate by structural overlap.
    best_score = 0.0
    best_target = None
    best_reason = ""

    incoming_classes = set(structure.get("classes", []))
    incoming_ids = set(structure.get("ids", []))
    incoming_tags = set(structure.get("tags", []))

    for target in design_targets:
        target_path = root / target
        if not target_path.is_file():
            continue
        target_txt = security.safe_read_text(target_path, config.MAX_FILE_BYTES)
        if not target_txt:
            continue

        target_structure = extract_html_structure(target_txt)
        target_classes = set(target_structure.get("classes", []))
        target_ids = set(target_structure.get("ids", []))
        target_tags = set(target_structure.get("tags", []))

        # Jaccard similarity for classes and IDs.
        class_overlap = _jaccard(incoming_classes, target_classes)
        id_overlap = _jaccard(incoming_ids, target_ids)
        tag_overlap = _jaccard(incoming_tags, target_tags)

        score = class_overlap * 0.5 + id_overlap * 0.3 + tag_overlap * 0.2

        if score > best_score:
            best_score = score
            best_target = target
            best_reason = f"class={class_overlap:.2f} id={id_overlap:.2f} tag={tag_overlap:.2f}"

    if best_target and best_score > 0.1:
        return best_target, best_score, "replace_design", best_reason

    # No good match — check if this is a new component.
    if sf.kind == "design" and len(structure.get("tags", [])) > 5:
        return None, 0.0, "new_component", "no structural match found"

    return None, 0.0, "unknown", "insufficient data"


def _jaccard(a: set, b: set) -> float:
    """Jaccard similarity coefficient."""
    if not a and not b:
        return 0.0
    intersection = len(a & b)
    union = len(a | b)
    return intersection / union if union else 0.0


# ---------------------------------------------------------------------------
# Diff generation
# ---------------------------------------------------------------------------

def generate_diff(old_text: str, new_text: str) -> str:
    """Generate a unified diff between two text blocks."""
    import difflib
    old_lines = old_text.splitlines(keepends=True)
    new_lines = new_text.splitlines(keepends=True)
    diff = difflib.unified_diff(old_lines, new_lines, lineterm="")
    return "".join(diff)


def compare_structures(old: Dict, new: Dict) -> Dict:
    """Compare two HTML structures and report differences."""
    old_classes = set(old.get("classes", []))
    new_classes = set(new.get("classes", []))
    old_ids = set(old.get("ids", []))
    new_ids = set(new.get("ids", []))
    old_tags = set(old.get("tags", []))
    new_tags = set(new.get("tags", []))

    return {
        "added_classes": sorted(new_classes - old_classes),
        "removed_classes": sorted(old_classes - new_classes),
        "added_ids": sorted(new_ids - old_ids),
        "removed_ids": sorted(old_ids - new_ids),
        "added_tags": sorted(new_tags - old_tags),
        "removed_tags": sorted(old_tags - new_tags),
        "class_overlap": _jaccard(old_classes, new_classes),
        "id_overlap": _jaccard(old_ids, new_ids),
    }
