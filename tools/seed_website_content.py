#!/usr/bin/env python3
"""Seed the website's public/content directory from the book & tutorial sources.

Single-source-of-truth pipeline: the SAME markdown that builds the printed
books renders online. Copies sources, assets, PDFs, and comics, then writes
manifest.json with titles, descriptions, reading times, and part numbers.

Run from the repository root:  python3 tools/seed_website_content.py
"""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "website" / "public" / "content"

BOOK_SLUGS = {
    "00-front.md": ("about-this-draft-edition", None),
    "01-chasm.md": ("ch01-the-demo-to-production-chasm", "Chapter 1 — The Demo-to-Production Chasm"),
    "02-stack.md": ("ch02-the-five-layer-enterprise-ai-stack", "Chapter 2 — The Five-Layer Enterprise AI Stack"),
    "03-boundaries.md": ("ch03-deterministic-boundaries", "Chapter 3 — Deterministic Boundaries: The Model as Proposal Engine"),
    "04-gateway.md": ("ch04-the-ai-gateway", "Chapter 4 — The AI Gateway: Routing, Caching, and Resilience"),
    "05-context.md": ("ch05-data-and-context-engineering", "Chapter 5 — Data and Context Engineering"),
    "06-guardrails.md": ("ch06-guardrails", "Chapter 6 — Guardrails: Defense in Depth at Runtime"),
    "07-identity.md": ("ch07-identity-and-least-privilege", "Chapter 7 — Identity and Least Privilege"),
    "08-evals.md": ("ch08-eval-driven-development", "Chapter 8 — Eval-Driven Development"),
    "09-evidence.md": ("ch09-observability-and-evidence", "Chapter 9 — Observability and Evidence"),
    "10-operating.md": ("ch10-the-operating-model", "Chapter 10 — The Operating Model"),
    "90-back.md": ("appendices-and-glossary", "Appendices: The Leader's Diagnostic, Glossary, Where to Go Next"),
}

WB_SLUGS = {
    "00-front.md": ("about-this-workbook", "About This Workbook"),
    "01-labs.md": ("labs", "Labs 1–10, Debugging Challenges, Worksheet & Rubric"),
    "90-answer-keys.md": ("answer-keys", "Complete Answer Keys"),
}


def first_paragraph(md: str) -> str:
    for block in md.split("\n\n"):
        text = block.strip()
        if not text or text.startswith("#") or text.startswith("![") or text.startswith(":::"):
            continue
        return re.sub(r"\s+", " ", re.sub(r"[#*`>\[\]]", "", text))[:220].strip() + "…"
    return ""


def minutes(md: str) -> int:
    words = len(re.sub(r"```[\s\S]*?```", " ", md).split())
    return max(3, round(words / 210))


def title_of(md: str, fallback: str) -> str:
    for line in md.splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return fallback


def status_of(md: str) -> str | None:
    m = re.search(r"\*\*Status:\*\*\s*([^|\n]+)\|\s*([^|\n]+)\|\s*([^\n]*)", md)
    return f"{m.group(1).strip()} | {m.group(2).strip()} | {m.group(3).strip()}" if m else None


def copy_tree(src: Path, dst: Path) -> None:
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)


def main() -> None:
    if WEB.exists():
        shutil.rmtree(WEB)
    for sub in ("books", "workbook", "tutorials", "downloads", "comics", "books/assets"):
        (WEB / sub).mkdir(parents=True, exist_ok=True)

    # 1 · markdown sources
    book_items, wb_items, tut_items = [], [], []
    for fname, (slug, title_hint) in BOOK_SLUGS.items():
        src = ROOT / "books" / "src" / "main" / fname
        dst = WEB / "books" / fname
        shutil.copy(src, dst)
        md = src.read_text(encoding="utf-8")
        book_items.append({
            "slug": slug,
            "title": title_of(md, title_hint or slug),
            "file": f"content/books/{fname}",
            "description": first_paragraph(md),
            "minutes": minutes(md),
        })

    for fname, (slug, title_hint) in WB_SLUGS.items():
        src = ROOT / "books" / "src" / "workbook" / fname
        dst = WEB / "workbook" / fname
        shutil.copy(src, dst)
        md = src.read_text(encoding="utf-8")
        wb_items.append({
            "slug": slug,
            "title": title_hint or title_of(md, slug),
            "file": f"content/workbook/{fname}",
            "description": first_paragraph(md),
            "minutes": minutes(md),
        })

    for src in sorted((ROOT / "tutorials").glob("part-*.md")):
        dst = WEB / "tutorials" / src.name
        shutil.copy(src, dst)
        md = src.read_text(encoding="utf-8")
        part = int(re.search(r"part-(\d+)", src.name).group(1))
        tut_items.append({
            "slug": src.stem,
            "title": title_of(md, src.stem),
            "file": f"content/tutorials/{src.name}",
            "description": first_paragraph(md),
            "minutes": minutes(md),
            "part": part,
            "status": status_of(md),
        })

    # 2 · assets: book figures render inside chapters and power the comics gallery
    copy_tree(ROOT / "books" / "assets", WEB / "books" / "assets")
    comics = [
        ("Demo Dan vs Production Pat", "Chapter 1", "c01-dan-pat.png"),
        ("The TCO Bucket", "Chapter 1", "c02-leaky-bucket.png"),
        ("The Eager Intern and the Broker", "Chapter 3", "c03-intern.png"),
        ("Guardrails: The Bouncer", "Chapter 6", "c04-bouncer.png"),
        ("OBO Tokens: The Wristband", "Chapter 7", "c05-wristband.png"),
        ("Idempotency: The Retry That Tried Twice", "Chapter 7", "c06-double-refund.png"),
        ("The Eval Scorecard", "Chapter 8", "c07-report-card.png"),
        ("The Evidence Wax Seal", "Chapter 9", "c08-seal.png"),
        ("Autonomy Ladder", "Chapter 10", "c09-autonomy-ladder.png"),
        ("The Learning Loop", "Chapter 10", "c10-flywheel.png"),
    ]
    for title, chapter, fname in comics:
        shutil.copy(ROOT / "books" / "assets" / fname, WEB / "comics" / fname)

    # 3 · PDF downloads
    for pdf in ("main-book.pdf", "companion-workbook.pdf"):
        shutil.copy(ROOT / "books" / pdf, WEB / "downloads" / pdf)

    manifest = {
        "series": "Beyond the Model — Architecting Enterprise AI for Production, Scale, and Trust",
        "edition": "Draft Edition",
        "author": "Sean Wong",
        "book": book_items,
        "workbook": wb_items,
        "tutorials": tut_items,
        "downloads": [
            {"label": "Main Book (PDF)", "file": "content/downloads/main-book.pdf", "kind": "pdf"},
            {"label": "Companion Workbook (PDF)", "file": "content/downloads/companion-workbook.pdf", "kind": "pdf"},
        ],
        "comics": [{"title": t, "chapter": c, "file": f"content/comics/{f}"} for t, c, f in comics],
    }
    (WEB / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    counts = {k: len(v) for k, v in manifest.items() if isinstance(v, list)}
    print(f"seeded website/content: {counts}")


if __name__ == "__main__":
    main()
