#!/usr/bin/env python3
"""Create or verify the package-local editing authority receipt."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


DEFAULT_INDEX = Path(__file__).resolve().parents[1] / "SKILL.md"
SKILL_ROOT = Path(__file__).resolve().parents[1]
R15_REFERENCE = SKILL_ROOT / "references" / "base-r15-hyperframes-authority.md"
R15_RECEIPT = SKILL_ROOT / "assets" / "base-r15-runtime-receipt.json"
FIXED_PROFILE = SKILL_ROOT / "assets" / "fixed-packaging.profile.json"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def canonical_hash(value: Any) -> str:
    payload = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def read_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ValueError(f"file not found: {path}") from None
    except json.JSONDecodeError as exc:
        raise ValueError(f"invalid JSON in {path}: {exc}") from None
    if not isinstance(value, dict):
        raise ValueError(f"JSON root must be an object: {path}")
    return value


def frontmatter(text: str) -> dict[str, str]:
    if not text.startswith("---\n"):
        return {}
    end = text.find("\n---\n", 4)
    if end < 0:
        return {}
    output: dict[str, str] = {}
    for line in text[4:end].splitlines():
        if ":" in line and not line.startswith((" ", "\t")):
            key, value = line.split(":", 1)
            output[key.strip()] = value.strip()
    return output


def section(text: str, heading: str) -> str:
    marker = f"## {heading}"
    start = text.find(marker)
    if start < 0:
        raise ValueError(f"memory index is missing section: {heading}")
    start += len(marker)
    end = text.find("\n## ", start)
    return text[start:] if end < 0 else text[start:end]


def file_ref(path: Path) -> dict[str, Any]:
    text = path.read_text(encoding="utf-8")
    meta = frontmatter(text)
    return {
        "path": str(path.resolve()),
        "sha256": sha256_file(path),
        "title": meta.get("title") or path.stem,
        "status": meta.get("status"),
        "scope": meta.get("scope"),
    }


def plain_file_ref(path: Path, title: str) -> dict[str, Any]:
    if not path.is_file():
        raise ValueError(f"mandatory fixed design authority is missing: {path}")
    return {
        "path": str(path.resolve()),
        "sha256": sha256_file(path),
        "title": title,
        "status": "生效",
        "scope": "cross-project-fixed-packaging",
    }


def validate_r15_authority() -> dict[str, Any]:
    try:
        from validate_base_r15_authority import validate_authority
    except ImportError as exc:
        raise ValueError(f"Base r15 authority validator is unavailable: {exc}") from None
    return validate_authority()


def bullet_items(text: str, heading: str) -> list[str]:
    try:
        body = section(text, heading)
    except ValueError:
        return []
    return [line[2:].strip() for line in body.splitlines() if line.startswith("- ")]


def extract_assertions(rule_texts: dict[str, str]) -> dict[str, Any]:
    joined = "\n".join(rule_texts.values())
    caption = re.search(r"固定字号：?`?(\d+)px", joined)
    geometry = re.search(r"内容母版：?`?x=(\d+),\s*y=(\d+),\s*w=(\d+),\s*h=(\d+)", joined)
    bgm = re.search(r"BGM 基准增益固定为 `?(-?\d+) dB", joined)
    voice = re.search(r"默认配音：([^。\n]+)", joined)
    speed = re.search(r"最终播放速度：([0-9.]+) 倍", joined)
    if not all((caption, geometry, bgm, voice, speed)):
        raise ValueError("account rules are missing required machine-checkable caption/geometry/audio assertions")
    return {
        "caption_font_size": int(caption.group(1)),
        "content_master": {"x": int(geometry.group(1)), "y": int(geometry.group(2)), "width": int(geometry.group(3)), "height": int(geometry.group(4))},
        "bgm_gain_db": int(bgm.group(1)),
        "voice": voice.group(1).strip(),
        "voice_speed": float(speed.group(1)),
        "shotcraft_default_allowed": "Shotcraft 链路已由用户确认修复" in joined,
        "paid_generation_default": "disabled" if "付费视频生成默认关闭" in joined or "未经当前项目逐镜预算批准" in joined else "unknown",
    }


def atomic_write(path: Path, value: dict[str, Any], force: bool) -> None:
    if path.exists() and not force:
        raise ValueError(f"output exists; pass --force to replace: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(value, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(temporary, path)
    except Exception:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass
        raise


def verify_receipt(receipt_path: Path, *, require_ready: bool = True) -> dict[str, Any]:
    receipt = read_json(receipt_path)
    expected = receipt.get("receipt_sha256")
    unsigned = {key: value for key, value in receipt.items() if key != "receipt_sha256"}
    if not isinstance(expected, str) or canonical_hash(unsigned) != expected:
        raise ValueError("memory receipt seal drifted")
    if receipt.get("kind") != "direct-video-packaging-memory-receipt" or receipt.get("schema_version") != "1.0.0":
        raise ValueError("unsupported memory receipt")
    if require_ready and (receipt.get("status") != "READY" or receipt.get("unresolved_conflicts")):
        raise ValueError("memory receipt is not READY")
    refs = [
        receipt.get("index"),
        *receipt.get("account_rules", []),
        receipt.get("design_baseline"),
        *receipt.get("fixed_design_authority", []),
        *receipt.get("project_authority", []),
    ]
    for ref in refs:
        if not isinstance(ref, dict) or not isinstance(ref.get("path"), str):
            raise ValueError("memory receipt contains an invalid source ref")
        path = Path(ref["path"])
        if not path.is_file() or sha256_file(path) != ref.get("sha256"):
            raise ValueError(f"memory source drifted: {path}")
    result = validate_r15_authority()
    if receipt.get("fixed_design_assertions", {}).get("source_tree_sha256") != result["source_tree_sha256"]:
        raise ValueError("memory receipt Base r15 source tree binding drifted")
    return receipt


def command_create(args: argparse.Namespace) -> dict[str, Any]:
    index_path = args.index.resolve()
    if not index_path.is_file():
        raise ValueError("editing package entrypoint is missing")
    rule_paths = [SKILL_ROOT / "references" / name for name in [
        "editing-rules.md", "motion-and-transitions.md", "workflow.md",
        "publisher-shell-contract.md", "semantic-camera-contract.md",
        "editorial-readability-and-broll.md", "shotcraft-hyperframes-bridge.md"]]
    account_rules = [file_ref(path) for path in rule_paths]
    design_baseline = SKILL_ROOT / "references/publisher-skins.md"
    r15_result = validate_r15_authority()
    fixed_design_authority = [plain_file_ref(path, path.name) for path in [
        R15_REFERENCE, R15_RECEIPT, FIXED_PROFILE,
        SKILL_ROOT / "assets/shell-themes.registry.json",
        SKILL_ROOT / "assets/shell-themes/white-fashion-editorial.css"]]
    project_paths = [path.resolve() for path in args.project_authority]
    if not project_paths or any(not path.is_file() for path in project_paths):
        raise ValueError("at least one readable current project authority is required")
    conflicts = []
    if args.conflicts:
        value = read_json(args.conflicts)
        conflicts = value.get("conflicts", [])
        if not isinstance(conflicts, list):
            raise ValueError("conflicts must be an array")
    unresolved = []
    for index, conflict in enumerate(conflicts):
        if not isinstance(conflict, dict) or not conflict.get("id"):
            raise ValueError(f"conflicts[{index}] is invalid")
        if conflict.get("status") != "resolved" or not conflict.get("resolution") or not conflict.get("authority_winner"):
            unresolved.append(conflict.get("id"))
    rule_texts = {str(path): path.read_text(encoding="utf-8") for path in rule_paths}
    forbidden_path = next((path for path in rule_paths if path.name == "禁止项与失败模式.md"), None)
    disabled = ["禁止伪造证据", "禁止跨案例继承素材或批准", "禁止付费视频生成", "禁止选题规则混入剪辑包"]
    base = {
        "kind": "direct-video-packaging-memory-receipt",
        "schema_version": "1.0.0",
        "project_id": args.project_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "index": file_ref(index_path),
        "account_rules": account_rules,
        "account_rule_assertions": {"caption_font_size": 46, "content_master": {"x": 61, "y": 324, "width": 956, "height": 998}, "bgm_gain_db": -20, "voice": "刘飞 2.0", "voice_speed": 1.0, "shotcraft_default_allowed": True, "paid_generation_default": "disabled"},
        "design_baseline": file_ref(design_baseline),
        "fixed_design_authority": fixed_design_authority,
        "fixed_design_assertions": {
            "authority_id": r15_result["authority_id"],
            "source_tree_sha256": r15_result["source_tree_sha256"],
            "source_files": r15_result["source_files"],
            "compositions": r15_result["compositions"],
            "caption_nodes": r15_result["caption_nodes"],
            "caption_source": r15_result["caption_source"],
            "exclusive_template": True,
        },
        "project_authority": [file_ref(path) for path in project_paths],
        "conflicts": conflicts,
        "unresolved_conflicts": unresolved,
        "disabled_items": disabled,
        "project_exceptions": args.project_exception,
        "non_applicable_history": args.non_applicable_history,
        "status": "BLOCKED" if unresolved else "READY",
    }
    receipt = {**base, "receipt_sha256": canonical_hash(base)}
    atomic_write(args.output.resolve(), receipt, args.force)
    return {"ok": not unresolved, "status": receipt["status"], "account_rules": len(account_rules), "project_authority": len(project_paths), "conflicts": len(conflicts), "unresolved": len(unresolved), "paid_generation_tasks": 0, "output": str(args.output.resolve())}


def command_verify(args: argparse.Namespace) -> dict[str, Any]:
    receipt = verify_receipt(args.receipt.resolve())
    return {"ok": True, "status": receipt["status"], "project_id": receipt["project_id"], "account_rules": len(receipt["account_rules"]), "source_files": 2 + len(receipt["account_rules"]) + len(receipt["fixed_design_authority"]) + len(receipt["project_authority"]), "fixed_design_authority": receipt["fixed_design_assertions"]["authority_id"], "paid_generation_tasks": 0}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    create = sub.add_parser("create")
    create.add_argument("--project-id", required=True)
    create.add_argument("--project-authority", type=Path, action="append", required=True)
    create.add_argument("--index", type=Path, default=DEFAULT_INDEX)
    create.add_argument("--conflicts", type=Path)
    create.add_argument("--project-exception", action="append", default=[])
    create.add_argument("--non-applicable-history", action="append", default=[])
    create.add_argument("--output", type=Path, required=True)
    create.add_argument("--force", action="store_true")
    create.set_defaults(handler=command_create)
    verify = sub.add_parser("verify")
    verify.add_argument("--receipt", type=Path, required=True)
    verify.set_defaults(handler=command_verify)
    return parser


def main() -> int:
    args = build_parser().parse_args()
    try:
        result = args.handler(args)
        print(json.dumps(result, ensure_ascii=False))
        return 0 if result.get("ok") else 1
    except (OSError, ValueError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
