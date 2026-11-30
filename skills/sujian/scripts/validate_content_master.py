#!/usr/bin/env python3
"""Validate a real-material source and its fixed 956x998 bound asset with ffprobe."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Optional


LOCKED_WIDTH = 956
LOCKED_HEIGHT = 998
LOCKED_RATIO = "478:499"


def resolve_ffprobe(explicit: Optional[str]) -> str:
    candidates = [
        explicit,
        os.environ.get("DIRECT_VIDEO_FFPROBE"),
        shutil.which("ffprobe"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file() and os.access(candidate, os.X_OK):
            return str(Path(candidate).resolve())
    raise ValueError("ffprobe is unavailable; install it or set DIRECT_VIDEO_FFPROBE")


def dimensions(path: Path, ffprobe: str) -> tuple[int, int, Optional[str]]:
    if not path.is_file():
        raise ValueError(f"file is missing: {path}")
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
        detail = result.stderr.strip() or "no readable visual stream"
        raise ValueError(f"ffprobe failed for {path}: {detail}")
    streams = json.loads(result.stdout or "{}").get("streams", [])
    if len(streams) != 1:
        raise ValueError(f"expected one visual stream: {path}")
    stream = streams[0]
    return int(stream["width"]), int(stream["height"]), stream.get("codec_name")


def parse_ratio(value: str) -> float:
    left, right = value.split(":", 1)
    return float(left) / float(right)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--bound", required=True, type=Path)
    parser.add_argument(
        "--source-policy",
        choices=["source_faithful", "fixed_native_ratio"],
        default="source_faithful",
    )
    parser.add_argument("--native-ratio", default=LOCKED_RATIO)
    parser.add_argument("--master-width", type=int, default=LOCKED_WIDTH)
    parser.add_argument("--master-height", type=int, default=LOCKED_HEIGHT)
    parser.add_argument("--tolerance", type=float, default=0.005)
    parser.add_argument("--ffprobe")
    args = parser.parse_args()

    try:
        if (args.master_width, args.master_height) != (LOCKED_WIDTH, LOCKED_HEIGHT):
            raise ValueError(
                f"fixed packaging forbids content-master override; expected {LOCKED_WIDTH}x{LOCKED_HEIGHT}"
            )
        ffprobe = resolve_ffprobe(args.ffprobe)
        source_w, source_h, source_codec = dimensions(args.source, ffprobe)
        bound_w, bound_h, bound_codec = dimensions(args.bound, ffprobe)
        failures: list[str] = []
        if args.source_policy == "fixed_native_ratio":
            expected_native = parse_ratio(args.native_ratio)
            source_ratio = source_w / source_h
            if abs(source_ratio / expected_native - 1) > args.tolerance:
                failures.append(
                    f"source ratio {source_w}:{source_h} does not match native ratio {args.native_ratio}"
                )
        if (bound_w, bound_h) != (LOCKED_WIDTH, LOCKED_HEIGHT):
            failures.append(
                f"bound dimensions must be exactly {LOCKED_WIDTH}x{LOCKED_HEIGHT}, "
                f"got {bound_w}x{bound_h}"
            )
        result: dict[str, Any] = {
            "ok": not failures,
            "ffprobe": ffprobe,
            "source_policy": args.source_policy,
            "source": {
                "path": str(args.source.resolve()),
                "width": source_w,
                "height": source_h,
                "codec_name": source_codec,
            },
            "bound": {
                "path": str(args.bound.resolve()),
                "width": bound_w,
                "height": bound_h,
                "codec_name": bound_codec,
            },
            "content_master": {
                "profile_id": "window-956x998-locked-v1",
                "width": LOCKED_WIDTH,
                "height": LOCKED_HEIGHT,
                "aspect_ratio": LOCKED_RATIO,
            },
            "failures": failures,
        }
        print(json.dumps(result, ensure_ascii=False))
        return 0 if not failures else 1
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
