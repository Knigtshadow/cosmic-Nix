"""Data model. Pure data — no I/O, no business logic."""
from dataclasses import dataclass, field, asdict
from enum import Enum
from pathlib import Path
from typing import Any, Dict, List, Optional


class Status(str, Enum):
    IMPORTED          = "IMPORTED"
    ANALYZING         = "ANALYZING"
    PLANNED           = "PLANNED"
    AWAITING_APPROVAL = "AWAITING_APPROVAL"
    APPLYING          = "APPLYING"
    VALIDATING        = "VALIDATING"
    APPLIED           = "APPLIED"
    FAILED            = "FAILED"
    ROLLED_BACK       = "ROLLED_BACK"
    REJECTED          = "REJECTED"


class RiskLevel(str, Enum):
    LOW      = "LOW"
    MEDIUM   = "MEDIUM"
    HIGH     = "HIGH"
    CRITICAL = "CRITICAL"

    @property
    def rank(self) -> int:
        return {"LOW": 0, "MEDIUM": 1, "HIGH": 2, "CRITICAL": 3}[self.value]


class Surface(str, Enum):
    """How a target file may be touched. The core safety primitive."""
    DESIGN   = "DESIGN"     # a design copy the server serves -> writable
    SOURCE   = "SOURCE"     # hand-written source -> never written by a design
    ARTIFACT = "ARTIFACT"   # build output -> never written, regenerated
    ASSET    = "ASSET"      # images/fonts/vendor libs -> approval only
    CONFIG   = "CONFIG"     # build/CI config -> architecture layer
    UNKNOWN  = "UNKNOWN"


class UpdateCategory(str, Enum):
    FULL_REDESIGN       = "complete_frontend_redesign"
    COMPONENT_REDESIGN  = "existing_component_redesign"
    NEW_COMPONENT       = "new_component"
    NEW_FEATURE         = "new_feature"
    STYLING             = "styling_update"
    LAYOUT              = "layout_update"
    ANIMATION           = "animation_update"
    ASSET_REPLACEMENT   = "asset_replacement"
    RESPONSIVE          = "responsive_design_update"
    MIXED               = "mixed_update"
    UNKNOWN             = "unknown"


class Decision(str, Enum):
    SAFE                = "safe_to_apply"
    SAFE_WITH_VALIDATION = "safe_with_additional_validation"
    REQUIRES_APPROVAL   = "requires_approval"
    BLOCKED             = "blocked_due_to_incompatibility"


@dataclass
class SourceFile:
    rel_path: str
    size: int
    sha256: str
    kind: str = ""          # design | style | code | data | asset | archive
    detected: str = ""      # html | react | vue | css | ...

    def to_dict(self): return asdict(self)

    @staticmethod
    def from_dict(d): return SourceFile(**d)


@dataclass
class IncomingUpdate:
    update_id: str
    name: str
    origin: str                     # absolute path it was imported from
    imported_at: str
    files: List[SourceFile] = field(default_factory=list)
    category: UpdateCategory = UpdateCategory.UNKNOWN
    status: Status = Status.IMPORTED
    notes: List[str] = field(default_factory=list)

    def to_dict(self):
        d = asdict(self)
        d["category"] = self.category.value
        d["status"] = self.status.value
        return d

    @staticmethod
    def from_dict(d):
        d = dict(d)
        d["category"] = UpdateCategory(d.get("category", "unknown"))
        d["status"] = Status(d.get("status", "IMPORTED"))
        d["files"] = [SourceFile.from_dict(f) for f in d.get("files", [])]
        return IncomingUpdate(**d)


@dataclass
class Change:
    """One planned modification."""
    action: str                 # create | modify | preserve | flag
    target: str                 # path relative to project root ("" for new)
    surface: Surface = Surface.UNKNOWN
    risk: RiskLevel = RiskLevel.LOW
    reason: str = ""
    source: str = ""            # incoming file that motivates it

    def to_dict(self):
        d = asdict(self)
        d["surface"] = self.surface.value
        d["risk"] = self.risk.value
        return d

    @staticmethod
    def from_dict(d):
        d = dict(d)
        d["surface"] = Surface(d.get("surface", "UNKNOWN"))
        d["risk"] = RiskLevel(d.get("risk", "LOW"))
        return Change(**d)


@dataclass
class Plan:
    plan_id: str
    update_id: str
    project_id: str
    created_at: str
    strategy: str = ""
    changes: List[Change] = field(default_factory=list)
    decision: Decision = Decision.REQUIRES_APPROVAL
    warnings: List[str] = field(default_factory=list)
    blocked_reason: str = ""

    @property
    def risk(self) -> RiskLevel:
        if not self.changes:
            return RiskLevel.LOW
        return max((c.risk for c in self.changes), key=lambda r: r.rank)

    def by_action(self, action):
        return [c for c in self.changes if c.action == action]

    def to_dict(self):
        d = asdict(self)
        d["decision"] = self.decision.value
        d["risk"] = self.risk.value
        return d

    @staticmethod
    def from_dict(d):
        d = dict(d)
        d.pop("risk", None)
        d["decision"] = Decision(d.get("decision", "requires_approval"))
        d["changes"] = [Change.from_dict(c) for c in d.get("changes", [])]
        return Plan(**d)


@dataclass
class Project:
    project_id: str
    name: str
    root: str
    adapter: str = ""
    framework: str = ""
    language: str = ""
    build_system: str = ""
    package_manager: str = ""
    entry_points: List[str] = field(default_factory=list)
    validation_commands: List[Dict[str, Any]] = field(default_factory=list)
    architecture: Dict[str, Any] = field(default_factory=dict)
    design_surfaces: List[str] = field(default_factory=list)
    artifact_paths: List[str] = field(default_factory=list)
    conventions: Dict[str, Any] = field(default_factory=dict)
    manifest_hash: str = ""
    registered_at: str = ""
    analysed_at: str = ""

    def to_dict(self): return asdict(self)

    @staticmethod
    def from_dict(d): return Project(**d)


@dataclass
class ValidationResult:
    name: str
    kind: str                   # static | build | functional | visual
    passed: bool
    detail: str = ""
    output: str = ""
    skipped: bool = False

    def to_dict(self): return asdict(self)
