#!/usr/bin/env python3
"""Produce the print-ready PDF variant of a book.

The deliverable .docx keeps a live, updatable TOC field (correct in Word).
LibreOffice, however, renders the field's instruction region as a stray line.
This script clones the docx, swaps the TOC field for static dot-leader
entries (exact page numbers from gen_toc_entries.py), drops the field-refresh
hint, and converts to PDF.

Usage: python3 tools/make_print_pdf.py books/main-book.docx /tmp/toc_main.json books/main-book.pdf
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

STATIC_PARA = (
    '<w:p><w:pPr>'
    '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="8788"/></w:tabs>'
    '<w:spacing w:after="30" w:line="240" w:lineRule="atLeast"/>'
    '{indent}'
    '</w:pPr>'
    '<w:r><w:rPr>{rpr}</w:rPr><w:t xml:space="preserve">{text}</w:t></w:r>'
    '<w:r><w:rPr>{rpr}</w:rPr><w:tab/></w:r>'
    '<w:r><w:rPr>{rpr}</w:rPr><w:t>{page}</w:t></w:r>'
    '</w:p>'
)


def esc(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def build_static(entries: list[dict]) -> str:
    out = []
    for e in entries:
        if e["level"] == 1:
            rpr = '<w:b/><w:sz w:val="21"/><w:szCs w:val="21"/><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>'
            indent = ""
        else:
            rpr = '<w:sz w:val="19"/><w:szCs w:val="19"/><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'
            indent = '<w:ind w:left="360"/>'
        out.append(STATIC_PARA.format(rpr=rpr, indent=indent, text=esc(e["text"]), page=esc(str(e["page"]))))
    return "".join(out)


def main() -> None:
    src = Path(sys.argv[1])
    entries = json.loads(Path(sys.argv[2]).read_text())
    out_pdf = Path(sys.argv[3])

    work = Path(tempfile.mkdtemp(prefix="printpdf-"))
    docx = work / "print.docx"
    shutil.copy(src, docx)

    with zipfile.ZipFile(docx) as z:
        names = z.namelist()
        data = {n: z.read(n) for n in names}

    xml = data["word/document.xml"].decode("utf-8")

    # 1 · locate the TOC field: begin fldChar before the TOC instrText, end after
    instr = xml.find(">TOC \\h")
    if instr == -1:
        raise SystemExit("TOC field not found")
    begin = xml.rfind("<w:p ", 0, instr)
    if begin == -1:
        begin = xml.rfind("<w:p>", 0, instr)
    end_marker = xml.find('fldCharType="end"', instr)
    end = xml.find("</w:p>", end_marker) + len("</w:p>")

    static_xml = build_static(entries)
    xml = xml[:begin] + static_xml + xml[end:]

    # 2 · drop the field-refresh hint paragraph (meaningless in print)
    hint = xml.find("Update Field")
    if hint != -1:
        p_start = xml.rfind("<w:p ", 0, hint)
        alt = xml.rfind("<w:p>", 0, hint)
        p_start = max(p_start, alt)
        p_end = xml.find("</w:p>", hint) + len("</w:p>")
        xml = xml[:p_start] + xml[p_end:]

    data["word/document.xml"] = xml.encode("utf-8")

    with zipfile.ZipFile(docx, "w", zipfile.ZIP_DEFLATED) as z:
        for n in names:
            z.writestr(n, data[n])

    subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", str(work), str(docx)], check=True, capture_output=True)
    produced = work / "print.pdf"
    shutil.move(produced, out_pdf)
    shutil.rmtree(work, ignore_errors=True)
    print(f"wrote {out_pdf}")


if __name__ == "__main__":
    main()
