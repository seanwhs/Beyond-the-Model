#!/usr/bin/env python3
"""Expand @@CODE:<repo-relative-path>@@ markers in tutorial markdown files.

Every code listing in the tutorials is generated FROM the reference
implementation in tutorials/sentinel-gateway/, so the markdown can never
drift from code that actually compiles and passes tests.

Usage (from the repository root):
    python3 tools/expand_code.py tutorials/part-01-project-setup.md
    python3 tools/expand_code.py tutorials/*.md

Idempotent: files without markers are left untouched.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
MARKER = re.compile(r"^@@CODE:([^@]+)@@$", re.MULTILINE)

EXT_LANG = {
    ".ts": "ts",
    ".js": "js",
    ".json": "json",
    ".sh": "bash",
    ".md": "markdown",
    ".yaml": "yaml",
    ".yml": "yaml",
}


def expand(path: Path) -> int:
    text = path.read_text(encoding="utf-8")
    replaced = 0

    def repl(match: re.Match[str]) -> str:
        nonlocal replaced
        rel = match.group(1).strip()
        target = (REPO_ROOT / rel).resolve()
        if not target.is_file():
            raise SystemExit(f"ERROR: marker in {path} points at missing file: {rel}")
        if REPO_ROOT not in target.parents:
            raise SystemExit(f"ERROR: refusing to read outside repo: {rel}")
        lang = EXT_LANG.get(target.suffix, "")
        replaced += 1
        return f"```{lang}\n{target.read_text(encoding='utf-8').rstrip()}\n```"

    expanded = MARKER.sub(repl, text)
    if expanded != text:
        path.write_text(expanded, encoding="utf-8")
    return replaced


def main(argv: list[str]) -> None:
    if len(argv) < 2:
        print(__doc__)
        raise SystemExit(2)
    total = 0
    for arg in argv[1:]:
        for path in Path(".").glob(arg):
            total += expand(path)
    print(f"expanded {total} code marker(s)")


if __name__ == "__main__":
    main(sys.argv)
