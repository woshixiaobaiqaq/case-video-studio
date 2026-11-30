#!/usr/bin/env python3
"""Install the locked account shell and create one neutral HyperFrames composition."""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any
from shell_themes import SKILL_ROOT as THEME_ROOT, LEGACY_THEME, resolve_theme, theme_lock


SKILL_ROOT = Path(__file__).resolve().parents[1]
SOURCE_ROOT = SKILL_ROOT / "assets" / "fixed-shell"
CONTRACT_PATH = SKILL_ROOT / "assets" / "fixed-shell.contract.json"
PROFILE_PATH = SKILL_ROOT / "assets" / "fixed-packaging.profile.json"
FONT_ROOT = SKILL_ROOT / "assets" / "base-r15-reference-source" / "fonts"
AUTHORITY_ID = "account-r15-publisher-shell-v2"
COMPOSITION_ID = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_text_new(path: Path, text: str, force: bool = False) -> None:
    if path.exists() and not force:
        raise ValueError(f"refusing to overwrite existing file: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def copy_exact(source: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        if sha256_file(source) != sha256_file(target):
            raise ValueError(f"existing fixed-shell asset drifted: {target}")
        return
    shutil.copy2(source, target)


def read_object(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"JSON root must be an object: {path}")
    return value


def render_composition(args: argparse.Namespace, css: str, css_hash: str) -> str:
    template = (SOURCE_ROOT / "composition.template.html").read_text(encoding="utf-8")
    duration = f"{args.duration:.6f}".rstrip("0").rstrip(".")
    values = {
        "__SHELL_CSS_SHA256__": css_hash,
        "__FIXED_SHELL_CSS__": css,
        "__COMPOSITION_ID__": args.composition_id,
        "__DURATION__": duration,
        "__WINDOW_TITLE__": html.escape(args.window_title),
        "__SHOT_CODE__": html.escape(args.shot_code or args.composition_id),
        "__SHOT_TITLE__": html.escape(args.shot_title),
        "__KEYLINE__": html.escape(args.keyline),
        "__CAPTION__": html.escape(args.caption),
        "__COLUMN_CODE__": html.escape(args.column_code),
        "__TOPIC_TITLE__": html.escape(args.topic_title),
        "__TOPIC_SUBTITLE__": html.escape(args.topic_subtitle),
        "__CATEGORY__": html.escape(args.category),
        "__CONCLUSION__": html.escape(args.conclusion),
    }
    for marker, value in values.items():
        template = template.replace(marker, value)
    unresolved = re.findall(r"__[A-Z0-9_]+__", template)
    if unresolved:
        raise ValueError(f"unresolved fixed-shell markers: {', '.join(sorted(set(unresolved)))}")
    return template


def update_manifest(project: Path, composition_id: str, composition_path: Path, theme_id: str | None = None) -> Path:
    manifest_path = project / "fixed-shell.json"
    contract_hash = sha256_file(CONTRACT_PATH)
    theme = resolve_theme(theme_id)
    css_path = THEME_ROOT / theme["css_source"]
    font_names = ("SourceHanSansCN-Regular.otf", "SourceHanSansCN-Heavy.otf")
    compositions: list[dict[str, str]] = []
    if manifest_path.exists():
        current = read_object(manifest_path)
        if current.get("authority_id") != AUTHORITY_ID or current.get("contract_sha256") != contract_hash:
            raise ValueError("existing fixed-shell.json is bound to another shell authority")
        if current.get("shell_theme", {"theme_id": LEGACY_THEME}).get("theme_id") != theme["theme_id"]:
            raise ValueError("cannot mix shell themes in one project; create a new run")
        raw = current.get("compositions", [])
        if not isinstance(raw, list):
            raise ValueError("existing fixed-shell.json compositions must be an array")
        compositions = [item for item in raw if isinstance(item, dict) and item.get("composition_id") != composition_id]
    compositions.append({
        "composition_id": composition_id,
        "path": composition_path.relative_to(project).as_posix(),
    })
    compositions.sort(key=lambda item: item["composition_id"])
    payload = {
        "kind": "direct-video-packaging-fixed-shell-receipt",
        "schema_version": "1.0.0",
        "authority_id": AUTHORITY_ID,
        "source_basis": "hyperframes-base-r15-real-source",
        "contract_path": "assets/account-shell.contract.json",
        "contract_sha256": contract_hash,
        "css_path": "assets/account-shell.css",
        "css_sha256": sha256_file(css_path),
        "profile_sha256": sha256_file(PROFILE_PATH),
        "shell_theme": theme_lock(theme),
        "fonts": {
            name: {"path": f"assets/fonts/{name}", "sha256": sha256_file(FONT_ROOT / name)}
            for name in font_names
        },
        "compositions": compositions,
        "shell_motion": "locked",
        "content_coordinate_space": "CONTENT_MASTER_PIXELS",
        "content_host": "empty_at_scaffold_project_owned_956x998",
        "content_overlay": "fixed_title_keyline_caption_above_project_owned_host",
        "caption_dom": "fixed_overlay_project_supplies_approved_cues",
        "semantic_camera_hud": "not_present_in_shell_runtime_only",
        "bottom_fact_label_group": "not_present_in_shell_resolver_after_approval",
    }
    manifest_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return manifest_path


def scaffold(args: argparse.Namespace) -> dict[str, Any]:
    if not COMPOSITION_ID.fullmatch(args.composition_id):
        raise ValueError("composition-id must start with a letter and contain only letters, digits, _ or -")
    if args.duration <= 0:
        raise ValueError("duration must be greater than zero")
    project = args.project.expanduser().resolve()
    existing_receipt = project / "fixed-shell.json"
    requested_theme = getattr(args, "theme", None)
    if existing_receipt.exists():
        current = read_object(existing_receipt)
        current_id = current.get("shell_theme", {"theme_id": LEGACY_THEME}).get("theme_id")
        if requested_theme is not None and requested_theme != current_id:
            raise ValueError("cannot change the theme of an existing run; create a new run and renew visual approval")
        requested_theme = current_id
    theme = resolve_theme(requested_theme)
    if existing_receipt.exists() and "shell_theme" in current and current["shell_theme"] != theme_lock(theme):
        raise ValueError("existing shell theme version or CSS hash drifted; refusing to overwrite its lock")
    project.mkdir(parents=True, exist_ok=True)
    css_source = THEME_ROOT / theme["css_source"]
    css = css_source.read_text(encoding="utf-8")
    css_hash = sha256_file(css_source)

    copy_exact(css_source, project / "assets" / "account-shell.css")
    copy_exact(CONTRACT_PATH, project / "assets" / "account-shell.contract.json")
    for name in ("SourceHanSansCN-Regular.otf", "SourceHanSansCN-Heavy.otf"):
        copy_exact(FONT_ROOT / name, project / "assets" / "fonts" / name)

    frame_path = project / "frame.md"
    contract_hash = sha256_file(CONTRACT_PATH)
    frame_text = (SOURCE_ROOT / "frame.template.md").read_text(encoding="utf-8").replace(
        "__SHELL_CONTRACT_SHA256__", contract_hash
    )
    if theme["theme_id"] != LEGACY_THEME:
        frame_text = frame_text.replace('canvas: "#090B0A"', 'canvas: "#E7E3DE"').replace('paper: "#F2F0E9"', 'paper: "#FCFAF7"')
        frame_text = frame_text.replace('accent: "#00F59A"', 'accent: "#7A6653"').replace('sticky_note: "#B8FF38"', 'sticky_note: "none"')
        frame_text = frame_text.replace('data: "JetBrains Mono"', 'data: "Georgia"')
        frame_text += "\nShell theme: " + json.dumps(theme_lock(theme), ensure_ascii=False) + "\n"
    if frame_path.exists():
        existing = frame_path.read_text(encoding="utf-8")
        if AUTHORITY_ID not in existing or contract_hash not in existing:
            raise ValueError("existing frame.md is not bound to the fixed shell; merge the authority before continuing")
    else:
        frame_path.write_text(frame_text, encoding="utf-8")

    composition_path = project / "compositions" / f"{args.composition_id}.html"
    composition = render_composition(args, css, css_hash)
    composition = composition.replace('data-fixed-shell-authority=', f'data-shell-theme="{theme["theme_id"]}" data-shell-theme-version="{theme["version"]}" data-fixed-shell-authority=', 1)
    write_text_new(composition_path, composition, args.force)
    manifest_path = update_manifest(project, args.composition_id, composition_path, theme["theme_id"])
    return {
        "ok": True,
        "status": "SCAFFOLDED",
        "authority_id": AUTHORITY_ID,
        "project": str(project),
        "composition": str(composition_path),
        "receipt": str(manifest_path),
        "contract_sha256": contract_hash,
        "css_sha256": css_hash,
        "shell_theme": theme_lock(theme),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--composition-id", required=True)
    parser.add_argument("--theme", help="registered theme ID; new runs default to white-fashion-editorial, existing runs retain their lock")
    parser.add_argument("--duration", required=True, type=float)
    parser.add_argument("--window-title", required=True)
    parser.add_argument("--shot-code")
    parser.add_argument("--topic-title", required=True)
    parser.add_argument("--topic-subtitle", required=True)
    parser.add_argument("--column-code", default="TOPIC NOTE · 01")
    parser.add_argument("--category", required=True)
    parser.add_argument("--conclusion", required=True)
    parser.add_argument("--shot-title", default="")
    parser.add_argument("--keyline", default="")
    parser.add_argument("--caption", default="")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(scaffold(args), ensure_ascii=False))
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
