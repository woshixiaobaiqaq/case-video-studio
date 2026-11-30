#!/usr/bin/env python3
"""Validate the single legacy direct-video-packaging review-sheet contract."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any


SHOT_ID_RE = re.compile(r"^S[0-9]{3,}$")
ROOT_FIELDS = {
    "project_id",
    "version",
    "template_registry_version",
    "script_source",
    "voice_or_srt_source",
    "shots",
}
SHOT_FIELDS = {
    "shot_id",
    "transcript",
    "time_range",
    "semantic_task",
    "audience_takeaway",
    "visual_decision",
    "production_route",
    "template_id",
    "template_confidence",
    "modifiers",
    "evidence_bindings",
    "material_candidates",
    "material_bindings",
    "missing_materials",
    "text_layers",
    "layout",
    "element_timeline",
    "camera_curve",
    "parallax",
    "texture",
    "h3_prompt",
    "codex_overlay_plan",
    "negative_constraints",
    "status",
}
EVIDENCE_FIELDS = {"path", "source", "locator", "sha256", "privacy_mask"}
MATERIAL_FIELDS = {
    "asset_id",
    "local_path",
    "sha256",
    "source_url",
    "source_site",
    "creator",
    "published_at",
    "role",
    "evidence_level",
    "license_status",
    "license_url",
    "query",
    "retrieved_at",
    "risk_note",
}
MATERIAL_REQUIRED = {
    "asset_id",
    "local_path",
    "sha256",
    "source_url",
    "source_site",
    "role",
    "evidence_level",
    "license_status",
    "query",
    "retrieved_at",
}
CANDIDATE_FIELDS = {
    "candidate_id",
    "title",
    "query",
    "source_url",
    "source_site",
    "creator",
    "published_at",
    "role",
    "evidence_level",
    "rights_status",
    "rights_note",
}
CANDIDATE_REQUIRED = {
    "candidate_id",
    "title",
    "query",
    "source_url",
    "source_site",
    "role",
    "evidence_level",
    "rights_status",
}
TEXT_LAYER_FIELDS = {"content", "level", "renderer", "entry_time"}
SEMANTIC_TASKS = {
    "CLAIM",
    "EVIDENCE",
    "COMPARE",
    "NUMBER",
    "PROCESS",
    "DIALOGUE",
    "NARRATIVE",
    "TRANSITION",
    "BREATH",
}
VISUAL_DECISIONS = {"packaging", "source_broll", "talking_head", "no_visual"}
ROUTES = {"EVIDENCE_BINDING", "EDITORIAL_MG", "GENERATIVE_NARRATIVE"}
CAMERA_CURVES = {"C0_LOCK", "C1_SETTLE_PUSH", "C2_EVIDENCE_PUNCH", "C3_OCCLUSION_REVEAL", "N/A"}
TEXTURES = {"B1_TECH_GRID", "B2_EDITORIAL_PAPER", "B3_STAGE_SPOTLIGHT", "source_background", "N/A"}
STATUSES = {
    "draft",
    "blocked_missing_material",
    "blocked_unverified_rights",
    "needs_prompt_review",
    "approved_for_preview",
    "preview_generated",
    "changes_requested",
    "approved_for_final",
    "final_generated",
    "qc_passed",
}
VERIFIED_LICENSES = {"verified_asset_license", "verified_site_terms"}
X_SITES = {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}


def load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ValueError(f"file not found: {path}") from None
    except json.JSONDecodeError as exc:
        raise ValueError(f"invalid JSON in {path}: {exc}") from None


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def nonempty_string(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def list_value(value: Any) -> bool:
    return isinstance(value, list)


def validate_file_binding(
    *,
    path_value: Any,
    declared_hash: Any,
    label: str,
    errors: list[str],
) -> None:
    if not nonempty_string(path_value):
        errors.append(f"{label}: path is required")
        return
    path = Path(path_value)
    if not path.is_file():
        errors.append(f"{label}: file is missing: {path}")
        return
    if declared_hash is not None and declared_hash != sha256_file(path):
        errors.append(f"{label}: sha256 mismatch: {path}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--review", required=True, type=Path)
    parser.add_argument("--registry", required=True, type=Path)
    parser.add_argument("--check-files", action="store_true")
    args = parser.parse_args()

    errors: list[str] = []
    warnings: list[str] = []
    try:
        review = load_json(args.review)
        registry = load_json(args.registry)
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    if not isinstance(review, dict) or not isinstance(registry, dict):
        print("ERROR: review and registry roots must be objects", file=sys.stderr)
        return 1

    missing_root = sorted(ROOT_FIELDS - set(review))
    extra_root = sorted(set(review) - ROOT_FIELDS)
    if missing_root:
        errors.append(f"root missing fields: {', '.join(missing_root)}")
    if extra_root:
        errors.append(
            "root contains non-legacy fields: "
            + ", ".join(extra_root)
            + "; keep execution fields in generation-jobs.json"
        )
    if not nonempty_string(review.get("project_id")):
        errors.append("project_id must be a non-empty string")
    if not nonempty_string(review.get("version")):
        errors.append("version must be a non-empty string")
    if review.get("template_registry_version") != registry.get("version"):
        errors.append("template_registry_version does not match registry")
    if review.get("script_source") is not None and not nonempty_string(review.get("script_source")):
        errors.append("script_source must be a non-empty string or null")
    if review.get("voice_or_srt_source") is not None and not nonempty_string(review.get("voice_or_srt_source")):
        errors.append("voice_or_srt_source must be a non-empty string or null")

    templates = {
        item.get("id"): item
        for item in registry.get("templates", [])
        if isinstance(item, dict) and nonempty_string(item.get("id"))
    }
    shots = review.get("shots")
    if not isinstance(shots, list) or not shots:
        errors.append("shots must be a non-empty array")
        shots = []

    seen_ids: set[str] = set()
    for index, shot in enumerate(shots):
        prefix = f"shots[{index}]"
        if not isinstance(shot, dict):
            errors.append(f"{prefix} must be an object")
            continue
        missing = sorted(SHOT_FIELDS - set(shot))
        extra = sorted(set(shot) - SHOT_FIELDS)
        if missing:
            errors.append(f"{prefix} missing fields: {', '.join(missing)}")
        if extra:
            errors.append(
                f"{prefix} contains non-legacy fields: {', '.join(extra)}; "
                "compile motion and packaging fields after approval"
            )
        shot_id = shot.get("shot_id")
        if not isinstance(shot_id, str) or not SHOT_ID_RE.fullmatch(shot_id):
            errors.append(f"{prefix}: invalid shot_id")
            shot_id = prefix
        elif shot_id in seen_ids:
            errors.append(f"{prefix}: duplicate shot_id {shot_id}")
        seen_ids.add(str(shot_id))
        prefix = str(shot_id)

        if not isinstance(shot.get("transcript"), str):
            errors.append(f"{prefix}: transcript must be a string")
        if not nonempty_string(shot.get("time_range")):
            errors.append(f"{prefix}: time_range is required")
        if shot.get("semantic_task") not in SEMANTIC_TASKS:
            errors.append(f"{prefix}: invalid semantic_task")
        if not nonempty_string(shot.get("audience_takeaway")):
            errors.append(f"{prefix}: audience_takeaway is required")
        if shot.get("camera_curve") not in CAMERA_CURVES:
            errors.append(f"{prefix}: invalid camera_curve")
        if shot.get("texture") not in TEXTURES:
            errors.append(f"{prefix}: invalid texture")
        if shot.get("status") not in STATUSES:
            errors.append(f"{prefix}: invalid status")
        if not isinstance(shot.get("negative_constraints"), list):
            errors.append(f"{prefix}: negative_constraints must be an array")

        modifiers = shot.get("modifiers")
        if not isinstance(modifiers, list) or len(modifiers) > 2 or not all(isinstance(item, str) for item in modifiers):
            errors.append(f"{prefix}: modifiers must contain at most two strings")
        confidence = shot.get("template_confidence")
        if not isinstance(confidence, (int, float)) or not 0 <= confidence <= 1:
            errors.append(f"{prefix}: template_confidence must be between 0 and 1")

        for field in ("evidence_bindings", "material_candidates", "material_bindings", "missing_materials", "text_layers"):
            if not list_value(shot.get(field)):
                errors.append(f"{prefix}: {field} must be an array")
        if isinstance(shot.get("missing_materials"), list) and not all(isinstance(item, str) for item in shot["missing_materials"]):
            errors.append(f"{prefix}: missing_materials must contain strings")
        text_layers = shot.get("text_layers") if isinstance(shot.get("text_layers"), list) else []
        for layer_index, layer in enumerate(text_layers):
            label = f"{prefix}.text_layers[{layer_index}]"
            if not isinstance(layer, dict):
                errors.append(f"{label} must be an object")
                continue
            missing_layer = sorted(TEXT_LAYER_FIELDS - set(layer))
            extra_layer = sorted(set(layer) - TEXT_LAYER_FIELDS)
            if missing_layer:
                errors.append(f"{label} missing fields: {', '.join(missing_layer)}")
            if extra_layer:
                errors.append(f"{label} contains non-legacy fields: {', '.join(extra_layer)}")

        visual = shot.get("visual_decision")
        route = shot.get("production_route")
        template_id = shot.get("template_id")
        if visual not in VISUAL_DECISIONS:
            errors.append(f"{prefix}: invalid visual_decision")
        elif visual == "packaging":
            if route not in ROUTES:
                errors.append(f"{prefix}: packaging requires a production_route")
            template = templates.get(template_id)
            if template is None:
                errors.append(f"{prefix}: unknown template_id {template_id!r}")
            else:
                if route not in template.get("routes", []):
                    errors.append(f"{prefix}: route {route!r} is not allowed by {template_id}")
                if template.get("material_gate") and not shot.get("evidence_bindings"):
                    errors.append(f"{prefix}: {template_id} requires real evidence_bindings")
            if isinstance(confidence, (int, float)) and confidence < 0.70 and shot.get("status") not in {"draft", "needs_prompt_review"}:
                errors.append(f"{prefix}: low-confidence template cannot enter an approved state")
        else:
            if route is not None or template_id is not None:
                errors.append(f"{prefix}: {visual} must not carry a route/template")

        evidence_bindings = shot.get("evidence_bindings") if isinstance(shot.get("evidence_bindings"), list) else []
        if route == "EVIDENCE_BINDING" and not evidence_bindings:
            errors.append(f"{prefix}: EVIDENCE_BINDING requires evidence_bindings")
        for binding_index, binding in enumerate(evidence_bindings):
            label = f"{prefix}.evidence_bindings[{binding_index}]"
            if not isinstance(binding, dict):
                errors.append(f"{label} must be an object")
                continue
            missing_binding = sorted(EVIDENCE_FIELDS - set(binding))
            extra_binding = sorted(set(binding) - EVIDENCE_FIELDS)
            if missing_binding:
                errors.append(f"{label} missing fields: {', '.join(missing_binding)}")
            if extra_binding:
                errors.append(f"{label} contains non-legacy fields: {', '.join(extra_binding)}")
            if not nonempty_string(binding.get("source")) or not nonempty_string(binding.get("locator")):
                errors.append(f"{label}: source and locator are required")
            if args.check_files:
                validate_file_binding(
                    path_value=binding.get("path"),
                    declared_hash=binding.get("sha256"),
                    label=label,
                    errors=errors,
                )

        candidates = shot.get("material_candidates") if isinstance(shot.get("material_candidates"), list) else []
        for candidate_index, candidate in enumerate(candidates):
            label = f"{prefix}.material_candidates[{candidate_index}]"
            if not isinstance(candidate, dict):
                errors.append(f"{label} must be an object")
                continue
            missing_candidate = sorted(CANDIDATE_REQUIRED - set(candidate))
            extra_candidate = sorted(set(candidate) - CANDIDATE_FIELDS)
            if missing_candidate:
                errors.append(f"{label} missing fields: {', '.join(missing_candidate)}")
            if extra_candidate:
                errors.append(f"{label} contains non-legacy fields: {', '.join(extra_candidate)}")
        if candidates and shot.get("status") not in {"draft", "blocked_unverified_rights", "needs_prompt_review"}:
            errors.append(f"{prefix}: unresolved material_candidates cannot enter an approved state")

        material_bindings = shot.get("material_bindings") if isinstance(shot.get("material_bindings"), list) else []
        for binding_index, binding in enumerate(material_bindings):
            label = f"{prefix}.material_bindings[{binding_index}]"
            if not isinstance(binding, dict):
                errors.append(f"{label} must be an object")
                continue
            missing_binding = sorted(MATERIAL_REQUIRED - set(binding))
            extra_binding = sorted(set(binding) - MATERIAL_FIELDS)
            if missing_binding:
                errors.append(f"{label} missing fields: {', '.join(missing_binding)}")
            if extra_binding:
                errors.append(f"{label} contains non-legacy fields: {', '.join(extra_binding)}")
            if binding.get("evidence_level") != "D":
                errors.append(f"{label}: support material must remain evidence_level D")
            license_status = binding.get("license_status")
            source_site = str(binding.get("source_site", "")).lower()
            if source_site in X_SITES and license_status != "verified_asset_license":
                errors.append(f"{label}: X material requires verified_asset_license")
            if shot.get("status") not in {"draft", "blocked_unverified_rights", "needs_prompt_review"} and license_status not in VERIFIED_LICENSES:
                errors.append(f"{label}: approved material requires a verified license")
            if args.check_files:
                validate_file_binding(
                    path_value=binding.get("local_path"),
                    declared_hash=binding.get("sha256"),
                    label=label,
                    errors=errors,
                )
        if visual == "source_broll" and not material_bindings and not shot.get("missing_materials"):
            errors.append(f"{prefix}: source_broll requires material_bindings or an explicit missing_materials entry")

        if isinstance(shot.get("h3_prompt"), str) and shot.get("h3_prompt", "").strip():
            warnings.append(f"{prefix}: h3_prompt is retained by the legacy schema but MiniMax execution is disabled")

    for message in errors:
        print(f"ERROR: {message}", file=sys.stderr)
    for message in warnings:
        print(f"WARNING: {message}", file=sys.stderr)
    print(
        json.dumps(
            {
                "ok": not errors,
                "schema_profile": "legacy_review_v1",
                "errors": len(errors),
                "warnings": len(warnings),
            },
            ensure_ascii=False,
        )
    )
    return 0 if not errors else 1


if __name__ == "__main__":
    raise SystemExit(main())
