"""Resolve versioned publisher skins without changing the r15 runtime geometry."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

SKILL_ROOT = Path(__file__).resolve().parents[1]
REGISTRY = SKILL_ROOT / "assets" / "shell-themes.registry.json"
LEGACY_THEME = "base-r15-legacy"


def resolve_theme(theme_id: str | None = None) -> dict:
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    theme_id = theme_id or registry["default_theme_id"]
    if theme_id not in registry["themes"]:
        raise ValueError(f"unknown registered shell theme: {theme_id}")
    theme = dict(registry["themes"][theme_id], theme_id=theme_id)
    source = (SKILL_ROOT / theme["css_source"]).resolve()
    if not source.is_relative_to(SKILL_ROOT) or not source.is_file():
        raise ValueError("shell theme source is unavailable")
    if hashlib.sha256(source.read_bytes()).hexdigest() != theme["css_sha256"]:
        raise ValueError(f"registered shell theme CSS hash drifted: {theme_id}")
    return theme


def theme_lock(theme: dict) -> dict:
    return {key: theme[key] for key in ("theme_id", "version", "css_sha256", "layout_id", "caption_profile_id")}


def validate_theme_approval(theme: dict, approval: dict) -> None:
    selected = approval.get("shell_theme")
    if selected is None and theme["theme_id"] == LEGACY_THEME:
        return  # Historical approvals remain usable only with their historical skin.
    if selected != theme_lock(theme):
        raise ValueError("approval.shell_theme must match the selected versioned shell theme; renew visual approval")
