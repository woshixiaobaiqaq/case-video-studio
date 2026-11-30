#!/usr/bin/env python3
"""Verify approved source lineage and neutral reusable recipe assets."""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "assets/validated-expression-recipes.registry.json"
CSS = ROOT / "assets/validated-expression-recipes.css"
JS = ROOT / "assets/validated-expression-recipes.js"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate() -> dict:
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    if registry.get("registry_id") != "direct-video-packaging-validated-expression-recipes-v1":
        raise ValueError("expression recipe registry ID mismatch")
    recipes = registry.get("recipes")
    if not isinstance(recipes, list) or len(recipes) != 4:
        raise ValueError("exactly four validated expression recipes are required")
    js = JS.read_text(encoding="utf-8")
    css = CSS.read_text(encoding="utf-8")
    forbidden = ["NEWSLETRIX", "DEPLOYGRAPH", "pv-ring", "connection-svg"]
    leaked = [item for item in forbidden if item in js or item in css]
    if leaked:
        raise ValueError(f"neutral recipe assets leaked project/forbidden source: {leaked}")
    for recipe in recipes:
        source = Path(recipe["source_path"])
        if not source.is_absolute():
            source = ROOT / source
        if not source.is_file() or sha256(source) != recipe["source_sha256"]:
            raise ValueError(f"{recipe['id']}: approved source path/hash drift")
        function_name = recipe["runtime_function"].split(".")[-1]
        if f"function {function_name}(" not in js:
            raise ValueError(f"{recipe['id']}: runtime function is missing")
    return {"ok": True, "status": "PASS", "recipes": len(recipes), "css_sha256": sha256(CSS), "js_sha256": sha256(JS)}


if __name__ == "__main__":
    try:
        print(json.dumps(validate(), ensure_ascii=False))
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(json.dumps({"ok": False, "status": "FAIL", "reason": str(exc)}, ensure_ascii=False), file=sys.stderr)
        raise SystemExit(1)
