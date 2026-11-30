#!/usr/bin/env python3
"""Bundled gated adapter for MiniMax Hailuo 2.3 generation jobs.

The adapter deliberately refuses raw prompts. It only consumes a job from the
direct-video-packaging generation manifest, which is produced after approval.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


DEFAULT_BASE_URL = "https://api.minimaxi.com"
DEFAULT_MODEL = "MiniMax-Hailuo-2.3"
ALLOWED_MODELS = {"MiniMax-Hailuo-2.3", "MiniMax-Hailuo-02"}
TERMINAL_STATES = {"Success", "Fail"}


class AdapterError(RuntimeError):
    pass


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def read_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise AdapterError(f"file not found: {path}") from None
    except json.JSONDecodeError as exc:
        raise AdapterError(f"invalid JSON in {path}: {exc}") from None
    if not isinstance(value, dict):
        raise AdapterError(f"JSON root must be an object: {path}")
    return value


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def atomic_json(path: Path, value: dict[str, Any]) -> None:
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


def load_job(manifest_path: Path, job_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    manifest = read_json(manifest_path)
    if manifest.get("scope") not in {"preview", "final"}:
        raise AdapterError("manifest scope must be preview or final")
    if not manifest.get("review_sheet_version") or not manifest.get("approval_sha256"):
        raise AdapterError("manifest lacks review/approval provenance")
    jobs = manifest.get("jobs")
    if not isinstance(jobs, list):
        raise AdapterError("manifest jobs must be an array")
    matches = [job for job in jobs if isinstance(job, dict) and job.get("job_id") == job_id]
    if len(matches) != 1:
        raise AdapterError(f"expected exactly one matching job_id, found {len(matches)}")
    job = matches[0]
    if not job.get("adapter_required") or "h3_plate" not in job.get("stages", []):
        raise AdapterError("job is not authorized for an H3 plate")
    if job.get("status") != "ready_for_adapter_discovery":
        raise AdapterError(f"job status is not adapter-ready: {job.get('status')!r}")
    prompt = job.get("h3_prompt")
    if not isinstance(prompt, str) or not prompt.strip() or prompt.strip().upper() == "N/A":
        raise AdapterError("job has no usable H3 prompt")
    observed = hashlib.sha256(prompt.encode("utf-8")).hexdigest()
    if observed != job.get("h3_prompt_sha256"):
        raise AdapterError("H3 prompt hash mismatch")
    return manifest, job


def validate_parameters(model: str, duration: int, resolution: str) -> None:
    if model not in ALLOWED_MODELS:
        raise AdapterError(f"unsupported model: {model}")
    allowed = {(6, "768P"), (10, "768P"), (6, "1080P")}
    if (duration, resolution) not in allowed:
        raise AdapterError("Hailuo 2.3/02 supports 6s 768P, 10s 768P, or 6s 1080P")


def api_json(method: str, base_url: str, path: str, token: str, *, query: dict[str, str] | None = None,
             payload: dict[str, Any] | None = None, timeout: int = 30) -> dict[str, Any]:
    url = base_url.rstrip("/") + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        url,
        data=body,
        method=method,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:1000]
        raise AdapterError(f"MiniMax HTTP {exc.code}: {detail}") from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise AdapterError(f"MiniMax request failed: {exc}") from None
    if not isinstance(result, dict):
        raise AdapterError("MiniMax returned a non-object response")
    base_resp = result.get("base_resp", {})
    if isinstance(base_resp, dict) and base_resp.get("status_code") not in {None, 0}:
        raise AdapterError(f"MiniMax API error: {base_resp.get('status_code')} {base_resp.get('status_msg', '')}")
    return result


def require_token() -> str:
    token = os.environ.get("MINIMAX_API_KEY", "")
    if not token:
        raise AdapterError("MINIMAX_API_KEY is not injected into this process")
    return token


def new_attempt(root: Path, job_id: str) -> Path:
    safe_job_id = "".join(char if char.isalnum() or char in "-_." else "_" for char in job_id)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
    path = root / safe_job_id / f"attempt-{stamp}"
    path.mkdir(parents=True, exist_ok=False)
    return path


def command_validate(args: argparse.Namespace) -> dict[str, Any]:
    manifest, job = load_job(args.manifest, args.job_id)
    validate_parameters(args.model, args.duration, args.resolution)
    return {
        "ok": True,
        "network_called": False,
        "job_id": job["job_id"],
        "shot_id": job.get("shot_id"),
        "scope": manifest["scope"],
        "review_sheet_version": manifest["review_sheet_version"],
        "model": args.model,
        "duration": args.duration,
        "resolution": args.resolution,
        "credential_injected": bool(os.environ.get("MINIMAX_API_KEY")),
    }


def command_submit(args: argparse.Namespace) -> dict[str, Any]:
    manifest, job = load_job(args.manifest, args.job_id)
    validate_parameters(args.model, args.duration, args.resolution)
    if not args.execute:
        raise AdapterError("submission requires explicit --execute")
    token = require_token()
    attempt = new_attempt(args.attempts_root, args.job_id)
    request_payload = {
        "model": args.model,
        "prompt": job["h3_prompt"],
        "prompt_optimizer": False,
        "duration": args.duration,
        "resolution": args.resolution,
    }
    receipt = {
        "adapter": "minimax-h3-local",
        "adapter_version": "0.1.0",
        "created_at": utc_now(),
        "manifest_path": str(args.manifest.resolve()),
        "manifest_sha256": sha256_file(args.manifest),
        "review_sheet_version": manifest["review_sheet_version"],
        "approval_sha256": manifest["approval_sha256"],
        "scope": manifest["scope"],
        "job_id": job["job_id"],
        "shot_id": job.get("shot_id"),
        "prompt_sha256": job["h3_prompt_sha256"],
        "request": {key: value for key, value in request_payload.items() if key != "prompt"},
        "status": "submitting",
    }
    receipt_path = attempt / "receipt.json"
    atomic_json(receipt_path, receipt)
    try:
        response = api_json("POST", args.base_url, "/v1/video_generation", token, payload=request_payload)
        task_id = response.get("task_id")
        if not isinstance(task_id, str) or not task_id:
            raise AdapterError("MiniMax response did not include task_id")
        receipt.update({"status": "submitted", "submitted_at": utc_now(), "task_id": task_id})
        atomic_json(receipt_path, receipt)
    except Exception as exc:
        receipt.update({"status": "submission_failed", "failed_at": utc_now(), "error": str(exc)})
        atomic_json(receipt_path, receipt)
        raise
    return {"ok": True, "attempt_dir": str(attempt), "receipt": str(receipt_path), "task_id": task_id}


def command_status(args: argparse.Namespace) -> dict[str, Any]:
    receipt = read_json(args.receipt)
    task_id = receipt.get("task_id")
    if not isinstance(task_id, str) or not task_id:
        raise AdapterError("receipt has no task_id")
    response = api_json(
        "GET", args.base_url, "/v1/query/video_generation", require_token(), query={"task_id": task_id}
    )
    status = response.get("status")
    receipt.update({"status": status, "last_checked_at": utc_now()})
    if response.get("file_id"):
        receipt["file_id"] = str(response["file_id"])
    if response.get("video_width"):
        receipt["video_width"] = response["video_width"]
    if response.get("video_height"):
        receipt["video_height"] = response["video_height"]
    atomic_json(args.receipt, receipt)
    return {"ok": True, "status": status, "terminal": status in TERMINAL_STATES, "receipt": str(args.receipt)}


def command_download(args: argparse.Namespace) -> dict[str, Any]:
    receipt = read_json(args.receipt)
    if receipt.get("status") != "Success" or not receipt.get("file_id"):
        raise AdapterError("receipt is not a successful task with file_id")
    if args.output.exists():
        raise AdapterError(f"output already exists: {args.output}")
    token = require_token()
    metadata = api_json(
        "GET", args.base_url, "/v1/files/retrieve", token, query={"file_id": str(receipt["file_id"])}
    )
    file_info = metadata.get("file")
    download_url = file_info.get("download_url") if isinstance(file_info, dict) else None
    if not isinstance(download_url, str) or not download_url.startswith(("https://", "http://")):
        raise AdapterError("file response has no valid download_url")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_name(f".{args.output.name}.part")
    try:
        with urllib.request.urlopen(download_url, timeout=args.timeout) as response, temporary.open("wb") as handle:
            while chunk := response.read(1024 * 1024):
                handle.write(chunk)
        os.replace(temporary, args.output)
    except Exception:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass
        raise
    receipt.update({
        "status": "downloaded",
        "downloaded_at": utc_now(),
        "output_path": str(args.output.resolve()),
        "output_sha256": sha256_file(args.output),
        "output_bytes": args.output.stat().st_size,
    })
    atomic_json(args.receipt, receipt)
    return {"ok": True, "output": str(args.output), "sha256": receipt["output_sha256"]}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    subparsers = parser.add_subparsers(dest="command", required=True)

    def add_job_options(command: argparse.ArgumentParser) -> None:
        command.add_argument("--manifest", required=True, type=Path)
        command.add_argument("--job-id", required=True)
        command.add_argument("--model", default=DEFAULT_MODEL)
        command.add_argument("--duration", type=int, default=6)
        command.add_argument("--resolution", default="1080P")

    validate = subparsers.add_parser("validate", help="offline gate and parameter validation")
    add_job_options(validate)
    validate.set_defaults(handler=command_validate)

    submit = subparsers.add_parser("submit", help="submit one approved H3 plate")
    add_job_options(submit)
    submit.add_argument("--attempts-root", required=True, type=Path)
    submit.add_argument("--execute", action="store_true")
    submit.set_defaults(handler=command_submit)

    status = subparsers.add_parser("status", help="query a submitted attempt once")
    status.add_argument("--receipt", required=True, type=Path)
    status.set_defaults(handler=command_status)

    download = subparsers.add_parser("download", help="download a successful attempt")
    download.add_argument("--receipt", required=True, type=Path)
    download.add_argument("--output", required=True, type=Path)
    download.add_argument("--timeout", type=int, default=120)
    download.set_defaults(handler=command_download)
    return parser


def main() -> int:
    args = build_parser().parse_args()
    try:
        result = args.handler(args)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (AdapterError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
