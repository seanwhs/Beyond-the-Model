#!/usr/bin/env python3
"""Generate explicit TOC entries for build_books.js output.

Extracts per-page text from the rendered PDF (via pdftotext), finds the page
of every H1/H2 heading, converts to the body's Arabic numbering (front matter
stays Roman), and prints a JSON array for add_toc_placeholders.py --entries.

Usage:  python3 tools/gen_toc_entries.py books/main-book.pdf books/src/main <order.json> > entries.json
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"]


def pdf_pages(pdf: Path) -> list[str]:
    out = subprocess.run(["pdfinfo", str(pdf)], capture_output=True, text=True).stdout
    n = int(re.search(r"Pages:\s+(\d+)", out).group(1))
    pages = []
    for i in range(1, n + 1):
        text = subprocess.run(
            ["pdftotext", "-f", str(i), "-l", str(i), "-layout", str(pdf), "-"],
            capture_output=True, text=True,
        ).stdout
        pages.append(re.sub(r"\s+", " ", text))
    return pages


def headings_from_src(src_dir: Path, order: list[str]) -> list[dict]:
    entries = []
    for fname in order:
        for line in (src_dir / fname).read_text(encoding="utf-8").splitlines():
            m = re.match(r"^(#{1,2})\s+(.*)$", line)
            if m:
                entries.append({"level": len(m.group(1)), "text": m.group(2).strip()})
    return entries


def main() -> None:
    pdf = Path(sys.argv[1])
    src_dir = Path(sys.argv[2])
    order = json.loads(Path(sys.argv[3]).read_text())
    # Body-start marker: two substrings that appear on the first body page
    # (outside the TOC listing).
    needle_a, needle_b = (sys.argv[4], sys.argv[5]) if len(sys.argv) > 5 else ("Chapter 1", "The Demo-to-Production Chasm")
    pages = pdf_pages(pdf)
    joined = pages
    heads = headings_from_src(src_dir, order)

    body_start = None
    for idx, text in enumerate(joined):
        if needle_a in text and needle_b in text and "Table of Contents" not in text and "..." not in text:
            body_start = idx + 1  # 1-based pdf page
            break
    if body_start is None:
        raise SystemExit(f"could not locate body start page (needles: {needle_a} / {needle_b})")

    result = []
    search_from = 1
    for h in heads:
        needle = re.sub(r"\s+", " ", h["text"])
        page = None
        for idx in range(search_from - 1, len(joined)):
            if needle in joined[idx] and "..." not in joined[idx][: joined[idx].find(needle)]:
                page = idx + 1
                break
        if page is None:
            page = search_from
        search_from = max(page, search_from)
        if page >= body_start:
            display = str(page - body_start + 1)
        else:
            display = ROMAN[page - 2] if page >= 2 else "I"
        result.append({"level": h["level"], "text": h["text"], "page": display})

    print(json.dumps(result))


if __name__ == "__main__":
    main()
