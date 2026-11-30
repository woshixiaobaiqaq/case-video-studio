#!/usr/bin/env python3
"""Fail closed when a project does not inherit the locked account publisher shell."""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import sys
from pathlib import Path
from typing import Any
from shell_themes import LEGACY_THEME, resolve_theme, theme_lock


SKILL_ROOT = Path(__file__).resolve().parents[1]
SOURCE_CSS = SKILL_ROOT / "assets" / "fixed-shell" / "account-shell.css"
CONTRACT_PATH = SKILL_ROOT / "assets" / "fixed-shell.contract.json"
PROFILE_PATH = SKILL_ROOT / "assets" / "fixed-packaging.profile.json"
FONT_ROOT = SKILL_ROOT / "assets" / "base-r15-reference-source" / "fonts"
AUTHORITY_ID = "account-r15-publisher-shell-v2"
REQUIRED_PARTS = ("window", "titlebar", "content-aperture", "content-overlay", "caption-zone", "topic-panel")
REQUIRED_SLOTS = (
    "window-title", "shot-code", "shot-title", "keyline", "caption",
    "column-code", "topic-title", "topic-subtitle", "category", "conclusion",
)
FORBIDDEN_SHELL_CONTENT_SLOTS = ("content", "keyword", "provenance")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_object(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON root must be an object: {path}")
    return value


def slot_text(source: str, slot: str) -> str:
    pattern = rf'<[^>]+data-fixed-shell-slot=["\']{re.escape(slot)}["\'][^>]*>(.*?)</[^>]+>'
    match = re.search(pattern, source, re.S | re.I)
    if not match:
        return ""
    value = re.sub(r"<[^>]+>", "", match.group(1))
    return html.unescape(value).strip()


def validate_project(project: Path) -> dict[str, Any]:
    project = project.resolve()
    receipt_path = project / "fixed-shell.json"
    if not receipt_path.is_file():
        raise ValueError("missing fixed-shell.json")
    receipt = read_object(receipt_path)
    theme = resolve_theme(receipt.get("shell_theme", {"theme_id": LEGACY_THEME}).get("theme_id"))
    if "shell_theme" in receipt and receipt["shell_theme"] != theme_lock(theme):
        raise ValueError("versioned shell theme lock drifted")
    source_css_path = SKILL_ROOT / theme["css_source"]
    contract = read_object(CONTRACT_PATH)
    if receipt.get("kind") != "direct-video-packaging-fixed-shell-receipt":
        raise ValueError("unsupported fixed-shell receipt")
    if receipt.get("authority_id") != AUTHORITY_ID or contract.get("authority_id") != AUTHORITY_ID:
        raise ValueError("fixed-shell authority mismatch")
    expected_contract_hash = sha256_file(CONTRACT_PATH)
    if receipt.get("contract_sha256") != expected_contract_hash:
        raise ValueError("fixed-shell contract hash drifted")
    project_contract = project / str(receipt.get("contract_path", ""))
    if not project_contract.is_file() or sha256_file(project_contract) != expected_contract_hash:
        raise ValueError("project account-shell.contract.json drifted")
    expected_css_hash = sha256_file(source_css_path)
    project_css = project / str(receipt.get("css_path", ""))
    if receipt.get("css_sha256") != expected_css_hash or not project_css.is_file() or sha256_file(project_css) != expected_css_hash:
        raise ValueError("project account-shell.css drifted")
    if receipt.get("profile_sha256") != sha256_file(PROFILE_PATH):
        raise ValueError("fixed packaging profile hash drifted")
    if receipt.get("shell_motion") != "locked" or receipt.get("content_coordinate_space") != "CONTENT_MASTER_PIXELS":
        raise ValueError("fixed-shell motion or coordinate-space contract drifted")
    if receipt.get("content_host") != "empty_at_scaffold_project_owned_956x998":
        raise ValueError("fixed-shell content-host ownership drifted")
    if receipt.get("content_overlay") != "fixed_title_keyline_caption_above_project_owned_host":
        raise ValueError("fixed-shell content-overlay responsibility drifted")
    if receipt.get("caption_dom") != "fixed_overlay_project_supplies_approved_cues":
        raise ValueError("fixed-shell caption DOM ownership drifted")
    if receipt.get("semantic_camera_hud") != "not_present_in_shell_runtime_only":
        raise ValueError("fixed-shell HUD responsibility drifted")
    if receipt.get("bottom_fact_label_group") != "not_present_in_shell_resolver_after_approval":
        raise ValueError("fixed-shell bottom fact-label motion-group responsibility drifted")
    frame = project / "frame.md"
    if not frame.is_file():
        raise ValueError("missing frame.md fixed-shell authority")
    frame_text = frame.read_text(encoding="utf-8")
    if AUTHORITY_ID not in frame_text or expected_contract_hash not in frame_text:
        raise ValueError("frame.md is not bound to the current fixed-shell contract")

    for name in ("SourceHanSansCN-Regular.otf", "SourceHanSansCN-Heavy.otf"):
        expected = sha256_file(FONT_ROOT / name)
        target = project / "assets" / "fonts" / name
        item = receipt.get("fonts", {}).get(name, {})
        if not target.is_file() or item.get("sha256") != expected or sha256_file(target) != expected:
            raise ValueError(f"fixed-shell font drifted: {name}")

    items = receipt.get("compositions")
    if not isinstance(items, list) or not items:
        raise ValueError("fixed-shell receipt must list at least one composition")
    listed_paths = [item.get("path") for item in items if isinstance(item, dict)]
    if len(listed_paths) != len(items) or len(set(listed_paths)) != len(listed_paths):
        raise ValueError("fixed-shell composition list is invalid or duplicated")
    actual_paths = sorted(path.relative_to(project).as_posix() for path in (project / "compositions").glob("*.html"))
    if sorted(listed_paths) != actual_paths:
        raise ValueError("every HyperFrames composition must be registered in fixed-shell.json")

    source_css = source_css_path.read_text(encoding="utf-8")
    slot_rules = contract.get("slots", {})
    for item in items:
        composition_id = item.get("composition_id")
        path = project / item["path"]
        if not path.is_file():
            raise ValueError(f"missing fixed-shell composition: {item['path']}")
        source = path.read_text(encoding="utf-8")
        if theme["theme_id"] != LEGACY_THEME:
            if f'data-shell-theme="{theme["theme_id"]}"' not in source or f'data-shell-theme-version="{theme["version"]}"' not in source:
                raise ValueError(f"{composition_id}: missing versioned shell theme identity")
        if re.search(r"__[A-Z0-9_]+__", source):
            raise ValueError(f"{composition_id}: unresolved fixed-shell placeholder")
        if 'id="root"' not in source or f'data-composition-id="{composition_id}"' not in source or 'data-start="0"' not in source:
            raise ValueError(f"{composition_id}: HyperFrames root identity or data-start drifted")
        for token in ('data-width="1080"', 'data-height="1920"', f'data-fixed-shell-authority="{AUTHORITY_ID}"'):
            if token not in source:
                raise ValueError(f"{composition_id}: missing fixed-shell root token {token}")
        style = re.search(
            rf'<style[^>]+data-fixed-shell-style[^>]+data-fixed-shell-style-sha256=["\']{expected_css_hash}["\'][^>]*>\s*(.*?)</style>',
            source,
            re.S | re.I,
        )
        if not style or style.group(1).rstrip() != source_css.rstrip():
            raise ValueError(f"{composition_id}: embedded fixed-shell CSS drifted")
        if theme["theme_id"] != LEGACY_THEME:
            outside_shell = source[:style.start()] + source[style.end():]
            protected = r'(?:scene-bg|window-shell|window-titlebar|window-controls|window-title|shot-code|content-master|content-packaging-overlay|shot-headline|key-sticker|caption-zone|caption|topic-panel|title-sticky|note-tape|note-code|topic-title|topic-subtitle|topic-meta|topic-category|topic-conclusion)'
            for extra_style in re.findall(r'<style[^>]*>(.*?)</style>', outside_shell, re.S | re.I):
                for selector in re.findall(r'([^{}]+)\{', re.sub(r'/\*.*?\*/', '', extra_style, flags=re.S)):
                    if re.search(r'\.' + protected + r'(?![\w-])|#root(?![\w-])|data-fixed-shell-', selector):
                        raise ValueError(f"{composition_id}: project CSS overrides the registered shell theme")
            for tag in re.findall(r'<[^>]+>', outside_shell):
                if ('data-fixed-shell-part=' in tag or 'data-fixed-shell-slot=' in tag) and re.search(r'\sstyle\s*=', tag, re.I):
                    raise ValueError(f"{composition_id}: inline style overrides the registered shell theme")
        for part in REQUIRED_PARTS:
            if len(re.findall(rf'data-fixed-shell-part=["\']{re.escape(part)}["\']', source)) != 1:
                raise ValueError(f"{composition_id}: fixed-shell part must appear exactly once: {part}")
        if len(re.findall(r'data-current-run-content-host=["\']956x998["\']', source)) != 1:
            raise ValueError(f"{composition_id}: current-run 956x998 content host must appear exactly once")
        for slot in FORBIDDEN_SHELL_CONTENT_SLOTS:
            if re.search(rf'data-fixed-shell-slot=["\']{re.escape(slot)}["\']', source):
                raise ValueError(f"{composition_id}: current-run content cannot be declared as a fixed-shell slot: {slot}")
        for slot in REQUIRED_SLOTS:
            if len(re.findall(rf'data-fixed-shell-slot=["\']{re.escape(slot)}["\']', source)) != 1:
                raise ValueError(f"{composition_id}: fixed-shell slot must appear exactly once: {slot}")
            rule = slot_rules.get(slot, {})
            text = slot_text(source, slot)
            if rule.get("required") is True and slot != "content" and not text:
                raise ValueError(f"{composition_id}: required fixed-shell slot is empty: {slot}")
            max_chars = rule.get("max_chars")
            if isinstance(max_chars, int) and len(text) > max_chars:
                raise ValueError(f"{composition_id}: fixed-shell slot exceeds {max_chars} characters: {slot}")
        if "gsap.timeline({paused:true})" not in source or f'window.__timelines["{composition_id}"]' not in source:
            raise ValueError(f"{composition_id}: missing single paused seek-safe shell timeline")

    return {
        "ok": True,
        "status": "READY",
        "authority_id": AUTHORITY_ID,
        "project": str(project),
        "compositions": len(items),
        "contract_sha256": expected_contract_hash,
        "css_sha256": expected_css_hash,
        "shell_theme": theme_lock(theme),
        "fixed_shell_fail_closed": True,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    try:
        result = validate_project(args.project)
        payload = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(payload, encoding="utf-8")
        print(payload, end="")
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
