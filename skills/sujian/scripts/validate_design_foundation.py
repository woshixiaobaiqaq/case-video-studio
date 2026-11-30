#!/usr/bin/env python3
"""Validate the mandatory semantic visual-director sidecar before template execution."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

from memory_receipt import verify_receipt


SKILL_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_STRATEGY_REGISTRY = SKILL_ROOT / "assets/production-strategies.registry.json"
EXPRESSION_RECIPE_REGISTRY = SKILL_ROOT / "assets/validated-expression-recipes.registry.json"
COGNITIVE_TASKS = {"CLAIM", "EVIDENCE", "COMPARE", "NUMBER", "PROCESS", "DIALOGUE", "NARRATIVE", "TRANSITION", "BREATH"}
ROUTES = {"EVIDENCE_BINDING", "source_broll", "BACKGROUND_BROLL", "EDITORIAL_MG", "no_visual"}
MATERIAL_ROLES = {"real_evidence", "display_object", "background_broll", "abstract_concept", "none"}
ROUTE_MATERIAL_ROLE = {
    "EVIDENCE_BINDING": "real_evidence",
    "source_broll": "display_object",
    "BACKGROUND_BROLL": "background_broll",
    "EDITORIAL_MG": "abstract_concept",
    "no_visual": "none",
}
REQUIRED_TEXT = {
    "narration_unit", "audience_takeaway", "viewer_question", "proof_or_feeling_needed", "literal_referent",
    "forbidden_literalization", "visual_subject",
    "composition_thesis", "focal_point", "reading_order", "semantic_crop_goal", "motion_purpose", "transition_logic",
}


def read_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON root must be an object: {path}")
    return value


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def nonempty(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def time_seconds(value: str) -> float:
    match = re.fullmatch(r"(\d{2}):(\d{2}):(\d{2})[.,](\d{3})", value)
    if not match:
        raise ValueError(f"invalid exact time: {value}")
    hours, minutes, seconds, millis = map(int, match.groups())
    return hours * 3600 + minutes * 60 + seconds + millis / 1000


def review_route(shot: dict[str, Any], card: dict[str, Any]) -> str:
    if shot.get("visual_decision") == "source_broll":
        return "BACKGROUND_BROLL" if card.get("material_role") == "background_broll" else "source_broll"
    if shot.get("visual_decision") == "no_visual":
        return "no_visual"
    return str(shot.get("production_route"))


def validate_approval(approval: dict[str, Any], design_path: Path, memory_path: Path, shot_ids: list[str]) -> None:
    gate = approval.get("design_approval")
    if not isinstance(gate, dict):
        raise ValueError("approval.design_approval is required")
    if gate.get("design_foundation_sha256") != sha256_file(design_path):
        raise ValueError("design approval hash mismatch")
    if gate.get("memory_receipt_sha256") != sha256_file(memory_path):
        raise ValueError("design approval memory receipt hash mismatch")
    for key in ("design_spine", "hook_0_10", "per_shot_design", "preview_scope"):
        if gate.get(key) != "approved":
            raise ValueError(f"design approval gate is not approved: {key}")
    if sorted(gate.get("approved_shots", [])) != sorted(shot_ids):
        raise ValueError("design approval does not cover every design/review shot")


def strategy_indexes(registry: dict[str, Any]) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    if registry.get("registry_id") != "direct-video-packaging-semantic-visual-decision-v2":
        raise ValueError("unsupported production strategy registry")
    primary = {
        item["id"]: item
        for item in registry.get("capabilities", [])
        if isinstance(item, dict) and nonempty(item.get("id"))
    }
    modifiers = {
        item["id"]: item
        for item in registry.get("modifiers", [])
        if isinstance(item, dict) and nonempty(item.get("id"))
    }
    if not primary or not modifiers:
        raise ValueError("production strategy registry is incomplete")
    return primary, modifiers


def validate_production_strategy(
    *,
    card: dict[str, Any],
    card_index: int,
    primary_index: dict[str, dict[str, Any]],
    modifier_index: dict[str, dict[str, Any]],
) -> None:
    shot_id = card.get("shot_id")
    selection = card.get("production_strategy")
    if not isinstance(selection, dict):
        raise ValueError(f"{shot_id}: production_strategy is required before template selection")
    if selection.get("semantic_strategy_id") != "SVS01_SEMANTIC_VISUAL_DECISION":
        raise ValueError(f"{shot_id}: semantic_strategy_id must be SVS01_SEMANTIC_VISUAL_DECISION")
    capability_ids = selection.get("capability_ids")
    if not isinstance(capability_ids, list) or not 1 <= len(capability_ids) <= 3:
        raise ValueError(f"{shot_id}: capability_ids must contain one to three IDs")
    if len(capability_ids) != len(set(capability_ids)):
        raise ValueError(f"{shot_id}: capability_ids must be unique")
    capabilities = []
    for capability_id in capability_ids:
        capability = primary_index.get(capability_id)
        if capability is None:
            raise ValueError(f"{shot_id}: unknown semantic visual capability {capability_id!r}")
        if card.get("chosen_route") not in capability.get("allowed_routes", []):
            raise ValueError(f"{shot_id}: {capability_id} is incompatible with route {card.get('chosen_route')}")
        if card.get("material_role") not in capability.get("allowed_material_roles", []):
            raise ValueError(f"{shot_id}: {capability_id} is incompatible with material_role {card.get('material_role')}")
        capabilities.append(capability)
    if len(capabilities) > 1 and any(item.get("exclusive_within_shot") is True for item in capabilities):
        raise ValueError(f"{shot_id}: exclusive capability cannot be combined within one shot")
    modifier_ids = selection.get("modifier_ids")
    if not isinstance(modifier_ids, list) or len(modifier_ids) > 2:
        raise ValueError(f"{shot_id}: modifier_ids must contain at most two IDs")
    if len(modifier_ids) != len(set(modifier_ids)):
        raise ValueError(f"{shot_id}: modifier_ids must be unique")
    for modifier_id in modifier_ids:
        modifier = modifier_index.get(modifier_id)
        if modifier is None:
            raise ValueError(f"{shot_id}: unknown production strategy modifier {modifier_id!r}")
        if not any(capability_id in modifier.get("allowed_capabilities", []) for capability_id in capability_ids):
            raise ValueError(f"{shot_id}: {modifier_id} is incompatible with selected capabilities")
        if modifier.get("first_shot_only") is True and card_index != 0:
            raise ValueError(f"{shot_id}: {modifier_id} is first-shot-only")
    if not nonempty(selection.get("selection_reason")):
        raise ValueError(f"{shot_id}: production_strategy.selection_reason is required")


def validate_expression_recipe(card: dict[str, Any], recipe_registry: dict[str, Any]) -> None:
    recipe_id = card.get("expression_recipe_id")
    if recipe_id is None:
        return
    recipes = {item.get("id"): item for item in recipe_registry.get("recipes", []) if isinstance(item, dict)}
    recipe = recipes.get(recipe_id)
    shot_id = card.get("shot_id")
    if recipe is None:
        raise ValueError(f"{shot_id}: unknown expression_recipe_id {recipe_id!r}")
    if card.get("chosen_route") not in recipe.get("compatible_routes", []):
        raise ValueError(f"{shot_id}: {recipe_id} is incompatible with route {card.get('chosen_route')}")
    selected = set(card.get("production_strategy", {}).get("capability_ids", []))
    required = set(recipe.get("capability_ids", []))
    if not required.issubset(selected):
        raise ValueError(f"{shot_id}: {recipe_id} requires capabilities {sorted(required)}")


def validate_design(design_path: Path, review_path: Path, memory_path: Path, approval_path: Path | None = None) -> dict[str, Any]:
    design = read_json(design_path)
    review = read_json(review_path)
    memory = verify_receipt(memory_path)
    strategy_registry = read_json(DEFAULT_STRATEGY_REGISTRY)
    expression_recipe_registry = read_json(EXPRESSION_RECIPE_REGISTRY)
    primary_index, modifier_index = strategy_indexes(strategy_registry)
    if design.get("kind") != "direct-video-packaging-design-foundation" or design.get("schema_version") != "1.0.0":
        raise ValueError("unsupported design foundation")
    if design.get("project_id") != review.get("project_id") or design.get("project_id") != memory.get("project_id"):
        raise ValueError("design/review/memory project_id mismatch")
    if design.get("review_sheet_version") != review.get("version"):
        raise ValueError("design review_sheet_version mismatch")
    if design.get("memory_receipt_sha256") != sha256_file(memory_path):
        raise ValueError("design memory_receipt_sha256 mismatch")
    spine = design.get("design_spine")
    if not isinstance(spine, dict):
        raise ValueError("design_spine is required")
    for key in ("central_conflict", "viewer_promise", "visual_strategy", "evidence_rhythm", "opening_logic", "ending_logic", "density_arc"):
        if not nonempty(spine.get(key)):
            raise ValueError(f"design_spine.{key} is required")

    review_shots = [shot for shot in review.get("shots", []) if isinstance(shot, dict)]
    shot_ids = [shot.get("shot_id") for shot in review_shots]
    if not shot_ids or any(not isinstance(shot_id, str) or not shot_id for shot_id in shot_ids):
        raise ValueError("review must contain non-empty shot_ids")
    if len(shot_ids) != len(set(shot_ids)):
        raise ValueError("review shot_ids must be unique")
    cards = design.get("shots")
    if not isinstance(cards, list) or [card.get("shot_id") for card in cards if isinstance(card, dict)] != shot_ids:
        raise ValueError("design cards must match review shots in exact order")
    by_id = {shot["shot_id"]: shot for shot in review_shots}
    high_density_previous = False
    for index, card in enumerate(cards):
        if not isinstance(card, dict):
            raise ValueError(f"design card {index} must be an object")
        shot_id = card.get("shot_id")
        for key in REQUIRED_TEXT:
            if not nonempty(card.get(key)):
                raise ValueError(f"{shot_id}: {key} is required before template selection")
        if card.get("cognitive_task") not in COGNITIVE_TASKS:
            raise ValueError(f"{shot_id}: invalid cognitive_task")
        if card.get("chosen_route") not in ROUTES:
            raise ValueError(f"{shot_id}: invalid chosen_route")
        if card.get("material_role") not in MATERIAL_ROLES:
            raise ValueError(f"{shot_id}: invalid material_role")
        expected_role = ROUTE_MATERIAL_ROLE[card["chosen_route"]]
        if card.get("material_role") != expected_role:
            raise ValueError(
                f"{shot_id}: chosen_route {card['chosen_route']} requires material_role {expected_role}"
            )
        if card.get("information_density") not in {"low", "medium", "high"}:
            raise ValueError(f"{shot_id}: invalid information_density")
        if card.get("visual_subject_count") != 1:
            raise ValueError(f"{shot_id}: exactly one visual subject is required")
        rejected = card.get("rejected_routes_and_reason")
        if not isinstance(rejected, list) or len(rejected) < 2 or any(not isinstance(item, dict) or item.get("route") not in ROUTES or not nonempty(item.get("reason")) for item in rejected):
            raise ValueError(f"{shot_id}: at least two rejected routes with reasons are required")
        if card["chosen_route"] in {item["route"] for item in rejected}:
            raise ValueError(f"{shot_id}: chosen route cannot be rejected")
        risks = card.get("risk_and_negative")
        if not isinstance(risks, list) or not risks or not all(nonempty(item) for item in risks):
            raise ValueError(f"{shot_id}: risk_and_negative is required")
        if card.get("chosen_route") != review_route(by_id[shot_id], card):
            raise ValueError(f"{shot_id}: design route and legacy review route disagree")
        if card.get("cognitive_task") != by_id[shot_id].get("semantic_task") or card.get("audience_takeaway") != by_id[shot_id].get("audience_takeaway"):
            raise ValueError(f"{shot_id}: design semantics and legacy review disagree")
        validate_production_strategy(
            card=card,
            card_index=index,
            primary_index=primary_index,
            modifier_index=modifier_index,
        )
        validate_expression_recipe(card, expression_recipe_registry)
        template = card.get("template_candidate")
        if by_id[shot_id].get("visual_decision") == "packaging":
            if not nonempty(template) or template != by_id[shot_id].get("template_id"):
                raise ValueError(f"{shot_id}: template candidate must be selected last and match review")
        elif template is not None:
            raise ValueError(f"{shot_id}: non-packaging shot must not carry template_candidate")
        if card.get("material_role") == "background_broll" and card.get("shotcraft_policy") != "not_required_background":
            raise ValueError(f"{shot_id}: background B-roll must not require Shotcraft")
        if card.get("material_role") in {"real_evidence", "display_object"} and card.get("shotcraft_policy") not in {"allowed_after_geometry", "required_after_geometry"}:
            raise ValueError(f"{shot_id}: display object needs an explicit geometry-gated Shotcraft policy")
        if high_density_previous and card.get("information_density") == "high" and not card.get("clears_previous_scene"):
            raise ValueError(f"{shot_id}: consecutive high-density shot must clear the previous scene")
        high_density_previous = card.get("information_density") == "high"

    hook = design.get("hook_block")
    if not isinstance(hook, dict) or hook.get("status") != "ready_for_separate_approval":
        raise ValueError("hook_block is required")
    hook_range = str(hook.get("time_range", ""))
    try:
        hook_start, hook_end = hook_range.split("-", 1)
    except ValueError:
        raise ValueError("hook_block.time_range must be exact") from None
    if time_seconds(hook_start) != 0 or time_seconds(hook_end) > 10.0:
        raise ValueError("hook block must start at zero and end within 10 seconds")
    if hook.get("ordinary_broll_only") is not False or not hook.get("shot_ids"):
        raise ValueError("first 10 seconds cannot be ordinary B-roll only")
    if hook.get("timing_basis") not in {"final_voice_track", "planned_0_10_prevoice"}:
        raise ValueError("hook_block.timing_basis must bind final voice or an explicit pre-voice 0-10 plan")
    if hook.get("timing_basis") == "planned_0_10_prevoice" and hook.get("needs_timing") is not True:
        raise ValueError("pre-voice hook planning must retain needs_timing=true without bypassing hook design")
    if hook.get("timing_basis") == "final_voice_track" and hook.get("needs_timing") is not False:
        raise ValueError("final-voice hook timing must set needs_timing=false")
    hook_shots = hook.get("shot_ids")
    if any(shot_id not in set(shot_ids) for shot_id in hook_shots) or shot_ids[0] not in hook_shots:
        raise ValueError("hook block must reference valid shots and include the first review shot")
    for key in ("recognizable_subject", "conflict_phrase", "evidence_handoff"):
        if not nonempty(hook.get(key)):
            raise ValueError(f"hook_block.{key} is required")

    ending = design.get("ending_block")
    if not isinstance(ending, dict) or not ending.get("shot_ids") or ending.get("freeze_frame") is not True or ending.get("extra_tail_frames") != 0:
        raise ValueError("ending must provide callback, freeze frame, and zero extra tail frames")
    ending_shots = ending.get("shot_ids")
    if any(shot_id not in set(shot_ids) for shot_id in ending_shots) or shot_ids[-1] not in ending_shots:
        raise ValueError("ending block must reference valid shots and include the final review shot")
    for key in ("callback_to_hook", "visual_conclusion"):
        if not nonempty(ending.get(key)):
            raise ValueError(f"ending_block.{key} is required")
    if approval_path:
        approval = read_json(approval_path)
        validate_approval(approval, design_path, memory_path, shot_ids)
    return {"ok": True, "status": "READY", "project_id": design["project_id"], "shots": len(cards), "hook_shots": len(hook["shot_ids"]), "design_foundation_sha256": sha256_file(design_path), "memory_receipt_sha256": sha256_file(memory_path), "production_strategy_registry_id": strategy_registry["registry_id"], "production_strategy_registry_sha256": sha256_file(DEFAULT_STRATEGY_REGISTRY), "first_layer_fail_closed": True}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--design", type=Path, required=True)
    parser.add_argument("--review", type=Path, required=True)
    parser.add_argument("--memory-receipt", type=Path, required=True)
    parser.add_argument("--approval", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(validate_design(args.design.resolve(), args.review.resolve(), args.memory_receipt.resolve(), args.approval.resolve() if args.approval else None), ensure_ascii=False))
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
