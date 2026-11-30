#!/usr/bin/env python3
"""Initialize, register, search, and verify non-evidentiary support media."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse


SCHEMA_VERSION = "0.1.0"
ROLES = {
    "generic_context", "narrative_broll", "texture", "motion_plate",
    "character_plate", "environment_plate", "mg_support",
}
LICENSE_STATUSES = {
    "verified_asset_license", "verified_site_terms", "unverified", "restricted",
}
RIGHTS_STATUSES = {"unverified", "permission_requested", "authorized", "rejected"}
X_SITES = {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}
SUPPORTED_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff",
    ".mp4", ".mov", ".m4v", ".webm", ".mkv",
    ".wav", ".mp3", ".m4a", ".aac", ".flac",
}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def atomic_write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except FileNotFoundError:
            pass
        raise


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def library_paths(root: Path) -> dict[str, Path]:
    return {
        "root": root,
        "config": root / "library.json",
        "manifest": root / "manifests" / "assets.json",
        "candidates": root / "manifests" / "candidates.json",
        "objects": root / "objects",
        "incoming": root / "incoming",
        "previews": root / "previews",
        "projects": root / "projects",
        "quarantine": root / "quarantine",
    }


def init_library(root: Path) -> dict[str, Any]:
    if not root.is_absolute():
        raise ValueError("library path must be absolute")
    paths = library_paths(root)
    for key in ("objects", "incoming", "previews", "projects", "quarantine"):
        paths[key].mkdir(parents=True, exist_ok=True)
    paths["manifest"].parent.mkdir(parents=True, exist_ok=True)
    config = {
            "schema_version": SCHEMA_VERSION,
            "library_root": str(root),
            "policy": {
                "animation_first": True,
                "local_before_remote": True,
                "stock_is_factual_evidence": False,
                "ga_nasuyun_evidence_level": "D",
                "verified_license_required_for_use": True,
                "x_is_discovery_only_until_asset_license": True,
            },
            "created_at": utc_now(),
        }
    if paths["config"].exists():
        try:
            existing_config = json.loads(paths["config"].read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError(f"invalid library config: {exc}") from None
        config["created_at"] = existing_config.get("created_at", config["created_at"])
        if isinstance(existing_config.get("policy"), dict):
            config["policy"] = {**existing_config["policy"], **config["policy"]}
    atomic_write_json(paths["config"], config)
    if not paths["manifest"].exists():
        atomic_write_json(paths["manifest"], {
            "schema_version": SCHEMA_VERSION,
            "assets": [],
        })
    if not paths["candidates"].exists():
        atomic_write_json(paths["candidates"], {
            "schema_version": SCHEMA_VERSION,
            "candidates": [],
        })
    return paths


def load_manifest(root: Path) -> tuple[dict[str, Path], dict[str, Any]]:
    paths = init_library(root)
    try:
        payload = json.loads(paths["manifest"].read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError(f"invalid asset manifest: {exc}") from None
    if payload.get("schema_version") != SCHEMA_VERSION or not isinstance(payload.get("assets"), list):
        raise ValueError("unsupported or malformed asset manifest")
    return paths, payload


def load_candidates(root: Path) -> tuple[dict[str, Path], dict[str, Any]]:
    paths = init_library(root)
    try:
        payload = json.loads(paths["candidates"].read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError(f"invalid candidate manifest: {exc}") from None
    if payload.get("schema_version") != SCHEMA_VERSION or not isinstance(payload.get("candidates"), list):
        raise ValueError("unsupported or malformed candidate manifest")
    return paths, payload


def ffprobe_metadata(path: Path) -> dict[str, Any]:
    candidates = []
    configured = os.environ.get("DIRECT_VIDEO_FFPROBE")
    if configured:
        candidates.append(Path(configured))
    discovered = shutil.which("ffprobe")
    if discovered:
        candidates.append(Path(discovered))
    binary = next((item for item in candidates if item.is_file()), None)
    if binary is None:
        return {"probe_status": "ffprobe_unavailable"}
    cmd = [
        str(binary), "-v", "error", "-show_entries",
        "format=duration,format_name:stream=index,codec_type,codec_name,width,height,r_frame_rate",
        "-of", "json", str(path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        return {"probe_status": "probe_failed", "probe_error": result.stderr.strip()[:300]}
    try:
        payload = json.loads(result.stdout)
    except json.JSONDecodeError:
        return {"probe_status": "probe_invalid_json"}
    return {"probe_status": "ok", "ffprobe": payload}


def parse_tags(raw: str) -> list[str]:
    tags = [item.strip() for item in raw.replace("，", ",").split(",") if item.strip()]
    return list(dict.fromkeys(tags))


def register_asset(args: argparse.Namespace) -> dict[str, Any]:
    root = args.library.resolve()
    source_file = args.file.resolve()
    if not source_file.is_file():
        raise ValueError(f"asset file not found: {source_file}")
    extension = source_file.suffix.lower()
    if extension not in SUPPORTED_EXTENSIONS:
        raise ValueError(f"unsupported media extension: {extension or '<none>'}")
    parsed = urlparse(args.source_url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("source-url must be an absolute https URL")
    source_site = parsed.netloc.lower()
    is_x_source = source_site in X_SITES
    if is_x_source and "/status/" not in parsed.path:
        raise ValueError("X source-url must be an exact post URL containing /status/")
    if is_x_source and not args.creator:
        raise ValueError("X assets require --creator")
    evidence_level = args.evidence_level.upper()
    if source_site in {"ga.nasuyun.com", "www.ga.nasuyun.com"} and evidence_level != "D":
        raise ValueError("GA generic stock must use evidence-level D")
    if is_x_source and evidence_level != "D":
        raise ValueError("X B-roll support must use evidence-level D")
    if is_x_source and args.license_status == "verified_site_terms":
        raise ValueError("X platform terms do not verify reuse rights; use verified_asset_license only after authorization")
    if args.license_status in {"verified_asset_license", "verified_site_terms"}:
        if not args.license_url or not args.license_note:
            raise ValueError("verified license status requires license-url and license-note")
    if args.license_url:
        license_parsed = urlparse(args.license_url)
        if license_parsed.scheme != "https" or not license_parsed.netloc:
            raise ValueError("license-url must be an absolute https URL")

    paths, manifest = load_manifest(root)
    digest = sha256_file(source_file)
    for existing in manifest["assets"]:
        if existing.get("sha256") == digest:
            return {"ok": True, "duplicate": True, "asset": existing}

    ready = args.license_status == "verified_asset_license" or (
        not is_x_source and args.license_status == "verified_site_terms"
    )
    base = paths["objects"] if ready else paths["quarantine"]
    destination_dir = base / digest[:2]
    destination_dir.mkdir(parents=True, exist_ok=True)
    destination = destination_dir / f"{digest}{extension}"
    if not destination.exists():
        shutil.copy2(source_file, destination)
    if sha256_file(destination) != digest:
        raise ValueError("destination hash mismatch after copy")

    retrieved_at = args.retrieved_at or utc_now()
    record = {
        "asset_id": f"asset_{digest[:16]}",
        "title": args.title,
        "query": args.query,
        "tags": parse_tags(args.tags),
        "role": args.role,
        "evidence_level": evidence_level,
        "status": "ready" if ready else "quarantined",
        "source_site": source_site,
        "source_url": args.source_url,
        "creator": args.creator,
        "published_at": args.published_at,
        "retrieved_at": retrieved_at,
        "license_status": args.license_status,
        "license_url": args.license_url,
        "license_note": args.license_note,
        "risk_note": args.risk_note,
        "project_scope": args.project_scope,
        "original_filename": source_file.name,
        "local_path": str(destination),
        "sha256": digest,
        "bytes": destination.stat().st_size,
        "media": ffprobe_metadata(destination),
    }
    manifest["assets"].append(record)
    manifest["assets"].sort(key=lambda item: item.get("asset_id", ""))
    atomic_write_json(paths["manifest"], manifest)
    return {"ok": True, "duplicate": False, "asset": record}


def record_candidate(args: argparse.Namespace) -> dict[str, Any]:
    root = args.library.resolve()
    parsed = urlparse(args.source_url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("source-url must be an absolute https URL")
    source_site = parsed.netloc.lower()
    if source_site in X_SITES:
        if "/status/" not in parsed.path:
            raise ValueError("X candidate must use an exact post URL containing /status/")
        if not args.creator:
            raise ValueError("X candidate requires --creator")
    paths, payload = load_candidates(root)
    digest = hashlib.sha256(args.source_url.encode("utf-8")).hexdigest()
    candidate_id = f"candidate_{digest[:16]}"
    for existing in payload["candidates"]:
        if existing.get("candidate_id") == candidate_id:
            return {"ok": True, "duplicate": True, "candidate": existing}
    record = {
        "candidate_id": candidate_id,
        "title": args.title,
        "query": args.query,
        "tags": parse_tags(args.tags),
        "role": args.role,
        "evidence_level": "D",
        "source_site": source_site,
        "source_url": args.source_url,
        "creator": args.creator,
        "published_at": args.published_at,
        "discovered_at": utc_now(),
        "rights_status": args.rights_status,
        "rights_note": args.rights_note,
        "project_scope": args.project_scope,
        "status": "candidate",
    }
    payload["candidates"].append(record)
    payload["candidates"].sort(key=lambda item: item.get("candidate_id", ""))
    atomic_write_json(paths["candidates"], payload)
    return {"ok": True, "duplicate": False, "candidate": record}


def search_candidates(args: argparse.Namespace) -> dict[str, Any]:
    _, payload = load_candidates(args.library.resolve())
    query = args.query.strip().lower()
    terms = [item for item in query.replace("，", " ").replace(",", " ").split() if item]
    results = []
    for candidate in payload["candidates"]:
        if args.role and candidate.get("role") != args.role:
            continue
        if args.rights_status and candidate.get("rights_status") != args.rights_status:
            continue
        haystack = " ".join([
            str(candidate.get("title", "")), str(candidate.get("query", "")),
            " ".join(candidate.get("tags", [])), str(candidate.get("creator", "")),
        ]).lower()
        if query and query not in haystack and not all(term in haystack for term in terms):
            continue
        results.append(candidate)
    return {"ok": True, "count": len(results), "results": results[:args.limit]}


def search_assets(args: argparse.Namespace) -> dict[str, Any]:
    _, manifest = load_manifest(args.library.resolve())
    query = args.query.strip().lower()
    query_terms = [item for item in query.replace("，", " ").replace(",", " ").split() if item]
    results = []
    for asset in manifest["assets"]:
        if not args.include_quarantine and asset.get("status") != "ready":
            continue
        if args.role and asset.get("role") != args.role:
            continue
        haystack = " ".join([
            str(asset.get("title", "")), str(asset.get("query", "")),
            " ".join(asset.get("tags", [])), str(asset.get("role", "")),
        ]).lower()
        if query and query not in haystack and not all(term in haystack for term in query_terms):
            continue
        score = 0
        if query and query in str(asset.get("title", "")).lower():
            score += 4
        if query and query in str(asset.get("query", "")).lower():
            score += 3
        score += sum(1 for term in query_terms if term in haystack)
        results.append({"score": score, **asset})
    results.sort(key=lambda item: (-item["score"], item.get("asset_id", "")))
    return {"ok": True, "count": len(results), "results": results[:args.limit]}


def verify_library(root: Path) -> dict[str, Any]:
    _, manifest = load_manifest(root.resolve())
    _, candidates_payload = load_candidates(root.resolve())
    errors: list[str] = []
    warnings: list[str] = []
    seen_ids: set[str] = set()
    seen_hashes: set[str] = set()
    for index, asset in enumerate(manifest["assets"]):
        label = str(asset.get("asset_id") or f"assets[{index}]")
        asset_id = asset.get("asset_id")
        digest = asset.get("sha256")
        if not isinstance(asset_id, str) or not asset_id:
            errors.append(f"{label}: missing asset_id")
        elif asset_id in seen_ids:
            errors.append(f"{label}: duplicate asset_id")
        else:
            seen_ids.add(asset_id)
        if not isinstance(digest, str) or len(digest) != 64:
            errors.append(f"{label}: invalid sha256")
            continue
        if digest in seen_hashes:
            errors.append(f"{label}: duplicate sha256")
        seen_hashes.add(digest)
        path = Path(str(asset.get("local_path", "")))
        if not path.is_absolute() or not path.is_file():
            errors.append(f"{label}: local file missing: {path}")
            continue
        if sha256_file(path) != digest:
            errors.append(f"{label}: file hash mismatch")
        if asset.get("source_site") in {"ga.nasuyun.com", "www.ga.nasuyun.com"} and asset.get("evidence_level") != "D":
            errors.append(f"{label}: GA asset is not evidence level D")
        if asset.get("status") == "ready" and asset.get("license_status") not in {"verified_asset_license", "verified_site_terms"}:
            errors.append(f"{label}: ready asset lacks verified license status")
        if asset.get("source_site") in X_SITES and asset.get("status") == "ready" and asset.get("license_status") != "verified_asset_license":
            errors.append(f"{label}: ready X asset lacks asset-level authorization")
        if asset.get("status") == "quarantined":
            warnings.append(f"{label}: quarantined and unavailable to generation jobs")
        if asset.get("role") not in ROLES:
            errors.append(f"{label}: invalid role")
    seen_candidates: set[str] = set()
    for index, candidate in enumerate(candidates_payload["candidates"]):
        label = str(candidate.get("candidate_id") or f"candidates[{index}]")
        if label in seen_candidates:
            errors.append(f"{label}: duplicate candidate_id")
        seen_candidates.add(label)
        if candidate.get("role") not in ROLES:
            errors.append(f"{label}: invalid candidate role")
        if candidate.get("evidence_level") != "D":
            errors.append(f"{label}: candidate must be evidence level D")
        if candidate.get("rights_status") not in RIGHTS_STATUSES:
            errors.append(f"{label}: invalid rights_status")
        parsed = urlparse(str(candidate.get("source_url", "")))
        if parsed.scheme != "https" or not parsed.netloc:
            errors.append(f"{label}: invalid source_url")
        if parsed.netloc.lower() in X_SITES and ("/status/" not in parsed.path or not candidate.get("creator")):
            errors.append(f"{label}: X candidate lacks exact post URL or creator")
    return {
        "ok": not errors,
        "assets": len(manifest["assets"]),
        "candidates": len(candidates_payload["candidates"]),
        "errors": errors,
        "warnings": warnings,
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    init = sub.add_parser("init")
    init.add_argument("--library", required=True, type=Path)

    register = sub.add_parser("register")
    register.add_argument("--library", required=True, type=Path)
    register.add_argument("--file", required=True, type=Path)
    register.add_argument("--title", required=True)
    register.add_argument("--query", required=True)
    register.add_argument("--source-url", required=True)
    register.add_argument("--creator")
    register.add_argument("--published-at")
    register.add_argument("--role", required=True, choices=sorted(ROLES))
    register.add_argument("--tags", default="")
    register.add_argument("--evidence-level", default="D", choices=["A", "B", "C", "D"])
    register.add_argument("--license-status", default="unverified", choices=sorted(LICENSE_STATUSES))
    register.add_argument("--license-url")
    register.add_argument("--license-note", default="")
    register.add_argument("--risk-note", default="")
    register.add_argument("--project-scope", default="unbound")
    register.add_argument("--retrieved-at")

    search = sub.add_parser("search")
    search.add_argument("--library", required=True, type=Path)
    search.add_argument("--query", default="")
    search.add_argument("--role", choices=sorted(ROLES))
    search.add_argument("--include-quarantine", action="store_true")
    search.add_argument("--limit", type=int, default=20)

    candidate = sub.add_parser("record-candidate")
    candidate.add_argument("--library", required=True, type=Path)
    candidate.add_argument("--title", required=True)
    candidate.add_argument("--query", required=True)
    candidate.add_argument("--source-url", required=True)
    candidate.add_argument("--creator")
    candidate.add_argument("--published-at")
    candidate.add_argument("--role", required=True, choices=sorted(ROLES))
    candidate.add_argument("--tags", default="")
    candidate.add_argument("--rights-status", default="unverified", choices=sorted(RIGHTS_STATUSES))
    candidate.add_argument("--rights-note", default="")
    candidate.add_argument("--project-scope", default="unbound")

    candidate_search = sub.add_parser("search-candidates")
    candidate_search.add_argument("--library", required=True, type=Path)
    candidate_search.add_argument("--query", default="")
    candidate_search.add_argument("--role", choices=sorted(ROLES))
    candidate_search.add_argument("--rights-status", choices=sorted(RIGHTS_STATUSES))
    candidate_search.add_argument("--limit", type=int, default=20)

    verify = sub.add_parser("verify")
    verify.add_argument("--library", required=True, type=Path)
    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    try:
        if args.command == "init":
            paths = init_library(args.library.resolve())
            payload: Any = {"ok": True, "library": str(paths["root"]), "manifest": str(paths["manifest"])}
        elif args.command == "register":
            payload = register_asset(args)
        elif args.command == "search":
            payload = search_assets(args)
        elif args.command == "record-candidate":
            payload = record_candidate(args)
        elif args.command == "search-candidates":
            payload = search_candidates(args)
        else:
            payload = verify_library(args.library)
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0 if payload.get("ok") else 1
    except (OSError, ValueError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
