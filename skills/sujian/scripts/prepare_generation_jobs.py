#!/usr/bin/env python3
"""Compile approved legacy review shots into fixed real-material execution jobs."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from memory_receipt import verify_receipt
from validate_design_foundation import validate_design
from shell_themes import resolve_theme, theme_lock, validate_theme_approval


SKILL_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PACKAGING_PROFILE = SKILL_ROOT / "assets/fixed-packaging.profile.json"
DEFAULT_STRATEGY_REGISTRY = SKILL_ROOT / "assets/production-strategies.registry.json"
DEFAULT_EXPRESSION_RECIPE_REGISTRY = SKILL_ROOT / "assets/validated-expression-recipes.registry.json"
CONNECTION = "storyboard -> approval -> deterministic_resolver -> portable_binding -> HyperFrames"
EXACT_TIME_RANGE = re.compile(
    r"^\d{2}:\d{2}:\d{2}[.,]\d{3}-\d{2}:\d{2}:\d{2}[.,]\d{3}$"
)
BLOCKED_REVIEW_STATES = {
    "draft",
    "blocked_missing_material",
    "blocked_unverified_rights",
    "changes_requested",
}
VERIFIED_LICENSES = {"verified_asset_license", "verified_site_terms"}
X_SITES = {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}
VIDEO_SUFFIXES = {".mp4", ".mov", ".mkv", ".webm", ".m4v"}


def load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ValueError(f"file not found: {path}") from None
    except json.JSONDecodeError as exc:
        raise ValueError(f"invalid JSON in {path}: {exc}") from None


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def atomic_write(path: Path, payload: dict[str, Any], force: bool) -> None:
    if path.exists() and not force:
        raise ValueError(f"output exists; pass --force to replace: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except FileNotFoundError:
            pass
        raise


def unique_strings(value: Any, field: str) -> list[str]:
    if not isinstance(value, list) or not all(isinstance(item, str) and item for item in value):
        raise ValueError(f"{field} must be an array of non-empty strings")
    if len(value) != len(set(value)):
        raise ValueError(f"{field} contains duplicates")
    return value


def resolve_ffprobe(explicit: Optional[str] = None) -> str:
    candidates = [
        explicit,
        os.environ.get("DIRECT_VIDEO_FFPROBE"),
        shutil.which("ffprobe"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file() and os.access(candidate, os.X_OK):
            return str(Path(candidate).resolve())
    raise ValueError("ffprobe is unavailable; install it or set DIRECT_VIDEO_FFPROBE")


def probe_dimensions(path: Path, ffprobe: str) -> dict[str, Any]:
    if not path.is_file():
        raise ValueError(f"real material file is missing: {path}")
    result = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,codec_name",
            "-of",
            "json",
            str(path),
        ],
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        detail = result.stderr.strip() or "no readable video stream"
        raise ValueError(
            f"ffprobe cannot read the bound real material {path}: {detail}. "
            "Bind a raster image or video at 956x998; do not pass a PDF or an unbound source file"
        )
    streams = json.loads(result.stdout or "{}").get("streams", [])
    if len(streams) != 1:
        raise ValueError(
            f"ffprobe expected one visual stream for {path}; bind one 956x998 raster image or video"
        )
    stream = streams[0]
    width = stream.get("width")
    height = stream.get("height")
    if not isinstance(width, int) or not isinstance(height, int):
        raise ValueError(f"ffprobe returned invalid dimensions for {path}")
    return {
        "path": str(path.resolve()),
        "width": width,
        "height": height,
        "codec_name": stream.get("codec_name"),
        "ffprobe": ffprobe,
    }


def validate_fixed_profile(profile: dict[str, Any]) -> dict[str, Any]:
    expected = {
        ("publisher_canvas", "width"): 1080,
        ("publisher_canvas", "height"): 1920,
        ("publisher_canvas", "background"): "#090b0a",
        ("publisher_canvas", "grid_accent"): "rgba(0,245,154,0.12)",
        ("window_shell", "x"): 43,
        ("window_shell", "y"): 215,
        ("window_shell", "width"): 992,
        ("window_shell", "height"): 1380,
        ("window_shell", "background"): "#f2f0e9",
        ("window_shell", "ink"): "#0b0d0c",
        ("window_shell", "border_width"): 4,
        ("window_shell", "titlebar_height"): 109,
        ("window_controls", "red"): "#ff4d4d",
        ("window_controls", "yellow"): "#ffd43b",
        ("window_controls", "green"): "#00f59a",
        ("content_master", "x"): 61,
        ("content_master", "y"): 324,
        ("content_master", "relative_x"): 18,
        ("content_master", "relative_y"): 109,
        ("content_master", "width"): 956,
        ("content_master", "height"): 998,
        ("content_master", "aspect_ratio"): "478:499",
        ("content_master", "coordinate_space"): "CONTENT_MASTER_PIXELS",
        ("content_master", "fit_policy"): "offline_semantic_reframe_full_bleed",
        ("content_master", "background"): "#0b0d0c",
        ("content_master", "accent"): "#00f59a",
        ("content_master", "paper"): "#f2f0e9",
        ("topic_panel", "note_background"): "#b8ff38",
        ("topic_panel", "text"): "#0b0d0c",
        ("topic_panel", "relative_x"): 18,
        ("topic_panel", "relative_y"): 1107,
        ("topic_panel", "width"): 956,
        ("topic_panel", "height"): 255,
        ("topic_panel", "background"): "#f2f0e9",
        ("caption", "position"): "bottom_center_inside_content_master",
        ("caption", "left"): 28,
        ("caption", "right"): 28,
        ("caption", "bottom"): 16,
        ("caption", "height"): 96,
        ("caption", "max_visible_lines"): 1,
        ("caption", "font_family"): "Source Han Tech",
        ("caption", "font_file"): "assets/base-r15-reference-source/fonts/SourceHanSansCN-Heavy.otf",
        ("caption", "font_size"): 46,
        ("caption", "font_weight"): 900,
        ("caption", "line_height"): 1.08,
        ("caption", "letter_spacing_em"): -0.04,
        ("caption", "fill"): "#ffffff",
        ("caption", "stroke"): "#0b0d0c",
        ("caption", "stroke_width"): 6,
        ("caption", "text_shadow"): "0 4px 0 #0b0d0c",
        ("caption", "background"): "none",
        ("caption", "time_base"): "final_voice_track",
        ("caption", "overflow_policy"): "next_caption_at_spoken_semantic_boundary",
        ("caption", "shrink_to_fit"): False,
        ("title_note", "placement"): "topic_panel_bottom_left",
        ("title_note", "static"): True,
        ("title_note", "avoid_platform_top_and_right"): True,
        ("title_note", "content_headline_may_repeat_title"): False,
        ("title_note", "width"): 600,
        ("title_note", "height"): 184,
        ("title_note", "headline_font_size"): 62,
        ("title_note", "subtitle_font_size"): 34,
        ("source_contract", "authority_id"): "hyperframes-base-r15-real-source",
        ("source_contract", "read_before_every_run"): True,
        ("evidence_display", "hud_media_camera_same_group"): True,
        ("evidence_display", "endpoint_clamped_to_content_master"): True,
        ("background_broll", "shotcraft_required"): False,
        ("background_broll", "extra_animation_required"): False,
        ("audio", "voice"): "刘飞 2.0",
        ("audio", "voice_speed"): 1.0,
        ("audio", "technology_bgm_gain_db"): -20,
        ("audio", "narration_sidechain"): "disabled",
        ("audio", "music_may_change_video_duration"): False,
        ("audio", "sfx_policy"): "semantic_key_nodes_only",
        ("audio", "full_minute_min_sfx"): 6,
        ("audio", "tail_sfx_count_le_30_seconds"): 2,
        ("audio", "tail_sfx_count_gt_30_seconds"): 3,
        ("audio", "opening_sfx_required_before_seconds"): 1.0,
        ("audio", "short_prompt_preferred"): True,
        ("audio", "short_prompt_max_duration_seconds"): 1.5,
        ("audio", "long_sfx_requires_exception_reason"): True,
        ("motion", "shell_locked"): True,
        ("motion", "content_only"): True,
        ("motion", "single_paused_seek_safe_timeline"): True,
    }
    if profile.get("profile_id") != "window-956x998-locked-v1" or profile.get("locked") is not True:
        raise ValueError("fixed packaging profile identity or lock flag drifted")
    for (section, key), value in expected.items():
        if not isinstance(profile.get(section), dict) or profile[section].get(key) != value:
            raise ValueError(f"fixed packaging profile drifted at {section}.{key}")
    if profile.get("paid_generation_tasks") != 0:
        raise ValueError("fixed packaging profile must keep paid_generation_tasks=0")
    master = profile["content_master"]
    return {
        "profile_id": profile["profile_id"],
        "width": master["width"],
        "height": master["height"],
        "coordinate_space": "CONTENT_MASTER_PIXELS",
        "fit_policy": "offline_semantic_reframe_full_bleed",
    }


def validate_review_markdown(path: Path, design_path: Path, memory_path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    required = ("## 全片设计脊柱", "## 第一层设计卡摘要", "## 逐镜模板/素材/动效")
    missing = [item for item in required if item not in text]
    if missing:
        raise ValueError(f"review-sheet.md lacks required design sections: {', '.join(missing)}")
    design_marker = f"design-foundation-sha256: {sha256_file(design_path)}"
    memory_marker = f"memory-receipt-sha256: {sha256_file(memory_path)}"
    if design_marker not in text or memory_marker not in text:
        raise ValueError("review-sheet.md does not bind the current design foundation and memory receipt")


def verified_evidence(shot_id: str, bindings: Any) -> list[dict[str, Any]]:
    if not isinstance(bindings, list):
        raise ValueError(f"{shot_id}: evidence_bindings must be an array")
    output: list[dict[str, Any]] = []
    for index, binding in enumerate(bindings):
        if not isinstance(binding, dict):
            raise ValueError(f"{shot_id}: evidence_bindings[{index}] must be an object")
        raw_path = binding.get("path")
        if not isinstance(raw_path, str) or not Path(raw_path).is_file():
            raise ValueError(f"{shot_id}: evidence file is missing: {raw_path!r}")
        path = Path(raw_path)
        observed = sha256_file(path)
        declared = binding.get("sha256")
        if declared is not None and declared != observed:
            raise ValueError(f"{shot_id}: evidence hash mismatch: {path}")
        item = dict(binding)
        item["path"] = str(path.resolve())
        item["observed_sha256"] = observed
        item["asset_id"] = f"evidence_{observed[:16]}_{index:02d}"
        output.append(item)
    return output


def verified_materials(shot_id: str, bindings: Any) -> list[dict[str, Any]]:
    if not isinstance(bindings, list):
        raise ValueError(f"{shot_id}: material_bindings must be an array")
    output: list[dict[str, Any]] = []
    for index, binding in enumerate(bindings):
        if not isinstance(binding, dict):
            raise ValueError(f"{shot_id}: material_bindings[{index}] must be an object")
        if binding.get("evidence_level") != "D":
            raise ValueError(f"{shot_id}: support material must remain evidence level D")
        license_status = binding.get("license_status")
        if license_status not in VERIFIED_LICENSES:
            raise ValueError(f"{shot_id}: support material license is not verified")
        source_site = str(binding.get("source_site", "")).lower()
        if source_site in X_SITES and license_status != "verified_asset_license":
            raise ValueError(f"{shot_id}: X support material requires asset-level authorization")
        raw_path = binding.get("local_path")
        if not isinstance(raw_path, str) or not Path(raw_path).is_file():
            raise ValueError(f"{shot_id}: support material file is missing: {raw_path!r}")
        path = Path(raw_path)
        observed = sha256_file(path)
        if observed != binding.get("sha256"):
            raise ValueError(f"{shot_id}: support material hash mismatch: {path}")
        item = dict(binding)
        item["local_path"] = str(path.resolve())
        item["observed_sha256"] = observed
        output.append(item)
    return output


def material_type(path: Path, source_role: str) -> str:
    if path.suffix.lower() in VIDEO_SUFFIXES:
        return "image-sequence"
    if source_role == "evidence":
        return "full-page-capture"
    return "image"


def real_material_execution(
    *,
    shot: dict[str, Any],
    evidence: list[dict[str, Any]],
    materials: list[dict[str, Any]],
    content_master: dict[str, Any],
    ffprobe: str,
    design_card: dict[str, Any],
) -> dict[str, Any]:
    shot_id = shot["shot_id"]
    visual = shot.get("visual_decision")
    route = shot.get("production_route")
    if visual == "source_broll":
        if not materials:
            raise ValueError(f"{shot_id}: source_broll requires a verified local material binding")
        current = materials[0]
        path = Path(current["local_path"])
        source_role = "support_broll"
        locator = current.get("query") or "authorized current-run B-roll"
        source_hash = current["observed_sha256"]
        source_asset_id = current["asset_id"]
        background_only = design_card.get("material_role") == "background_broll"
        display_mode = "native_full_bleed_background" if background_only else "continuous_display_object"
        phase_sequence = ["ESTABLISH", "REVEAL", "READABLE_HOLD", "EXIT_OR_HANDOFF"]
        timeline_role = "transition"
        understanding_task = "summarize"
        hold_frames = 15
    elif route == "EVIDENCE_BINDING":
        if not evidence:
            raise ValueError(f"{shot_id}: EVIDENCE_BINDING requires evidence_bindings")
        current = evidence[0]
        path = Path(current["path"])
        source_role = "evidence"
        locator = current.get("locator") or "verified evidence locator"
        source_hash = current["observed_sha256"]
        source_asset_id = current["asset_id"]
        background_only = False
        display_mode = "source_identity_to_center_focus"
        phase_sequence = ["SOURCE_IDENTITY", "CONTINUOUS_PUSH", "HUD_LOCK", "VISUAL_CENTER_HOLD"]
        timeline_role = "evidence"
        understanding_task = "read"
        hold_frames = 30
    else:
        raise ValueError(f"{shot_id}: real-material execution requested for an unsupported route")

    if not EXACT_TIME_RANGE.fullmatch(str(shot.get("time_range", ""))):
        raise ValueError(f"{shot_id}: real-material atom execution requires an exact time_range")
    probe = probe_dimensions(path, ffprobe)
    expected = (content_master["width"], content_master["height"])
    observed = (probe["width"], probe["height"])
    if observed != expected:
        raise ValueError(
            f"{shot_id}: bound real material must be exactly {expected[0]}x{expected[1]}, "
            f"got {observed[0]}x{observed[1]} from {path}; create an offline semantic reframe/crop binding first"
        )

    media_type = material_type(path, source_role)
    geometry = {
        "status": "VERIFIED",
        "source_width": probe["width"],
        "source_height": probe["height"],
        "source_rect": {"x": 0, "y": 0, "width": probe["width"], "height": probe["height"]},
        "destination_rect": {"x": 0, "y": 0, "width": expected[0], "height": expected[1]},
        "element_rects": [],
        "has_real_state_change": False,
    }
    display_plan = {
        "source_role": source_role,
        "material_type": media_type,
        "display_mode": display_mode,
        "initial_state": "当前真实素材满幅建立身份",
        "target_state": "按第一层设计焦点连续聚焦并在视觉中心停留" if not background_only else "满幅保留素材自身运动",
        "phase_sequence": phase_sequence,
        "readable_hold_frames": hold_frames,
        "continuity_relation": "同一当前素材连续展示；离线语义重构为956x998，禁止运行时 blind cover、黑边或模糊延展",
        "focus_locator": locator,
        "semantic_crop_goal": design_card.get("semantic_crop_goal"),
        "focal_point": design_card.get("focal_point"),
        "hud_media_camera_same_group": not background_only,
        "endpoint_clamped_to_content_master": not background_only,
        "reuse_cognitive_task": shot.get("audience_takeaway"),
        "treatment": "source_faithful",
        "source_geometry": geometry,
    }
    request = {
        "status": "NOT_REQUIRED_BACKGROUND" if background_only else "READY_FOR_RESOLVER",
        "selection_owner": "deterministic_resolver",
        "storyboard_may_generate_atom_ids": False,
        "semantic_action": "none" if background_only else ("inspect" if source_role == "evidence" else "introduce"),
        "understanding_task": "feel" if background_only else understanding_task,
        "timeline_role": timeline_role,
        "energy": "low",
        "atom_budget": 0 if background_only else 1,
        "compatibility_profile": "not_required" if background_only else "memex-portrait-9x16-v1",
        "needs": [] if background_only else [
            {
                "capability": "OPACITY_REVEAL",
                "target_layer": "EVIDENCE",
                "phase": "REVEAL",
                "required_geometry": "CURRENT_ASSET",
                "required": True,
            }
        ],
    }
    hyperframes = {
        "renderer": "HyperFrames",
        "adapter": "NONE" if background_only else "ShotcraftPortableFrameSeekAdapter",
        "timeline_contract": "single_paused_seek_safe",
        "media_owner": "HyperFrames",
        "coordinate_space": "CONTENT_MASTER_PIXELS",
        "connection": CONNECTION,
        "status": "READY_SOURCE_BROLL" if background_only else "READY_TO_COMPILE",
    }
    return {
        "source_asset_id": source_asset_id,
        "source_sha256": source_hash,
        "current_asset_probe": probe,
        "material_display_plan": display_plan,
        "shotcraft_motion_request": request,
        "hyperframes_execution": hyperframes,
    }


def inactive_execution() -> dict[str, Any]:
    return {
        "material_display_plan": None,
        "shotcraft_motion_request": {
            "status": "NOT_REQUIRED",
            "selection_owner": "deterministic_resolver",
            "storyboard_may_generate_atom_ids": False,
            "semantic_action": "none",
            "understanding_task": "none",
            "timeline_role": "none",
            "energy": "none",
            "atom_budget": 0,
            "compatibility_profile": "not_applicable",
            "needs": [],
        },
        "hyperframes_execution": {
            "renderer": "HyperFrames",
            "adapter": "NONE",
            "timeline_contract": "single_paused_seek_safe",
            "media_owner": "HyperFrames",
            "coordinate_space": "CONTENT_MASTER_PIXELS",
            "connection": CONNECTION,
            "status": "NOT_REQUIRED",
        },
    }


def compile_production_strategy(
    design_card: dict[str, Any], strategy_registry: dict[str, Any]
) -> dict[str, Any]:
    selection = design_card["production_strategy"]
    primary_by_id = {
        item["id"]: item for item in strategy_registry.get("capabilities", [])
        if isinstance(item, dict) and item.get("id")
    }
    modifier_by_id = {
        item["id"]: item for item in strategy_registry.get("modifiers", [])
        if isinstance(item, dict) and item.get("id")
    }
    capabilities = [primary_by_id[item] for item in selection["capability_ids"]]
    modifiers = [modifier_by_id[item] for item in selection["modifier_ids"]]
    receipts = []
    for capability in capabilities:
        receipts.extend(capability.get("required_execution_receipts", []))
    for modifier in modifiers:
        receipts.extend(modifier.get("required_execution_receipts", []))
    receipts = list(dict.fromkeys(receipts))
    return {
        "registry_id": strategy_registry["registry_id"],
        "semantic_strategy_id": selection["semantic_strategy_id"],
        "capability_ids": [item["id"] for item in capabilities],
        "modifier_ids": [item["id"] for item in modifiers],
        "selection_reason": selection["selection_reason"],
        "production_recipes": [item["production_recipe"] for item in capabilities],
        "required_execution_receipts": receipts,
    }


def compile_expression_recipe(design_card: dict[str, Any], recipe_registry: dict[str, Any]) -> dict[str, Any] | None:
    recipe_id = design_card.get("expression_recipe_id")
    if recipe_id is None:
        return None
    by_id = {item["id"]: item for item in recipe_registry.get("recipes", []) if isinstance(item, dict) and item.get("id")}
    recipe = by_id[recipe_id]
    return {
        "recipe_id": recipe["id"],
        "runtime_function": recipe["runtime_function"],
        "source_method_sha256": recipe["source_sha256"],
        "css_asset": "assets/validated-expression-recipes.css",
        "js_asset": "assets/validated-expression-recipes.js",
        "required_execution_receipts": recipe["required_receipts"],
        "negative": recipe["negative"],
    }


def validate_expression_recipe_materials(
    shot_id: str,
    recipe: dict[str, Any] | None,
    evidence: list[dict[str, Any]],
    materials: list[dict[str, Any]],
) -> None:
    if recipe is None:
        return
    recipe_id = recipe["recipe_id"]
    if recipe_id == "ER01_STATIC_FEATURE_TOUR":
        if len(evidence) != 1:
            raise ValueError(f"{shot_id}: ER01 requires exactly one frozen static evidence page")
        if Path(evidence[0]["path"]).suffix.lower() in VIDEO_SUFFIXES:
            raise ValueError(f"{shot_id}: ER01 cannot use video material")
    elif recipe_id == "ER02_MULTI_SOURCE_ANATOMY_COMPARE":
        if not 2 <= len(evidence) <= 4:
            raise ValueError(f"{shot_id}: ER02 requires two to four frozen static evidence sources")
        if any(Path(item["path"]).suffix.lower() in VIDEO_SUFFIXES for item in evidence):
            raise ValueError(f"{shot_id}: ER02 cannot use video material")
        hashes = [item["observed_sha256"] for item in evidence]
        if len(hashes) != len(set(hashes)):
            raise ValueError(f"{shot_id}: ER02 evidence sources must have unique SHA-256")
    elif recipe_id == "ER03_DUAL_BROLL_CONTRAST":
        if len(materials) != 2:
            raise ValueError(f"{shot_id}: ER03 requires exactly two B-roll bindings")
        if any(Path(item["local_path"]).suffix.lower() not in VIDEO_SUFFIXES for item in materials):
            raise ValueError(f"{shot_id}: ER03 requires video B-roll for both slots")
        hashes = [item["observed_sha256"] for item in materials]
        if len(set(hashes)) != 2:
            raise ValueError(f"{shot_id}: ER03 B-roll sources must have different SHA-256")
    elif recipe_id == "ER04_MULTI_BROLL_SEMANTIC_MATRIX":
        if not 4 <= len(materials) <= 6:
            raise ValueError(f"{shot_id}: ER04 requires four to six B-roll bindings")
        if any(Path(item["local_path"]).suffix.lower() not in VIDEO_SUFFIXES for item in materials):
            raise ValueError(f"{shot_id}: ER04 requires video B-roll for every slot")
        hashes = [item["observed_sha256"] for item in materials]
        if len(hashes) != len(set(hashes)):
            raise ValueError(f"{shot_id}: ER04 B-roll sources must have unique SHA-256")


def multi_broll_recipe_execution(
    *, shot_id: str, materials: list[dict[str, Any]], content_master: dict[str, Any],
    ffprobe: str, expression_recipe: dict[str, Any]
) -> dict[str, Any]:
    expected = (content_master["width"], content_master["height"])
    slots = []
    probes = []
    for index, material in enumerate(materials):
        path = Path(material["local_path"])
        probe = probe_dimensions(path, ffprobe)
        observed = (probe["width"], probe["height"])
        if observed != expected:
            raise ValueError(
                f"{shot_id}: {expression_recipe['recipe_id']} slot {index + 1} must be exactly "
                f"{expected[0]}x{expected[1]}, got {observed[0]}x{observed[1]}"
            )
        probes.append(probe)
        slots.append({
            "slot_index": index, "asset_id": f"material_{material['observed_sha256'][:16]}_{index:02d}",
            "local_path": str(path.resolve()), "source_sha256": material["observed_sha256"],
            "geometry": {"source_rect": {"x": 0, "y": 0, "width": expected[0], "height": expected[1]},
                         "destination_role": "recipe_card_full_bleed", "fit": "cover"},
        })
    return {
        "material_display_plan": {
            "source_role": "semantic_broll_collection", "display_mode": expression_recipe["recipe_id"],
            "phase_sequence": ["ORDERED_ENTER", "READABLE_HOLD", "CUE_BOUND_EMPHASIS", "EXIT_OR_HANDOFF"],
            "continuity_relation": "each card preserves one distinct current-run source identity",
            "slots": slots,
        },
        "shotcraft_motion_request": {
            "status": "NOT_REQUIRED_VALIDATED_RECIPE", "selection_owner": "validated_expression_recipe",
            "storyboard_may_generate_atom_ids": False, "semantic_action": "compare_or_enumerate",
            "understanding_task": "summarize", "timeline_role": "content", "energy": "low",
            "atom_budget": 0, "compatibility_profile": "validated_expression_recipe_v1", "needs": [],
        },
        "hyperframes_execution": {
            "renderer": "HyperFrames", "adapter": expression_recipe["runtime_function"],
            "timeline_contract": "single_paused_seek_safe", "media_owner": "HyperFrames",
            "coordinate_space": "CONTENT_MASTER_PIXELS", "connection": CONNECTION,
            "status": "READY_VALIDATED_EXPRESSION_RECIPE",
        },
        "current_asset_probe": probes,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--review", required=True, type=Path)
    parser.add_argument("--approval", required=True, type=Path)
    parser.add_argument("--memory-receipt", required=True, type=Path)
    parser.add_argument("--design-foundation", required=True, type=Path)
    parser.add_argument("--review-markdown", required=True, type=Path)
    parser.add_argument("--registry", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--packaging-profile", type=Path, default=DEFAULT_PACKAGING_PROFILE)
    parser.add_argument("--shell-theme", help="registered theme ID; white-fashion-editorial by default; must be covered by approval.shell_theme")
    parser.add_argument("--ffprobe")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    try:
        review = load_json(args.review)
        approval = load_json(args.approval)
        registry = load_json(args.registry)
        packaging_profile = load_json(args.packaging_profile)
        strategy_registry = load_json(DEFAULT_STRATEGY_REGISTRY)
        expression_recipe_registry = load_json(DEFAULT_EXPRESSION_RECIPE_REGISTRY)
        if not all(isinstance(item, dict) for item in (
            review, approval, registry, packaging_profile, strategy_registry, expression_recipe_registry
        )):
            raise ValueError("review, approval, registries, and packaging profile roots must be objects")
        content_master = validate_fixed_profile(packaging_profile)
        shell_theme = resolve_theme(args.shell_theme)
        validate_theme_approval(shell_theme, approval)
        memory_receipt = verify_receipt(args.memory_receipt.resolve())
        design_result = validate_design(
            args.design_foundation.resolve(),
            args.review.resolve(),
            args.memory_receipt.resolve(),
            args.approval.resolve(),
        )
        validate_review_markdown(args.review_markdown.resolve(), args.design_foundation.resolve(), args.memory_receipt.resolve())
        if memory_receipt.get("project_id") != review.get("project_id"):
            raise ValueError("memory receipt project_id does not match review")
        ffprobe = resolve_ffprobe(args.ffprobe)
        if approval.get("review_sheet_version") != review.get("version"):
            raise ValueError("approval review_sheet_version does not match review version")
        if review.get("template_registry_version") != registry.get("version"):
            raise ValueError("review template_registry_version does not match registry")
        scope = approval.get("scope")
        if scope not in {"preview", "final"}:
            raise ValueError("approval scope must be preview or final")
        approved = unique_strings(approval.get("approved_shots"), "approved_shots")
        rejected = unique_strings(approval.get("rejected_shots", []), "rejected_shots")
        if not approved:
            raise ValueError("approved_shots is empty")
        overlap = sorted(set(approved) & set(rejected))
        if overlap:
            raise ValueError(f"shots cannot be both approved and rejected: {', '.join(overlap)}")

        templates = {item["id"]: item for item in registry.get("templates", []) if isinstance(item, dict) and item.get("id")}
        shot_by_id = {
            shot.get("shot_id"): shot
            for shot in review.get("shots", [])
            if isinstance(shot, dict) and shot.get("shot_id")
        }
        design_foundation = load_json(args.design_foundation)
        design_by_id = {card["shot_id"]: card for card in design_foundation.get("shots", [])}
        unknown = sorted(set(approved) - set(shot_by_id))
        if unknown:
            raise ValueError(f"approval references unknown shots: {', '.join(unknown)}")

        jobs: list[dict[str, Any]] = []
        for shot_id in approved:
            shot = shot_by_id[shot_id]
            design_card = design_by_id[shot_id]
            production_strategy = compile_production_strategy(design_card, strategy_registry)
            expression_recipe = compile_expression_recipe(design_card, expression_recipe_registry)
            if expression_recipe:
                production_strategy["required_execution_receipts"] = list(dict.fromkeys(
                    production_strategy["required_execution_receipts"] + expression_recipe["required_execution_receipts"]
                ))
            if shot.get("status") in BLOCKED_REVIEW_STATES:
                raise ValueError(f"{shot_id}: review status {shot.get('status')!r} remains blocked")
            if shot.get("missing_materials"):
                raise ValueError(f"{shot_id}: has missing_materials")
            if shot.get("material_candidates"):
                raise ValueError(f"{shot_id}: has unresolved material_candidates")

            visual = shot.get("visual_decision")
            route = shot.get("production_route")
            template_id = shot.get("template_id")
            template = templates.get(template_id) if template_id else None
            if visual == "packaging":
                confidence = shot.get("template_confidence")
                if not isinstance(confidence, (int, float)) or confidence < 0.70:
                    raise ValueError(f"{shot_id}: template confidence below 0.70")
                if template is None or route not in template.get("routes", []):
                    raise ValueError(f"{shot_id}: template or route is invalid")
            elif visual in {"source_broll", "talking_head", "no_visual"}:
                if route is not None or template_id is not None:
                    raise ValueError(f"{shot_id}: {visual} must not carry a route/template")
            else:
                raise ValueError(f"{shot_id}: unsupported visual_decision {visual!r}")

            evidence = verified_evidence(shot_id, shot.get("evidence_bindings", []))
            materials = verified_materials(shot_id, shot.get("material_bindings", []))
            validate_expression_recipe_materials(shot_id, expression_recipe, evidence, materials)
            multi_broll_recipe = (expression_recipe or {}).get("recipe_id") in {
                "ER03_DUAL_BROLL_CONTRAST", "ER04_MULTI_BROLL_SEMANTIC_MATRIX"
            }
            real_material = visual == "source_broll" or route == "EVIDENCE_BINDING"
            if multi_broll_recipe:
                execution = multi_broll_recipe_execution(
                    shot_id=shot_id, materials=materials, content_master=content_master,
                    ffprobe=ffprobe, expression_recipe=expression_recipe,
                )
                shotcraft_required = False
                stages = ["hyperframes_validated_expression_recipe"]
            elif real_material:
                execution = real_material_execution(
                    shot=shot,
                    evidence=evidence,
                    materials=materials,
                    content_master=content_master,
                    ffprobe=ffprobe,
                    design_card=design_card,
                )
                shotcraft_required = not (visual == "source_broll" and design_card.get("material_role") == "background_broll")
                stages = ["hyperframes_source_broll" if visual == "source_broll" else "hyperframes_real_material"]
                if shotcraft_required:
                    stages.append("shotcraft_portable_atoms")
            else:
                execution = inactive_execution()
                shotcraft_required = False
                if visual == "talking_head":
                    stages = ["source_passthrough"]
                elif visual == "no_visual":
                    stages = ["no_visual"]
                elif route == "EDITORIAL_MG":
                    stages = ["hyperframes_editorial_mg"]
                elif route == "GENERATIVE_NARRATIVE":
                    raise ValueError(
                        f"{shot_id}: MiniMax/generative execution is disabled; "
                        "re-route to verified real material or deterministic HyperFrames MG"
                    )
                else:
                    raise ValueError(f"{shot_id}: unsupported route {route!r}")

            jobs.append(
                {
                    "job_id": f"{review.get('version')}--{shot_id}--{scope}",
                    "shot_id": shot_id,
                    "scope": scope,
                    "route": route,
                    "visual_decision": visual,
                    "template_id": template_id,
                    "time_range": shot.get("time_range"),
                    "stages": stages,
                    "adapter_required": False,
                    "shotcraft_required": shotcraft_required,
                    "status": "ready_for_shotcraft_resolution" if shotcraft_required else "ready",
                    "h3_prompt": None,
                    "h3_prompt_sha256": None,
                    "codex_overlay_plan": shot.get("codex_overlay_plan"),
                    "evidence_bindings": evidence,
                    "material_bindings": materials,
                    "material_display_plan": execution.get("material_display_plan"),
                    "shotcraft_motion_request": execution["shotcraft_motion_request"],
                    "hyperframes_execution": execution["hyperframes_execution"],
                    "current_asset_probe": execution.get("current_asset_probe"),
                    "negative_constraints": shot.get("negative_constraints", []),
                    "production_strategy": production_strategy,
                    "expression_recipe": expression_recipe,
                    "design_foundation_card_sha256": sha256_bytes(
                        (json.dumps(design_card, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")
                    ),
                }
            )

        payload = {
            "project_id": review.get("project_id"),
            "review_sheet_version": review.get("version"),
            "review_schema_profile": "legacy_review_v1",
            "template_registry_version": registry.get("version"),
            "execution_contract_version": "1.0.0",
            "content_master": content_master,
            "fixed_packaging_profile": packaging_profile,
            "fixed_packaging_profile_sha256": sha256_file(args.packaging_profile),
            "shell_theme": theme_lock(shell_theme),
            "scope": scope,
            "paid_generation_tasks": 0,
            "minimax_execution": "disabled",
            "compiled_at": datetime.now(timezone.utc).isoformat(),
            "review_sha256": sha256_file(args.review),
            "approval_sha256": sha256_file(args.approval),
            "memory_receipt_sha256": sha256_file(args.memory_receipt),
            "design_foundation_sha256": design_result["design_foundation_sha256"],
            "production_strategy_registry_id": strategy_registry["registry_id"],
            "production_strategy_registry_sha256": sha256_file(DEFAULT_STRATEGY_REGISTRY),
            "expression_recipe_registry_sha256": sha256_file(DEFAULT_EXPRESSION_RECIPE_REGISTRY),
            "review_markdown_sha256": sha256_file(args.review_markdown),
            "first_layer_fail_closed": True,
            "registry_sha256": sha256_file(args.registry),
            "ffprobe": ffprobe,
            "jobs": jobs,
        }
        atomic_write(args.output, payload, args.force)
        print(
            json.dumps(
                {
                    "ok": True,
                    "jobs": len(jobs),
                    "real_material_jobs": sum(job["shotcraft_required"] for job in jobs),
                    "content_master": "956x998",
                    "paid_generation_tasks": 0,
                    "output": str(args.output),
                },
                ensure_ascii=False,
            )
        )
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
