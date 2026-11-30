#!/usr/bin/env python3
"""Environment and package self-check for the sujian skill.

Reports exact missing items. It never installs packages and never downloads a browser.
Exit code 0 only when every required dependency is present and every bundled authority passes.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_ROOT = Path(os.environ.get("CLAUDE_PLUGIN_ROOT") or ROOT.parents[1])

MIN_PYTHON = (3, 9)
MIN_NODE = 18
HYPERFRAMES_PINNED = "0.7.107"


def run(cmd: list[str], timeout: int = 120) -> tuple[int, str]:
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, cwd=str(ROOT))
        return r.returncode, (r.stdout + r.stderr).strip()
    except (OSError, subprocess.TimeoutExpired) as exc:
        return 1, str(exc)


def first_line(text: str) -> str:
    return text.splitlines()[0] if text else ""


def find_hyperframes() -> str | None:
    """Look for an already installed CLI only (PATH or local node_modules). Never uses npx."""
    hit = shutil.which("hyperframes")
    if hit:
        return hit
    for base in (Path.cwd(), PLUGIN_ROOT, ROOT):
        candidate = base / "node_modules" / ".bin" / "hyperframes"
        if candidate.is_file():
            return str(candidate)
    return None


def find_browser() -> str | None:
    for var in ("HYPERFRAMES_BROWSER_PATH", "PUPPETEER_EXECUTABLE_PATH", "CHROME_PATH"):
        value = os.environ.get(var)
        if value and Path(value).exists():
            return f"{var}={value}"
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"):
        hit = shutil.which(name)
        if hit:
            return hit
    for path in (
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    ):
        if Path(path).exists():
            return path
    cache = Path.home() / ".cache" / "puppeteer"
    if cache.is_dir() and any(cache.iterdir()):
        return str(cache)
    return None


def check_dependencies() -> tuple[dict, list[str], list[str]]:
    deps: dict[str, dict] = {}
    missing: list[str] = []
    warnings: list[str] = []

    py = sys.version_info
    deps["python3"] = {"found": sys.executable, "version": f"{py.major}.{py.minor}.{py.micro}", "required": ">=3.9"}
    if (py.major, py.minor) < MIN_PYTHON:
        missing.append(f"python3>=3.9 (found {py.major}.{py.minor})")

    node = shutil.which("node")
    if node:
        _, out = run([node, "--version"])
        m = re.match(r"v(\d+)", out)
        deps["node"] = {"found": node, "version": out, "required": ">=18 (20 LTS recommended)"}
        if not m or int(m.group(1)) < MIN_NODE:
            missing.append(f"node>=18 (found {out or 'unknown'})")
    else:
        deps["node"] = {"found": None, "required": ">=18 (20 LTS recommended)"}
        missing.append("node>=18: install Node.js LTS from https://nodejs.org/")

    npm = shutil.which("npm")
    deps["npm"] = {"found": npm, "version": run([npm, "--version"])[1] if npm else None, "required": ">=9"}
    if not npm:
        missing.append("npm (ships with Node.js)")

    for tool in ("ffmpeg", "ffprobe"):
        path = shutil.which(tool)
        deps[tool] = {"found": path, "version": first_line(run([path, "-version"])[1]) if path else None,
                      "required": ">=6.0 with libx264 and aac"}
        if not path:
            missing.append(f"{tool}: install FFmpeg >=6 (macOS: brew install ffmpeg; Debian/Ubuntu: apt install ffmpeg)")

    hf = find_hyperframes()
    deps["hyperframes"] = {"found": hf, "version": first_line(run([hf, "--version"])[1]) if hf else None,
                           "required": f"HyperFrames CLI {HYPERFRAMES_PINNED} (reference project pin)"}
    if not hf:
        missing.append(f"hyperframes CLI: not on PATH or in node_modules/.bin; install it in the plugin root "
                       f"(npm install hyperframes@{HYPERFRAMES_PINNED}) — doctor does not run npx or install anything")

    browser = find_browser()
    deps["headless_browser"] = {"found": browser, "required": "Chrome/Chromium usable by HyperFrames for preview/render"}
    if not browser:
        missing.append("headless browser: no Chrome/Chromium found (set PUPPETEER_EXECUTABLE_PATH or install Chrome); "
                       "doctor never downloads a browser")

    deps["network_cdn"] = {"required": "compositions load gsap@3.14.2 from cdn.jsdelivr.net at preview/render time"}
    warnings.append("GSAP 3.14.2 is loaded from cdn.jsdelivr.net by compositions; offline render needs a local copy")
    if not os.environ.get("MINIMAX_API_KEY"):
        warnings.append("MINIMAX_API_KEY not set: optional, paid generation is disabled by default")
    return deps, missing, warnings


def check_manifest() -> dict:
    path = ROOT / "package-manifest.json"
    if not path.is_file():
        return {"ok": False, "error": "package-manifest.json missing"}
    manifest = json.loads(path.read_text(encoding="utf-8"))
    bad, missing = [], []
    for rel, expected in manifest.get("files", {}).items():
        p = ROOT / rel
        if not p.is_file():
            missing.append(rel)
        elif hashlib.sha256(p.read_bytes()).hexdigest() != expected:
            bad.append(rel)
    return {"ok": not bad and not missing, "files": len(manifest.get("files", {})),
            "missing": missing[:20], "hash_mismatch": bad[:20]}


def check_authorities(node_ok: bool) -> list[dict]:
    commands = [
        [sys.executable, str(ROOT / "scripts/validate_base_r15_authority.py")],
        [sys.executable, str(ROOT / "scripts/validate_validated_expression_recipes.py")],
    ]
    if node_ok:
        commands.append([shutil.which("node"), str(ROOT / "vendor/shotcraft-atomic-library/verify.mjs")])
    results = []
    for cmd in commands:
        code, out = run(cmd)
        results.append({"command": " ".join(Path(c).name if i else Path(c).name for i, c in enumerate(cmd)),
                        "ok": code == 0, "output": out[-1500:]})
    fonts = ROOT / "assets/base-r15-reference-source/fonts"
    for name in ("SourceHanSansCN-Heavy.otf", "SourceHanSansCN-Regular.otf", "LICENSE-SourceHanSans.txt"):
        results.append({"command": f"font:{name}", "ok": (fonts / name).is_file(), "output": ""})
    return results


def main() -> int:
    deps, missing, warnings = check_dependencies()
    authorities = check_authorities(bool(deps.get("node", {}).get("found")))
    manifest = check_manifest()
    package_ok = all(item["ok"] for item in authorities) and manifest["ok"]
    status = "READY_FOR_PROJECT_CHECKS" if not missing and package_ok else (
        "PACKAGE_INTEGRITY_FAILED" if not package_ok else "DEPENDENCIES_REQUIRED")
    print(json.dumps({
        "skill": "sujian",
        "status": status,
        "missing": missing,
        "warnings": warnings,
        "dependencies": deps,
        "package_manifest": manifest,
        "authorities": authorities,
        "note": "本检查不替代浏览器渲染/试听验收；不安装、不下载任何依赖。",
    }, ensure_ascii=False, indent=2))
    return 0 if status == "READY_FOR_PROJECT_CHECKS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
