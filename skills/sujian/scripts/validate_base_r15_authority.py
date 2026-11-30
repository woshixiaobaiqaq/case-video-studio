#!/usr/bin/env python3
"""Fail-closed validator for the bundled Base-r15 real HyperFrames style source."""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any


SKILL_ROOT = Path(__file__).resolve().parents[1]
SOURCE = SKILL_ROOT / "assets" / "base-r15-reference-source"
RECEIPT = SKILL_ROOT / "assets" / "base-r15-runtime-receipt.json"
REFERENCE = SKILL_ROOT / "references" / "base-r15-hyperframes-authority.md"
PROFILE = SKILL_ROOT / "assets" / "fixed-packaging.profile.json"
SOURCE_HASHES = SKILL_ROOT / "assets" / "base-r15-reference-source.sha256"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def source_tree_hash(root: Path) -> str:
    lines = []
    for path in sorted(
        (item for item in root.rglob("*") if item.is_file()),
        key=lambda item: item.relative_to(root).as_posix(),
    ):
        lines.append(f"{sha256_file(path)}  {path.relative_to(root).as_posix()}\n")
    return hashlib.sha256("".join(lines).encode("utf-8")).hexdigest()


def composition_set_hash(paths: list[Path]) -> str:
    lines = [f"{sha256_file(path)}  compositions/{path.name}\n" for path in paths]
    return hashlib.sha256("".join(lines).encode("utf-8")).hexdigest()


def read_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON root must be an object: {path}")
    return value


def validate_authority() -> dict[str, Any]:
    if not SOURCE.is_dir() or not RECEIPT.is_file() or not REFERENCE.is_file() or not PROFILE.is_file() or not SOURCE_HASHES.is_file():
        raise ValueError("Base r15 authority source, receipt, reference, or profile is missing")
    receipt = read_json(RECEIPT)
    if receipt.get("kind") != "direct-video-packaging-base-r15-runtime-authority":
        raise ValueError("unsupported Base r15 authority receipt")
    files = sorted(item for item in SOURCE.rglob("*") if item.is_file())
    if len(files) != receipt["source_project"]["source_files"]:
        raise ValueError(f"Base r15 source file count drifted: {len(files)}")
    observed_tree = source_tree_hash(SOURCE)
    if observed_tree != receipt["source_project"]["source_tree_sha256"]:
        raise ValueError("Base r15 source tree hash drifted")
    hash_lines = SOURCE_HASHES.read_text(encoding="utf-8").splitlines()
    if len(hash_lines) != len(files):
        raise ValueError("Base r15 source hash manifest file count drifted")
    for line in hash_lines:
        expected, relative = line.split("  ", 1)
        path = SOURCE / relative
        if not path.is_file() or sha256_file(path) != expected:
            raise ValueError(f"Base r15 source hash manifest drifted: {relative}")
    for relative, expected in receipt["source_hashes"].items():
        path = SOURCE / relative
        if not path.is_file() or sha256_file(path) != expected:
            raise ValueError(f"Base r15 source hash drifted: {relative}")
    compositions = sorted((SOURCE / "compositions").glob("S[0-9][0-9][0-9].html"))
    if len(compositions) != 21 or composition_set_hash(compositions) != receipt["source_project"]["composition_set_sha256"]:
        raise ValueError("Base r15 21-composition set drifted")

    shared_tokens = (
        '.window-shell{position:absolute;left:43px;top:215px;width:992px;height:1380px',
        '.content-master{position:absolute;left:18px;top:109px;width:956px;height:998px',
        '.caption-zone{left:28px;right:28px;bottom:16px;height:96px}',
        '.caption{font-size:46px;line-height:1.08;font-weight:900;letter-spacing:-.04em;-webkit-text-stroke:6px #0b0d0c;text-shadow:0 4px 0 #0b0d0c}',
        '.title-sticky h1{font-size:62px;letter-spacing:-.04em}',
        '.title-sticky p{font-size:34px;line-height:1.18}',
    )
    caption_nodes = 0
    for path in compositions:
        text = path.read_text(encoding="utf-8")
        missing = [token for token in shared_tokens if token not in text]
        if missing:
            raise ValueError(f"Base r15 effective CSS missing in {path.name}")
        caption_nodes += text.count('style="font-size:46px"')
    if caption_nodes != receipt["effective_runtime"]["caption_nodes"]:
        raise ValueError(f"Base r15 caption node count drifted: {caption_nodes}")

    profile = read_json(PROFILE)
    caption = profile.get("caption", {})
    if [caption.get("font_size"), caption.get("font_weight"), caption.get("stroke_width")] != [46, 900, 6]:
        raise ValueError("fixed profile no longer matches Base r15 caption source")
    if caption.get("text_shadow") != "0 4px 0 #0b0d0c" or caption.get("font_family") != "Source Han Tech":
        raise ValueError("fixed profile font or caption shadow drifted")
    if profile.get("source_contract", {}).get("authority_id") != receipt.get("authority_id"):
        raise ValueError("fixed profile is not bound to Base r15 source authority")
    if profile.get("source_contract", {}).get("reference_source") != "assets/base-r15-reference-source":
        raise ValueError("fixed profile is not bound to Base r15 source tree")
    if profile.get("template_policy", {}).get("exclusive") is not True:
        raise ValueError("Base r15 template authority is not exclusive")
    return {
        "ok": True,
        "status": "READY",
        "authority_id": receipt["authority_id"],
        "source_tree_sha256": observed_tree,
        "source_files": len(files),
        "compositions": len(compositions),
        "caption_nodes": caption_nodes,
        "caption_source": "46px/900/6px",
        "exclusive_template": True,
        "paid_generation_tasks": 0,
    }


def main() -> int:
    try:
        print(json.dumps(validate_authority(), ensure_ascii=False))
        return 0
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
