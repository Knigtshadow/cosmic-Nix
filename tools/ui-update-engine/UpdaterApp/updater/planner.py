"""Integration planning engine.

Produces a structured integration plan with risk classification.
Never auto-approves HIGH or CRITICAL risk changes.
"""
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import config, security, store
from .mapping import map_design_to_components, compare_structures, extract_html_structure
from .models import (Change, Decision, IncomingUpdate, Plan, Project,
                     RiskLevel, Surface, UpdateCategory)


def create_plan(
    update: IncomingUpdate,
    project: Project,
    arch: Dict,
    adapter,
) -> Plan:
    """Generate an integration plan for an update against a project."""
    root = Path(project.root)
    plan_id = store.new_id("plan", update.name)

    # Map incoming files to existing components
    mappings = map_design_to_components(update, root, arch, adapter)

    changes: List[Change] = []
    warnings: List[str] = []
    blocked_reason = ""

    for m in mappings:
        target = m["target_component"]
        surface = m["target_surface"]
        confidence = m["confidence"]
        strategy = m["strategy"]

        if surface == Surface.ARTIFACT:
            # CRITICAL: never write to a build artifact.
            changes.append(Change(
                action="flag",
                target=target or "",
                surface=surface,
                risk=RiskLevel.CRITICAL,
                reason=f"incoming '{m['incoming_file']}' maps to build artifact — must NOT be overwritten",
                source=m["incoming_file"],
            ))
            warnings.append(
                f"CRITICAL: '{m['incoming_file']}' would overwrite build artifact '{target}'. "
                f"This would replace the working application with a static mock."
            )
            continue

        if surface == Surface.SOURCE:
            # HIGH: writing to source requires a code change, not a design swap.
            changes.append(Change(
                action="flag",
                target=target or "",
                surface=surface,
                risk=RiskLevel.HIGH,
                reason=f"incoming '{m['incoming_file']}' maps to source code — requires code change",
                source=m["incoming_file"],
            ))
            warnings.append(
                f"HIGH: '{m['incoming_file']}' maps to source '{target}'. "
                f"A design update cannot write to source code. Manual implementation required."
            )
            continue

        if surface == Surface.CONFIG:
            changes.append(Change(
                action="preserve",
                target=target or "",
                surface=surface,
                risk=RiskLevel.HIGH,
                reason="build/CI configuration — architecture layer, not a design target",
                source=m["incoming_file"],
            ))
            continue

        if surface == Surface.ASSET:
            changes.append(Change(
                action="flag",
                target=target or "",
                surface=surface,
                risk=RiskLevel.MEDIUM,
                reason="asset file — requires explicit approval",
                source=m["incoming_file"],
            ))
            continue

        if surface == Surface.DESIGN:
            # This is the intended target.
            risk = RiskLevel.LOW if confidence > 0.7 else RiskLevel.MEDIUM
            changes.append(Change(
                action="modify",
                target=target,
                surface=surface,
                risk=risk,
                reason=f"design surface — {m['reason']}",
                source=m["incoming_file"],
            ))
            continue

        # UNKNOWN surface
        changes.append(Change(
            action="flag",
            target=target or "",
            surface=surface,
            risk=RiskLevel.HIGH,
            reason=f"unknown surface classification for '{target}'",
            source=m["incoming_file"],
        ))

    # Determine overall decision
    max_risk = max((c.risk for c in changes), key=lambda r: r.rank) if changes else RiskLevel.LOW

    if any(c.risk == RiskLevel.CRITICAL for c in changes):
        decision = Decision.BLOCKED
        blocked_reason = "CRITICAL risk changes detected — manual review required"
    elif max_risk == RiskLevel.HIGH:
        decision = Decision.REQUIRES_APPROVAL
    elif max_risk == RiskLevel.MEDIUM:
        decision = Decision.SAFE_WITH_VALIDATION
    else:
        decision = Decision.SAFE

    plan = Plan(
        plan_id=plan_id,
        update_id=update.update_id,
        project_id=project.project_id,
        created_at=store.now_iso(),
        strategy=adapter.integration_strategy(update, None),
        changes=changes,
        decision=decision,
        warnings=warnings,
        blocked_reason=blocked_reason,
    )
    store.save_plan(plan)
    return plan


def plan_summary(plan: Plan) -> str:
    """Human-readable plan summary."""
    lines = [
        f"Plan: {plan.plan_id}",
        f"Update: {plan.update_id}",
        f"Project: {plan.project_id}",
        f"Strategy: {plan.strategy}",
        f"Decision: {plan.decision.value}",
        f"Risk: {plan.risk.value}",
        "",
        "Changes:",
    ]
    for c in plan.changes:
        lines.append(f"  [{c.risk.value:<8}] {c.action:<10} {c.target or '(new)':<50} {c.reason}")
    if plan.warnings:
        lines.append("")
        lines.append("Warnings:")
        for w in plan.warnings:
            lines.append(f"  ! {w}")
    if plan.blocked_reason:
        lines.append("")
        lines.append(f"BLOCKED: {plan.blocked_reason}")
    return chr(10).join(lines)
