#!/usr/bin/env python3
"""Audit short titles, review-overlay leakage, caption size, and B-roll source uniqueness."""

from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from html import unescape
from pathlib import Path


HEADLINE = re.compile(r'<h[1-3][^>]*class="[^"]*\bheadline\b[^"]*"[^>]*>(.*?)</h[1-3]>', re.I | re.S)
TAGS = re.compile(r"<[^>]+>")
CAPTION_INLINE_SIZE = re.compile(r'class="[^"]*\bcaption\b[^"]*"[^>]*style="[^"]*font-size\s*:\s*(\d+)px', re.I)
REVIEW_MARKERS = re.compile(
    r'<[^>]+(?:class="[^"]*(?:review-annotation|review-overlay|annotation-outline)[^"]*"|data-review-overlay(?:=|\s))[^>]*>',
    re.I,
)


def clean_text(value: str) -> str:
    return unescape(TAGS.sub("", value)).strip()


def ledger_items(value: object) -> list[dict]:
    if isinstance(value, list):
        return [item for item in value if isinstance(item, dict)]
    if isinstance(value, dict):
        for key in ("boundAssets", "items", "assets", "entries"):
            if isinstance(value.get(key), list):
                return [item for item in value[key] if isinstance(item, dict)]
    return []


def effective_rule(text: str, selector: str) -> dict[str, str]:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    values: dict[str, tuple[str, bool]] = {}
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
                values[key] = (value, important)
    return {key: value for key, (value, _) in values.items()}


def normalized(value: str) -> str:
    return re.sub(r"\s+", "", value).lower()


def rule_matches(text: str, selector: str, expected: dict[str, str]) -> bool:
    effective = effective_rule(text, selector)
    return all(normalized(effective.get(key, "")) == normalized(value) for key, value in expected.items())


def audit(project: Path, broll_ledger: Path | None = None) -> dict:
    findings: list[dict] = []
    compositions = project / "compositions"
    for path in sorted(compositions.glob("*.html")):
        text = path.read_text(encoding="utf-8")
        titles = [clean_text(value) for value in HEADLINE.findall(text)]
        if len(titles) > 1:
            findings.append({"shotId": path.stem, "code": "MULTIPLE_HEADLINES", "count": len(titles)})
        for title in titles:
            if len(title) > 8:
                findings.append({"shotId": path.stem, "code": "HEADLINE_TOO_LONG", "length": len(title), "title": title})
        if REVIEW_MARKERS.search(text):
            findings.append({"shotId": path.stem, "code": "REVIEW_OVERLAY_LEAK"})
        for size in CAPTION_INLINE_SIZE.findall(text):
            if int(size) != 46:
                findings.append({"shotId": path.stem, "code": "CAPTION_SIZE_DRIFT", "fontSize": int(size)})
        if 'class="caption"' in text and not rule_matches(text, ".caption", {
            "font-size": "46px", "line-height": "1.08", "font-weight": "900",
            "letter-spacing": "-.04em", "-webkit-text-stroke": "6px #0b0d0c",
            "text-shadow": "0 4px 0 #0b0d0c",
        }):
            findings.append({"shotId": path.stem, "code": "CAPTION_R15_STYLE_DRIFT"})
        if 'class="caption-zone"' in text and not rule_matches(text, ".caption-zone", {
            "left": "28px", "right": "28px", "bottom": "16px", "height": "96px",
        }):
            findings.append({"shotId": path.stem, "code": "CAPTION_R15_ZONE_DRIFT"})

    uniqueness = {"checked": False, "items": 0, "uniqueSourceSha256": 0}
    if broll_ledger:
        raw = json.loads(broll_ledger.read_text(encoding="utf-8"))
        items = ledger_items(raw)
        by_hash: dict[str, list[str]] = defaultdict(list)
        for index, item in enumerate(items):
            digest = item.get("sourceSha256") or item.get("source_sha256")
            identity = str(item.get("shotId") or item.get("shot_id") or item.get("key") or index)
            if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
                findings.append({"shotId": identity, "code": "MISSING_SOURCE_SHA256"})
            else:
                by_hash[digest].append(identity)
        for digest, identities in by_hash.items():
            if len(identities) > 1:
                findings.append({"code": "DUPLICATE_BROLL_SOURCE", "sourceSha256": digest, "items": identities})
        uniqueness = {"checked": True, "items": len(items), "uniqueSourceSha256": len(by_hash)}

    return {
        "schemaVersion": "1.0.0",
        "kind": "editorial-readability-and-broll-audit",
        "project": str(project.resolve()),
        "ok": not findings,
        "candidate_status": "ACCEPTED" if not findings else "REJECTED_FROM_PRODUCTION_TEST",
        "uniqueness": uniqueness,
        "findings": findings,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--broll-ledger", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    receipt = audit(args.project.resolve(), args.broll_ledger.resolve() if args.broll_ledger else None)
    rendered = json.dumps(receipt, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
    print(rendered, end="")
    return 0 if receipt["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
