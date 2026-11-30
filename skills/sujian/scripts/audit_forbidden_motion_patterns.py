#!/usr/bin/env python3
"""Fail when a HyperFrames preview contains banned radial metric motifs."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path


FORBIDDEN = {
    "RADIAL_STAGE": re.compile(r'class="stage (?:orbit|network)-stage"'),
    "CENTER_CIRCLE_NODE": re.compile(r'class="center-node(?:\s|\")'),
}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    findings = []
    for path in sorted((args.project / "compositions").glob("*.html")):
        text = path.read_text(encoding="utf-8")
        for code, pattern in FORBIDDEN.items():
            if pattern.search(text):
                findings.append({"shotId": path.stem, "code": code})
        if 'class="connection-svg"' in text and text.count("<line") >= 6:
            findings.append({"shotId": path.stem, "code": "SIX_RADIAL_CONNECTORS"})

    receipt = {
        "schemaVersion": "1.0.0",
        "kind": "forbidden-motion-pattern-audit",
        "project": str(args.project),
        "forbiddenPattern": "CENTER_NEON_RING_SIX_RADIAL_CONNECTORS_SIX_METRIC_BOXES",
        "ok": not findings,
        "candidate_status": "ACCEPTED" if not findings else "REJECTED_FROM_PRODUCTION_TEST",
        "findings": findings,
    }
    rendered = json.dumps(receipt, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
    print(rendered, end="")
    return 0 if receipt["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
