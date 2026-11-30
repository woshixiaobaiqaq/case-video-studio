#!/usr/bin/env python3
"""Verify that approved semantic production strategies were implemented in HyperFrames."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any
from shell_themes import LEGACY_THEME, resolve_theme, theme_lock
from validate_fixed_shell_project import validate_project as validate_shell


def read_object(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON root must be an object: {path}")
    return value


def audit_camera_geometry(project_path: Path, shot_id: str, receipt: str) -> None:
    receipt_path = Path(receipt)
    if not receipt_path.is_absolute():
        receipt_path = project_path / receipt_path
    compiled = read_object(receipt_path)
    if compiled.get("kind") != "direct-video-packaging-compiled-semantic-camera":
        raise ValueError(f"{shot_id}: camera_geometry receipt has the wrong kind")
    if compiled.get("status") != "READY_FOR_PRODUCTION_TEST":
        raise ValueError(f"{shot_id}: camera_geometry is not ready for production test")
    if compiled.get("shot_id") != shot_id:
        raise ValueError(f"{shot_id}: camera_geometry shot_id mismatch")
    pages = compiled.get("pages")
    if not isinstance(pages, list) or not pages:
        raise ValueError(f"{shot_id}: camera_geometry pages are missing")
    for page in pages:
        if page.get("source_world") != {"width": 956, "height": 998}:
            raise ValueError(f"{shot_id}: camera_geometry source world drifted")
        for focus in page.get("focuses", []):
            camera = focus.get("camera")
            hud = focus.get("hud")
            if not isinstance(camera, dict) or not all(key in camera for key in ("x", "y", "scale")):
                raise ValueError(f"{shot_id}: camera_geometry endpoint is incomplete")
            if not isinstance(hud, dict) or hud.get("policy") not in {"exact_rect", "none"}:
                raise ValueError(f"{shot_id}: camera focus HUD policy is invalid")
            if hud.get("policy") == "exact_rect" and hud.get("transform_group") != "evidence-camera":
                raise ValueError(f"{shot_id}: HUD is not bound to the evidence-camera transform group")
            if hud.get("policy") == "none" and hud.get("transform_group") is not None:
                raise ValueError(f"{shot_id}: camera-only focus must not bind a HUD transform group")


def audit_drift_probe(project_path: Path, shot_id: str, receipt: str) -> None:
    receipt_path = Path(receipt)
    if not receipt_path.is_absolute():
        receipt_path = project_path / receipt_path
    value = read_object(receipt_path)
    if value.get("kind") != "direct-video-packaging-semantic-camera-drift-receipt" or value.get("status") != "PASS":
        raise ValueError(f"{shot_id}: semantic camera drift probe did not pass")
    if value.get("shot_id") != shot_id or float(value.get("max_edge_error_px", 1e9)) > float(value.get("tolerance_px", 2)):
        raise ValueError(f"{shot_id}: semantic camera drift probe is invalid")


def audit(jobs_path: Path, project_path: Path) -> dict[str, Any]:
    jobs = read_object(jobs_path)
    shell_path = project_path / "fixed-shell.json"
    project_theme = read_object(shell_path).get("shell_theme") if shell_path.is_file() else None
    compiled_theme = jobs.get("shell_theme")
    if compiled_theme is not None or (project_theme and project_theme.get("theme_id") != LEGACY_THEME):
        if not isinstance(compiled_theme, dict) or not isinstance(compiled_theme.get("theme_id"), str):
            raise ValueError("compiled jobs are missing the selected shell theme")
        expected_theme = theme_lock(resolve_theme(compiled_theme["theme_id"]))
        if compiled_theme != expected_theme or project_theme != expected_theme:
            raise ValueError("project shell theme does not match the approved generation jobs")
        validate_shell(project_path)
    map_path = project_path / "production-strategy-map.json"
    execution_map = read_object(map_path)
    if execution_map.get("registry_id") != jobs.get("production_strategy_registry_id"):
        raise ValueError("production strategy registry_id mismatch")
    if execution_map.get("registry_sha256") != jobs.get("production_strategy_registry_sha256"):
        raise ValueError("production strategy registry hash mismatch")
    job_items = jobs.get("jobs")
    map_items = execution_map.get("shots")
    if not isinstance(job_items, list) or not isinstance(map_items, list):
        raise ValueError("jobs and production strategy map must contain shot arrays")
    if [item.get("shot_id") for item in map_items] != [item.get("shot_id") for item in job_items]:
        raise ValueError("production strategy map must match generation jobs in exact shot order")
    for job, implemented in zip(job_items, map_items):
        shot_id = job["shot_id"]
        selected = job.get("production_strategy")
        if not isinstance(selected, dict):
            raise ValueError(f"{shot_id}: compiled production strategy is missing")
        if implemented.get("semantic_strategy_id") != selected.get("semantic_strategy_id"):
            raise ValueError(f"{shot_id}: semantic visual decision strategy drifted")
        if implemented.get("capability_ids") != selected.get("capability_ids"):
            raise ValueError(f"{shot_id}: semantic visual capabilities drifted")
        if implemented.get("modifier_ids") != selected.get("modifier_ids"):
            raise ValueError(f"{shot_id}: semantic visual modifiers drifted")
        selected_recipe = job.get("expression_recipe")
        if implemented.get("expression_recipe_id") != (selected_recipe or {}).get("recipe_id"):
            raise ValueError(f"{shot_id}: validated expression recipe drifted")
        receipts = implemented.get("implementation_receipts")
        if not isinstance(receipts, dict):
            raise ValueError(f"{shot_id}: implementation_receipts are required")
        for receipt_name in selected.get("required_execution_receipts", []):
            receipt = receipts.get(receipt_name)
            if not isinstance(receipt, str) or not receipt.strip():
                raise ValueError(f"{shot_id}: missing execution receipt {receipt_name}")
            if receipt_name == "camera_geometry":
                audit_camera_geometry(project_path, shot_id, receipt)
            if receipt_name == "drift_probe":
                audit_drift_probe(project_path, shot_id, receipt)
        if implemented.get("status") != "implemented":
            raise ValueError(f"{shot_id}: production strategy is not implemented")
    return {
        "ok": True,
        "status": "PASS",
        "candidate_status": "ACCEPTED",
        "project": str(project_path),
        "shots": len(job_items),
        "strategy_map": str(map_path),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jobs", required=True, type=Path)
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    try:
        result = audit(args.jobs.resolve(), args.project.resolve())
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        result = {
            "ok": False,
            "status": "FAIL",
            "candidate_status": "REJECTED_FROM_PRODUCTION_TEST",
            "project": str(args.project.resolve()),
            "reason": str(exc),
        }
        payload = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(payload, encoding="utf-8")
        print(payload, end="", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
