#!/usr/bin/env python3
"""Audit semantic SFX density, first-second opening cue, and short-prompt priority."""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path
from typing import Any


SKILL_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PROFILE = SKILL_ROOT / "assets" / "fixed-packaging.profile.json"
SHA256 = re.compile(r"^[a-f0-9]{64}$")


def read_object(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON root must be an object: {path}")
    return value


def expected_policy(profile: dict[str, Any]) -> dict[str, Any]:
    audio = profile.get("audio")
    if not isinstance(audio, dict):
        raise ValueError("fixed profile audio policy is missing")
    return {
        "full_minute_min_events": audio.get("full_minute_min_sfx"),
        "tail_le_30_seconds_exact_events": audio.get("tail_sfx_count_le_30_seconds"),
        "tail_gt_30_seconds_exact_events": audio.get("tail_sfx_count_gt_30_seconds"),
        "opening_window_seconds": audio.get("opening_sfx_required_before_seconds"),
        "short_prompt_preferred": audio.get("short_prompt_preferred"),
        "short_prompt_max_duration_seconds": audio.get("short_prompt_max_duration_seconds"),
        "long_sfx_requires_exception_reason": audio.get("long_sfx_requires_exception_reason"),
    }


def audit(plan_path: Path, profile_path: Path) -> dict[str, Any]:
    plan = read_object(plan_path)
    profile = read_object(profile_path)
    findings: list[dict[str, Any]] = []
    if plan.get("kind") != "direct-video-packaging-semantic-audio-plan":
        findings.append({"code": "AUDIO_PLAN_KIND_MISMATCH"})
    if plan.get("schema_version") != "1.0.0":
        findings.append({"code": "AUDIO_PLAN_SCHEMA_MISMATCH"})

    duration = plan.get("duration_seconds")
    if not isinstance(duration, (int, float)) or isinstance(duration, bool) or duration <= 0:
        findings.append({"code": "INVALID_DURATION"})
        duration = 0.0
    duration = float(duration)

    policy = plan.get("policy")
    expected = expected_policy(profile)
    if not isinstance(policy, dict) or policy != expected:
        findings.append({"code": "AUDIO_POLICY_DRIFT", "expected": expected, "observed": policy})
        policy = expected

    events = plan.get("events")
    if not isinstance(events, list):
        findings.append({"code": "AUDIO_EVENTS_REQUIRED"})
        events = []

    ids: set[str] = set()
    valid_events: list[dict[str, Any]] = []
    short_limit = float(expected["short_prompt_max_duration_seconds"])
    for index, event in enumerate(events):
        if not isinstance(event, dict):
            findings.append({"code": "INVALID_AUDIO_EVENT", "index": index})
            continue
        event_id = event.get("id")
        if not isinstance(event_id, str) or not event_id.strip():
            findings.append({"code": "MISSING_AUDIO_EVENT_ID", "index": index})
            event_id = f"index:{index}"
        elif event_id in ids:
            findings.append({"code": "DUPLICATE_AUDIO_EVENT_ID", "id": event_id})
        ids.add(event_id)

        time = event.get("time")
        audible_duration = event.get("duration_seconds")
        if not isinstance(time, (int, float)) or isinstance(time, bool) or time < 0 or time >= duration:
            findings.append({"code": "AUDIO_EVENT_TIME_OUT_OF_RANGE", "id": event_id, "time": time})
            continue
        if not isinstance(audible_duration, (int, float)) or isinstance(audible_duration, bool) or audible_duration <= 0:
            findings.append({"code": "INVALID_AUDIO_EVENT_DURATION", "id": event_id})
            continue
        if float(time) + float(audible_duration) > duration + 1e-6:
            findings.append({"code": "AUDIO_EVENT_EXCEEDS_VIDEO", "id": event_id})
        semantic_event_id = event.get("semantic_event_id")
        if not isinstance(semantic_event_id, str) or not semantic_event_id.strip():
            findings.append({"code": "MISSING_SEMANTIC_EVENT_BINDING", "id": event_id})
        if event.get("semantic_role") not in {
            "opening", "transition", "hud_lock", "evidence_enter", "card_enter", "reveal", "conclusion", "other"
        }:
            findings.append({"code": "INVALID_SEMANTIC_AUDIO_ROLE", "id": event_id})
        if not isinstance(event.get("asset_id"), str) or not event["asset_id"].strip():
            findings.append({"code": "MISSING_AUDIO_ASSET_ID", "id": event_id})
        if not isinstance(event.get("asset_sha256"), str) or not SHA256.fullmatch(event["asset_sha256"]):
            findings.append({"code": "MISSING_AUDIO_ASSET_SHA256", "id": event_id})
        if float(audible_duration) > short_limit:
            reason = event.get("short_prompt_exception_reason")
            if not isinstance(reason, str) or not reason.strip():
                findings.append({
                    "code": "LONG_SFX_WITHOUT_EXCEPTION_REASON",
                    "id": event_id,
                    "duration_seconds": float(audible_duration),
                    "short_prompt_max_duration_seconds": short_limit,
                })
        valid_events.append({**event, "time": float(time), "duration_seconds": float(audible_duration)})

    opening_window = float(expected["opening_window_seconds"])
    opening_events = [
        event for event in valid_events
        if 0 <= event["time"] < opening_window
        and event.get("semantic_role") == "opening"
        and event["duration_seconds"] <= short_limit
    ]
    if not opening_events:
        findings.append({"code": "OPENING_SFX_MISSING_IN_FIRST_SECOND"})

    full_minutes = int(duration // 60)
    bin_counts: list[int] = []
    for minute in range(full_minutes):
        start = minute * 60.0
        end = start + 60.0
        count = sum(start <= event["time"] < end for event in valid_events)
        bin_counts.append(count)
        if count < int(expected["full_minute_min_events"]):
            findings.append({
                "code": "FULL_MINUTE_SFX_DENSITY_LOW",
                "minute_index": minute,
                "range_seconds": [start, end],
                "required": int(expected["full_minute_min_events"]),
                "actual": count,
            })

    tail_seconds = duration - full_minutes * 60.0
    tail_count = 0
    tail_required = 0
    if tail_seconds > 1e-9:
        tail_start = full_minutes * 60.0
        tail_count = sum(tail_start <= event["time"] < duration for event in valid_events)
        tail_required = int(
            expected["tail_le_30_seconds_exact_events"]
            if tail_seconds <= 30.0
            else expected["tail_gt_30_seconds_exact_events"]
        )
        if tail_count != tail_required:
            findings.append({
                "code": "TAIL_SFX_COUNT_MISMATCH",
                "tail_seconds": round(tail_seconds, 6),
                "required": tail_required,
                "actual": tail_count,
            })

    short_count = sum(event["duration_seconds"] <= short_limit for event in valid_events)
    receipt = {
        "schemaVersion": "1.0.0",
        "kind": "direct-video-packaging-semantic-audio-audit",
        "plan": str(plan_path.resolve()),
        "profile": str(profile_path.resolve()),
        "duration_seconds": duration,
        "full_minute_min_events": int(expected["full_minute_min_events"]),
        "full_minute_counts": bin_counts,
        "tail_seconds": round(tail_seconds, 6),
        "tail_required": tail_required,
        "tail_actual": tail_count,
        "opening_window_seconds": opening_window,
        "opening_event_ids": [event["id"] for event in opening_events],
        "short_prompt_max_duration_seconds": short_limit,
        "short_prompt_events": short_count,
        "long_prompt_events": len(valid_events) - short_count,
        "total_events": len(valid_events),
        "ok": not findings,
        "candidate_status": "ACCEPTED" if not findings else "REJECTED_FROM_PRODUCTION_TEST",
        "findings": findings,
    }
    return receipt


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", required=True, type=Path)
    parser.add_argument("--profile", type=Path, default=DEFAULT_PROFILE)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    try:
        receipt = audit(args.plan.resolve(), args.profile.resolve())
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        receipt = {
            "schemaVersion": "1.0.0",
            "kind": "direct-video-packaging-semantic-audio-audit",
            "ok": False,
            "candidate_status": "REJECTED_FROM_PRODUCTION_TEST",
            "findings": [{"code": "AUDIO_AUDIT_ERROR", "reason": str(exc)}],
        }
    rendered = json.dumps(receipt, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
    stream = sys.stdout if receipt["ok"] else sys.stderr
    print(rendered, end="", file=stream)
    return 0 if receipt["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
