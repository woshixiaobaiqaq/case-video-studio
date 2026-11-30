#!/usr/bin/env python3
"""Fail closed when runtime HUD/camera observations drift from compiled source geometry."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any


def read(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError("JSON root must be an object")
    return value


def reject(message: str) -> None:
    raise ValueError(f"REJECTED_FROM_PRODUCTION_TEST: {message}")


def probe(compiled: dict[str, Any], runtime: dict[str, Any], tolerance_px: float = 2.0) -> dict[str, Any]:
    if compiled.get("kind") != "direct-video-packaging-compiled-semantic-camera" or compiled.get("status") != "READY_FOR_PRODUCTION_TEST":
        reject("compiled semantic camera is not production-ready")
    if runtime.get("kind") != "direct-video-packaging-semantic-camera-runtime-probe" or runtime.get("shot_id") != compiled.get("shot_id"):
        reject("runtime probe kind or shot_id mismatch")
    focus_index = {}
    for page in compiled.get("pages", []):
        for focus in page.get("focuses", []):
            focus_index[(page["page_id"], focus["focus_id"])] = (page, focus)
    samples = runtime.get("samples")
    if not isinstance(samples, list):
        reject("runtime samples are missing")
    seen: dict[tuple[str, str], set[str]] = {}
    max_error = 0.0
    for sample in samples:
        key = (sample.get("page_id"), sample.get("focus_id"))
        if key not in focus_index:
            reject(f"unknown runtime focus {key}")
        page, focus = focus_index[key]
        if sample.get("source_sha256") != page.get("source_sha256"):
            reject(f"{key}: source SHA drift")
        group = sample.get("camera_group_id")
        # Legacy compiled receipts predate the explicit policy field and always
        # represent exact-rect HUD mode.
        hud_policy = (focus.get("hud") or {}).get("policy") or "exact_rect"
        if not group or sample.get("media_group_id") != group:
            reject(f"{key}: media does not share the camera transform group")
        if hud_policy == "exact_rect" and sample.get("hud_group_id") != group:
            reject(f"{key}: media and HUD do not share the camera transform group")
        if hud_policy == "none" and sample.get("hud_group_id") not in (None, ""):
            reject(f"{key}: camera-only focus unexpectedly reports a HUD group")
        camera, expected_camera = sample.get("camera") or {}, focus["camera"]
        for field in ("x", "y", "scale"):
            if abs(float(camera.get(field, 1e9)) - float(expected_camera[field])) > .01:
                reject(f"{key}: runtime camera {field} drift")
        if hud_policy == "exact_rect":
            expected, observed = focus["screen_rect"], sample.get("observed_hud_rect") or {}
            errors = [abs(float(observed.get(field, 1e9)) - float(expected[field])) for field in ("x", "y", "width", "height")]
            edge_error = max(errors)
            max_error = max(max_error, edge_error)
            if edge_error > tolerance_px:
                reject(f"{key}: HUD edge drift {edge_error:.3f}px exceeds {tolerance_px:.3f}px")
        seen.setdefault(key, set()).add(sample.get("phase"))
    required_phases = {"settled", "hold_mid", "pre_exit"}
    for key in focus_index:
        if seen.get(key) != required_phases:
            reject(f"{key}: drift probe requires settled, hold_mid and pre_exit samples")
    return {"kind": "direct-video-packaging-semantic-camera-drift-receipt", "status": "PASS", "candidate_status": "ACCEPTED", "shot_id": compiled["shot_id"], "tolerance_px": tolerance_px, "max_edge_error_px": round(max_error, 3), "focuses": len(focus_index), "samples": len(samples)}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--compiled", required=True, type=Path)
    parser.add_argument("--runtime-probe", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    try:
        result = probe(read(args.compiled), read(args.runtime_probe))
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        result = {"status": "FAIL", "candidate_status": "REJECTED_FROM_PRODUCTION_TEST", "reason": str(exc)}
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
