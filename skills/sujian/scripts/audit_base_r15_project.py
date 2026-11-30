#!/usr/bin/env python3
"""Audit a HyperFrames project against the final base r15 template contract."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from validate_fixed_shell_project import validate_project as validate_fixed_shell_project


SKILL_ROOT = Path(__file__).resolve().parents[1]
REFERENCE_ROOT = SKILL_ROOT / "assets" / "base-r15-reference-source"
AUTHORITY_ID = "hyperframes-base-r15-real-source"
COMMON_CLASSES = {
    "scene-bg", "window-shell", "window-titlebar", "window-controls", "shot",
    "content-master", "content", "caption-zone", "caption", "topic-panel",
    "title-sticky", "note-tape", "note-code", "topic-meta", "source",
}


def html_files(project: Path) -> list[Path]:
    composition_dir = project / "compositions"
    if not composition_dir.is_dir():
        return []
    return sorted(path for path in composition_dir.glob("*.html") if re.fullmatch(r"[sS]\d{3}\.html", path.name))


def markup_classes(text: str) -> set[str]:
    body = text.split("</style>", 1)[-1].split("<script", 1)[0]
    values: set[str] = set()
    for match in re.finditer(r'class=["\']([^"\']+)["\']', body):
        values.update(part for part in match.group(1).split() if part)
    return values


def effective_rule(text: str, selector: str) -> dict[str, str]:
    """Resolve the effective declarations for one exact selector, including !important."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    values: dict[str, tuple[str, bool, int]] = {}
    order = 0
    for match in re.finditer(r"([^{}]+)\{([^{}]*)\}", text, re.S):
        selectors = [item.strip() for item in match.group(1).split(",")]
        if selector not in selectors:
            continue
        for declaration in match.group(2).split(";"):
            if ":" not in declaration:
                continue
            key, raw_value = declaration.split(":", 1)
            key = key.strip().lower()
            raw_value = raw_value.strip().lower()
            important = bool(re.search(r"!important\s*$", raw_value))
            value = re.sub(r"\s*!important\s*$", "", raw_value)
            previous = values.get(key)
            if previous is None or important or not previous[1]:
                values[key] = (value, important, order)
            order += 1
    return {key: value for key, (value, _, __) in values.items()}


def normalized(value: str) -> str:
    return re.sub(r"\s+", "", value).lower()


def has_effective_rule(text: str, selector: str, declarations: list[tuple[str, str]]) -> bool:
    effective = effective_rule(text, selector)
    return all(normalized(effective.get(key, "")) == normalized(value) for key, value in declarations)


def has_unbound_cover(text: str) -> bool:
    css = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    active_classes = markup_classes(text)
    for match in re.finditer(r"([^{}]+)\{([^{}]*object-fit\s*:\s*cover[^{}]*)\}", css, re.I | re.S):
        selectors = [item.strip() for item in match.group(1).split(",")]
        referenced_classes = {
            class_name
            for selector in selectors
            for class_name in re.findall(r"\.([A-Za-z0-9_-]+)", selector)
        }
        if referenced_classes and referenced_classes.isdisjoint(active_classes):
            continue
        approved_bound_hook = selectors == [".official-hook-video video"] and (
            "official-hook-video" in active_classes
            and bool(re.search(r'<video[^>]+src=["\'][^"\']*956x998[^"\']*["\']', text, re.I))
        )
        if not approved_bound_hook:
            return True
    return False


def load_mapping(project: Path) -> tuple[dict[str, Any], list[str]]:
    path = project / "r15-template-map.json"
    if not path.is_file():
        return {}, ["missing r15-template-map.json"]
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return {}, [f"invalid r15-template-map.json: {exc}"]
    if not isinstance(value, dict) or value.get("authority_id") != AUTHORITY_ID or not isinstance(value.get("shots"), dict):
        return {}, ["r15-template-map.json is not bound to the final r15 authority"]
    return value["shots"], []


def audit(project: Path) -> dict[str, Any]:
    findings: list[dict[str, str]] = []
    compositions = html_files(project)
    mapping, mapping_errors = load_mapping(project)
    for message in mapping_errors:
        findings.append({"scope": "project", "code": "R15_TEMPLATE_MAP", "message": message})
    if not compositions:
        findings.append({"scope": "project", "code": "COMPOSITIONS", "message": "no S### HyperFrames compositions found"})
    shell_versions = {
        version
        for path in compositions
        for version in re.findall(r'data-fixed-shell-authority=["\'](account-r15-publisher-shell-v\d+)["\']', path.read_text(encoding="utf-8"))
    }
    if len(shell_versions) > 1:
        findings.append({"scope": "project", "code": "FIXED_SHELL_CONTRACT", "message": f"mixed fixed-shell authorities: {sorted(shell_versions)}"})
    fixed_shell_v2 = shell_versions == {"account-r15-publisher-shell-v2"}
    shared_shell_v1 = shell_versions == {"account-r15-publisher-shell-v1"}
    if fixed_shell_v2:
        try:
            validate_fixed_shell_project(project)
        except (OSError, ValueError, json.JSONDecodeError) as exc:
            findings.append({"scope": "project", "code": "FIXED_SHELL_CONTRACT", "message": str(exc)})

    for path in compositions:
        shot_id = path.stem.upper()
        text = path.read_text(encoding="utf-8")
        scope = path.relative_to(project).as_posix()
        fixed_shell_source = 'data-fixed-shell-authority="account-r15-publisher-shell-v1"' in text
        # v2 embeds a hash-locked fixed shell and is already verified byte-for-byte
        # by validate_fixed_shell_project. Keep legacy effective-CSS checks only for
        # historical v1/reference projects.
        if not fixed_shell_v2:
            rules = [
                (".window-shell", [("left", "43px"), ("top", "215px"), ("width", "992px"), ("height", "1380px")]),
                (".content-master", [("left", "14px" if fixed_shell_source else "18px"), ("top", "105px" if fixed_shell_source else "109px"), ("width", "956px"), ("height", "998px")]),
                (".caption-zone", [("left", "28px"), ("right", "28px"), ("bottom", "16px"), ("height", "96px")]),
                (".caption", [("font-size", "46px"), ("font-weight", "900"), ("-webkit-text-stroke", "6px#0b0d0c"), ("text-shadow", "04px0#0b0d0c")]),
            ]
            for selector, declarations in rules:
                if not has_effective_rule(text, selector, declarations):
                    findings.append({"scope": scope, "code": "FIXED_R15_CSS", "message": f"missing final r15 rule: {selector}"})
        for required in ("window-shell", "window-titlebar", "window-controls", "content-master", "caption-zone", "topic-panel", "title-sticky", "topic-meta"):
            if required not in markup_classes(text):
                findings.append({"scope": scope, "code": "FIXED_R15_DOM", "message": f"missing final r15 component: {required}"})
        if "Source Han Tech" not in text or "SourceHanSansCN-Heavy.otf" not in text:
            findings.append({"scope": scope, "code": "R15_FONT", "message": "final r15 embedded font contract is missing"})
        if has_unbound_cover(text):
            findings.append({"scope": scope, "code": "UNBOUND_COVER", "message": "CSS object-fit:cover found; bind the crop to a native 956x998 file and use contain"})
        if re.search(r"base-r14|hyperframes-base-r14", text, re.I):
            findings.append({"scope": scope, "code": "R14_REFERENCE", "message": "historical r14 reference leaked into the current project"})

        entry = mapping.get(shot_id)
        if not isinstance(entry, dict):
            findings.append({"scope": scope, "code": "R15_SHOT_MAPPING", "message": f"{shot_id} has no r15 structure mapping"})
            continue
        reference_id = entry.get("r15_reference")
        if not isinstance(reference_id, str) or not re.fullmatch(r"S\d{3}", reference_id):
            findings.append({"scope": scope, "code": "R15_SHOT_MAPPING", "message": f"{shot_id} has an invalid r15_reference"})
            continue
        reference_path = REFERENCE_ROOT / "compositions" / f"{reference_id}.html"
        if not reference_path.is_file():
            findings.append({"scope": scope, "code": "R15_SHOT_MAPPING", "message": f"r15 reference does not exist: {reference_id}"})
            continue
        if fixed_shell_v2:
            if entry.get("authority_id") not in (None, AUTHORITY_ID):
                findings.append({"scope": scope, "code": "R15_SHOT_MAPPING", "message": f"{shot_id} entry authority drifted"})
            if entry.get("variation") not in {"content_rebinding_only", "approved_structure_extension"}:
                findings.append({"scope": scope, "code": "R15_SHOT_MAPPING", "message": f"{shot_id} has no approved variation policy"})
            detail = entry.get("variation_detail")
            binding = entry.get("structure_binding")
            if not isinstance(detail, str) or not detail.strip() or not isinstance(binding, dict):
                findings.append({"scope": scope, "code": "R15_STRUCTURE_BINDING", "message": f"{shot_id} must describe its current-project structural binding"})
                continue
            project_kind = binding.get("project_kind")
            selector = binding.get("current_dom_selector")
            if binding.get("r15_reference") != reference_id or not isinstance(project_kind, str) or not project_kind:
                findings.append({"scope": scope, "code": "R15_STRUCTURE_BINDING", "message": f"{shot_id} structure binding does not match {reference_id}"})
                continue
            expected_selector = f".current-run-content-host.kind-{project_kind}"
            if selector != expected_selector or "current-run-content-host" not in markup_classes(text) or f"kind-{project_kind}" not in markup_classes(text):
                findings.append({"scope": scope, "code": "R15_STRUCTURE_BINDING", "message": f"{shot_id} current semantic DOM is not bound to {expected_selector}"})
        else:
            current_classes = markup_classes(text) - COMMON_CLASSES
            reference_classes = markup_classes(reference_path.read_text(encoding="utf-8")) - COMMON_CLASSES
            missing_classes = sorted(reference_classes - current_classes)
            if missing_classes:
                findings.append({
                    "scope": scope,
                    "code": "R15_STRUCTURE_DRIFT",
                    "message": f"{shot_id} does not preserve {reference_id} content structure; missing classes: {', '.join(missing_classes[:12])}",
                })

    return {
        "kind": "direct-video-packaging-r15-project-audit",
        "authority_id": AUTHORITY_ID,
        "project": str(project),
        "compositions": len(compositions),
        "mapped_shots": len(mapping),
        "ok": not findings,
        "candidate_status": "ACCEPTED" if not findings else "REJECTED_FROM_PRODUCTION_TEST",
        "findings": findings,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = audit(args.project.resolve())
    payload = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(payload, encoding="utf-8")
    print(payload, end="")
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
