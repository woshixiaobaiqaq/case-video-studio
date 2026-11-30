#!/usr/bin/env python3
"""Validate verified focus rectangles and compile deterministic camera endpoints."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any

PAGE_W, PAGE_H = 956.0, 998.0
STATIC_TEXT_KINDS = {"web_screenshot", "pdf_render", "report_page", "article_page", "table_render", "slide_render"}
FORBIDDEN_EXTENSIONS = {".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv", ".gif", ".webp"}


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def reject(message: str) -> None:
    raise ValueError(f"REJECTED_FROM_PRODUCTION_TEST: {message}")


def compile_plan(plan: dict[str, Any]) -> dict[str, Any]:
    if plan.get("kind") != "direct-video-packaging-semantic-camera-plan" or plan.get("schema_version") != "1.0.0":
        reject("semantic camera kind/schema mismatch")
    viewport = plan.get("viewport") or {}
    vw, vh = float(viewport.get("width", 0)), float(viewport.get("height", 0))
    if vw <= 0 or vh <= 0:
        reject("viewport must be positive")
    safe = viewport.get("safe_insets") or {}
    left, right = float(safe.get("left", 0)), float(safe.get("right", 0))
    top, bottom = float(safe.get("top", 0)), float(safe.get("bottom", 0))
    safe_w, safe_h = vw - left - right, vh - top - bottom
    if safe_w <= 0 or safe_h <= 0:
        reject("safe insets consume the viewport")
    max_zoom = float(viewport.get("max_zoom", 2.45))
    if not 1 <= max_zoom <= 3:
        reject("max_zoom must be between 1 and 3")

    establish = max(vw / PAGE_W, vh / PAGE_H)
    establish_x = (vw - PAGE_W * establish) / 2
    establish_y = (vh - PAGE_H * establish) / 2
    compiled_pages: list[dict[str, Any]] = []
    seen_page_ids: set[str] = set()

    pages = plan.get("pages")
    if not isinstance(pages, list) or not pages:
        reject("pages must be a non-empty list")
    last_page_at = -1.0
    for page_index, page in enumerate(pages):
        page_id = str(page.get("page_id", ""))
        if not page_id or page_id in seen_page_ids:
            reject(f"page_id must be non-empty and unique: {page_id!r}")
        seen_page_ids.add(page_id)
        if page.get("source_width") != 956 or page.get("source_height") != 998:
            reject(f"{page_id}: source must be native 956x998")
        source = Path(str(page.get("source_path", ""))).expanduser()
        if not source.is_absolute() or not source.is_file():
            reject(f"{page_id}: source_path must be an existing absolute local file")
        if page.get("source_kind") not in STATIC_TEXT_KINDS or source.suffix.lower() in FORBIDDEN_EXTENSIONS:
            reject(f"{page_id}: semantic camera accepts only frozen static text material, never video or animation")
        observed_hash = sha256(source)
        if observed_hash != page.get("source_sha256"):
            reject(f"{page_id}: source SHA-256 mismatch")
        page_at = float(page.get("at", 0))
        if page_at < last_page_at:
            reject(f"{page_id}: pages must be ordered by at")
        last_page_at = page_at
        if page_index and page.get("transition") not in {"cut", "slide-left", "slide-up", "zoom"}:
            reject(f"{page_id}: invalid page transition")

        focuses = page.get("focuses") or []
        raw: list[dict[str, Any]] = []
        last_camera_start = -1.0
        for focus_index, focus in enumerate(focuses):
            focus_id = str(focus.get("focus_id", ""))
            rect = focus.get("source_rect") or {}
            rx, ry = float(rect.get("x", -1)), float(rect.get("y", -1))
            rw, rh = float(rect.get("width", 0)), float(rect.get("height", 0))
            if rx < 0 or ry < 0 or rw <= 0 or rh <= 0 or rx + rw > PAGE_W or ry + rh > PAGE_H:
                reject(f"{page_id}/{focus_id}: source_rect is empty or outside 956x998")
            locator = focus.get("locator") or {}
            hud_policy = focus.get("hud_policy")
            if hud_policy not in {"exact_rect", "none"}:
                reject(f"{page_id}/{focus_id}: hud_policy must be exact_rect or none")
            if locator.get("verified") is not True or not locator.get("verification_artifact"):
                reject(f"{page_id}/{focus_id}: camera focus requires a verified locator artifact")

            cue_start, cue_end = float(focus.get("cue_start", -1)), float(focus.get("cue_end", -1))
            camera_start = float(focus.get("camera_start", -1))
            duration = float(focus.get("camera_duration", 0))
            hud_in, hud_out = float(focus.get("hud_in_at", -1)), float(focus.get("hud_out_at", -1))
            if cue_end <= cue_start:
                reject(f"{page_id}/{focus_id}: cue_end must follow cue_start")
            if not cue_start - .25 <= camera_start <= cue_start + .20:
                reject(f"{page_id}/{focus_id}: camera_start is not bound to the semantic cue")
            if camera_start < page_at or camera_start < last_camera_start:
                reject(f"{page_id}/{focus_id}: camera timing is before page entry or out of order")
            settle = camera_start + duration
            if hud_policy == "exact_rect":
                if hud_in < settle - .08 or hud_in > settle + .15:
                    reject(f"{page_id}/{focus_id}: HUD must enter only when the camera settles")
                if hud_out < hud_in + .70:
                    reject(f"{page_id}/{focus_id}: readable HUD hold is shorter than 0.70s")
            if focus_index and focus.get("movement_to_here") == "push":
                reject(f"{page_id}/{focus_id}: later focus on the same page must use pan or pan_zoom")
            if focus_index == 0 and focus.get("movement_to_here") != "push":
                reject(f"{page_id}/{focus_id}: first focus on a page must push from establish")
            if focus_index:
                previous = focuses[focus_index - 1]
                if float(previous.get("hud_out_at", 0)) > camera_start + .02:
                    reject(f"{page_id}/{focus_id}: previous HUD must exit before the next move")
            last_camera_start = camera_start

            padding = focus.get("frame_padding") or {}
            px, py = float(padding.get("x", 0)), float(padding.get("y", 0))
            max_fit = min(safe_w / (rw + 2 * px), safe_h / (rh + 2 * py))
            scale = clamp(max_fit, establish, max_zoom)
            raw.append({"focus": focus, "rect": (rx, ry, rw, rh), "raw_scale": scale})

        # Consecutive pan-only focuses share one scale, so the paper really slides instead of breathing.
        group_start = 0
        while group_start < len(raw):
            group_end = group_start
            while group_end + 1 < len(raw) and raw[group_end + 1]["focus"].get("movement_to_here") == "pan":
                group_end += 1
            if group_end > group_start:
                shared = min(raw[index]["raw_scale"] for index in range(group_start, group_end + 1))
                for index in range(group_start, group_end + 1):
                    raw[index]["raw_scale"] = shared
            group_start = group_end + 1

        compiled_focuses = []
        for item in raw:
            focus, (rx, ry, rw, rh), scale = item["focus"], item["rect"], item["raw_scale"]
            ideal_x = vw / 2 - (rx + rw / 2) * scale
            ideal_y = vh / 2 - (ry + rh / 2) * scale
            tx = clamp(ideal_x, vw - PAGE_W * scale, 0)
            ty = clamp(ideal_y, vh - PAGE_H * scale, 0)
            screen = {"x": tx + rx * scale, "y": ty + ry * scale, "width": rw * scale, "height": rh * scale}
            tolerance = .01
            if screen["x"] < -tolerance or screen["y"] < -tolerance or screen["x"] + screen["width"] > vw + tolerance or screen["y"] + screen["height"] > vh + tolerance:
                reject(f"{page_id}/{focus['focus_id']}: compiled focus is cropped by the viewport")
            compiled_focuses.append({
                "focus_id": focus["focus_id"], "meaning": focus["meaning"],
                "locator": focus["locator"], "source_rect": focus["source_rect"],
                "camera": {"x": round(tx, 3), "y": round(ty, 3), "scale": round(scale, 6), "transform_origin": "0 0"},
                "screen_rect": {key: round(value, 3) for key, value in screen.items()},
                "timeline": {key: focus[key] for key in ("cue_start", "cue_end", "camera_start", "camera_duration", "hud_in_at", "hud_out_at")},
                "movement_to_here": focus["movement_to_here"],
                "hud": {
                    "policy": focus.get("hud_policy"),
                    "transform_group": "evidence-camera" if focus.get("hud_policy") == "exact_rect" else None,
                    "text": None,
                },
            })
        compiled_pages.append({
            "page_id": page_id, "source_path": str(source), "source_sha256": observed_hash, "source_kind": page["source_kind"],
            "at": page_at, "transition": page.get("transition"), "source_world": {"width": 956, "height": 998},
            "establish_camera": {"x": round(establish_x, 3), "y": round(establish_y, 3), "scale": round(establish, 6), "duration_max": .60},
            "focuses": compiled_focuses,
        })

    return {
        "kind": "direct-video-packaging-compiled-semantic-camera",
        "schema_version": "1.0.0", "status": "READY_FOR_PRODUCTION_TEST",
        "shot_id": plan.get("shot_id"), "coordinate_space": "SOURCE_956X998_TOP_LEFT_PIXELS",
        "runtime_rule": "image and HUD share one evidence-camera transform group; consume compiled values without runtime guessing",
        "viewport": viewport, "pages": compiled_pages,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--plan", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    result = compile_plan(json.loads(args.plan.read_text(encoding="utf-8")))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"ok": True, "status": result["status"], "shot_id": result["shot_id"], "output": str(args.output.resolve())}, ensure_ascii=False))


if __name__ == "__main__":
    main()
