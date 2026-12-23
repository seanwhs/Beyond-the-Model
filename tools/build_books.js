#!/usr/bin/env node
/**
 * build_books.js — generate the two Beyond the Model books (.docx) from
 * books/src markdown sources.
 *
 * Architecture (per the docx skill):
 *   Section 1  cover   — R1 recipe, margin 0, 16838 exact wrapper, allNoBorders
 *   Section 2  front   — about + TOC, Roman page numbers (start 1)
 *   Section 3  body    — chapters, Arabic page numbers (start 1), running header
 *
 * Markdown dialect: #/##/### headings, paragraphs, - bullets, N. lists,
 * pipe tables, ``` fences, :::callout blocks, ![caption](assets/x.png),
 * **bold** / *italic* / `code`.
 *
 * Usage:  NODE_PATH=<docx install dir> node tools/build_books.js
 */
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  ImageRun, PageBreak, Header, Footer, AlignmentType, HeadingLevel,
  WidthType, BorderStyle, ShadingType, TableLayoutType, LevelFormat,
  TableOfContents, SectionType, NumberFormat, SimpleField, ExternalHyperlink,
} = require("docx");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const BOOKS = path.join(ROOT, "books");

// ── Palettes (from the design system) ─────────────────────────────────────
const PALETTES = {
  main: {
    // DM-1 Deep Cyan — AI / tech
    bg: "162235", primary: "0F2233", accent: "1B6B7A", accentBright: "37DCF2",
    cover: { titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", footerColor: "687078" },
    table: { headerBg: "1B6B7A", headerText: "FFFFFF", innerLine: "C8DDE2", surface: "EDF3F5" },
    calloutFill: "EAF3F5",
  },
  workbook: {
    // GO-1 Graphite Orange — proposals / PRDs
    bg: "1A2330", primary: "232C3A", accent: "B4653C", accentBright: "D4875A",
    cover: { titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", footerColor: "687078" },
    table: { headerBg: "B4653C", headerText: "FFFFFF", innerLine: "E4D5CB", surface: "F8F0EB" },
    calloutFill: "FBF0E8",
  },
};

const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };

const FONT_BODY = { ascii: "Times New Roman", eastAsia: "Times New Roman" };
const FONT_HEAD = { ascii: "Arial", eastAsia: "Arial" };
const FONT_CODE = { ascii: "Courier New", eastAsia: "Courier New" };

// ── Markdown parsing ──────────────────────────────────────────────────────

function parseInline(text, extra = {}) {
  // Tokenize `code`, **bold**, *italic* into TextRuns.
  const runs = [];
  const pattern = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)/g;
  let last = 0;
  let m;
  while ((m = pattern.exec(text)) !== null) {
    if (m.index > last) runs.push(new TextRun({ text: text.slice(last, m.index), font: FONT_BODY, ...extra }));
    if (m[1]) runs.push(new TextRun({ text: m[1].slice(1, -1), font: FONT_CODE, size: 22, ...extra }));
    else if (m[2]) runs.push(new TextRun({ text: m[2].slice(2, -2), bold: true, font: FONT_BODY, ...extra }));
    else runs.push(new TextRun({ text: m[3].slice(1, -1), italics: true, font: FONT_BODY, ...extra }));
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push(new TextRun({ text: text.slice(last), font: FONT_BODY, ...extra }));
  return runs.length ? runs : [new TextRun({ text: "", font: FONT_BODY, ...extra })];
}

function stripInline(text) {
  return text.replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1");
}

function pngSize(file) {
  const buf = fs.readFileSync(file);
  // IHDR: width at offset 16, height at 20 (big-endian)
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Parse a markdown file into a flat list of blocks. */
function parseMarkdown(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.startsWith("---")) { i += 1; continue; }
    if (line.startsWith("<!--")) { i += 1; continue; }
    // fenced code
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim() || "text";
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) { code.push(lines[i]); i += 1; }
      i += 1;
      blocks.push({ type: "code", lang, code });
      continue;
    }
    // callout
    if (line.startsWith(":::")) {
      const title = line.slice(3).trim();
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith(":::")) { body.push(lines[i]); i += 1; }
      i += 1;
      blocks.push({ type: "callout", title, body: body.filter((l) => l.trim()) });
      continue;
    }
    // figure
    const fig = /^!\[(.*)\]\(([^)]+)\)\s*$/.exec(line);
    if (fig) { blocks.push({ type: "figure", caption: fig[1], src: fig[2] }); i += 1; continue; }
    // headings
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { blocks.push({ type: "heading", level: h[1].length, text: h[2] }); i += 1; continue; }
    // table
    if (line.trim().startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i].trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i += 1;
      }
      blocks.push({ type: "table", rows });
      continue;
    }
    // bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*]\s+/, "")); i += 1; }
      blocks.push({ type: "bullets", items });
      continue;
    }
    // numbered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+\.\s+/, "")); i += 1; }
      blocks.push({ type: "numbered", items });
      continue;
    }
    // paragraph (merge consecutive lines)
    const para = [line.trim()];
    i += 1;
    while (
      i < lines.length && lines[i].trim() && !lines[i].startsWith("#") && !lines[i].startsWith("```") &&
      !lines[i].startsWith(":::") && !lines[i].trim().startsWith("|") && !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) && !lines[i].startsWith("![")
    ) { para.push(lines[i].trim()); i += 1; }
    blocks.push({ type: "para", text: para.join(" ") });
  }
  return blocks;
}

// ── Renderers ─────────────────────────────────────────────────────────────

let figCounter = 0;
let listCounter = 0;
const numberingConfigs = [];

function renderBlocks(blocks, P, opts = {}) {
  const out = [];
  for (const b of blocks) {
    if (b.type === "heading") {
      const text = stripInline(b.text);
      if (b.level === 1) {
        out.push(new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 480, after: 200, line: Math.ceil(18 * 23), lineRule: "atLeast" },
          children: [new TextRun({ text, bold: true, size: 36, color: P.primary, font: FONT_HEAD })],
        }));
      } else if (b.level === 2) {
        out.push(new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 320, after: 140, line: Math.ceil(15 * 23), lineRule: "atLeast" },
          children: [new TextRun({ text, bold: true, size: 30, color: P.primary, font: FONT_HEAD })],
        }));
      } else {
        out.push(new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 240, after: 100 },
          children: [new TextRun({ text, bold: true, size: 26, color: P.primary, font: FONT_HEAD })],
        }));
      }
    } else if (b.type === "para") {
      out.push(new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { line: 312, after: 140 },
        children: parseInline(b.text, { size: 24, color: "1A1A1A" }),
      }));
    } else if (b.type === "bullets") {
      for (const item of b.items) {
        out.push(new Paragraph({
          bullet: { level: 0 },
          spacing: { line: 312, after: 60 },
          children: parseInline(item, { size: 24, color: "1A1A1A" }),
        }));
      }
    } else if (b.type === "numbered") {
      listCounter += 1;
      const ref = `list-${listCounter}`;
      numberingConfigs.push({
        reference: ref,
        levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }],
      });
      for (const item of b.items) {
        out.push(new Paragraph({
          numbering: { reference: ref, level: 0 },
          spacing: { line: 312, after: 60 },
          children: parseInline(item, { size: 24, color: "1A1A1A" }),
        }));
      }
    } else if (b.type === "table") {
      out.push(renderTable(b.rows, P));
      out.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
    } else if (b.type === "code") {
      out.push(new Paragraph({
        keepNext: true,
        spacing: { before: 120, after: 20 },
        children: [new TextRun({ text: b.lang.toUpperCase(), size: 14, bold: true, color: P.accent, font: FONT_HEAD, characterSpacing: 40 })],
      }));
      b.code.forEach((codeLine, idx) => {
        out.push(new Paragraph({
          shading: { type: ShadingType.CLEAR, fill: "F4F6F8" },
          spacing: { line: 240, lineRule: "atLeast", after: idx === b.code.length - 1 ? 160 : 0 },
          indent: { left: 200, right: 200 },
          border: { left: { style: BorderStyle.SINGLE, size: 12, color: P.accentBright, space: 8 } },
          children: [new TextRun({ text: codeLine.length ? codeLine : " ", font: FONT_CODE, size: 18, color: "24313F" })],
        }));
      });
    } else if (b.type === "callout") {
      out.push(renderCallout(b.title, b.body, P));
      out.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
    } else if (b.type === "figure") {
      // figures live at books/assets/<file>; markdown references "assets/<file>"
      const file = path.join(BOOKS, b.src);
      if (!fs.existsSync(file)) { console.warn(`missing figure: ${b.src}`); continue; }
      const dims = pngSize(file);
      const displayWidth = Math.min(560, dims.width);
      const displayHeight = Math.round(displayWidth * (dims.height / dims.width));
      figCounter += 1;
      out.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        keepNext: true,
        spacing: { before: 160, after: 60 },
        children: [new ImageRun({ data: fs.readFileSync(file), transformation: { width: displayWidth, height: displayHeight }, type: "png" })],
      }));
      out.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [new TextRun({ text: `Figure ${figCounter} — ${b.caption}`, italics: true, size: 20, color: "5A6472", font: FONT_BODY })],
      }));
    }
  }
  return out;
}

function renderTable(rows, P) {
  const header = rows[0];
  const body = rows.slice(1);
  const colPct = header.map(() => Math.floor(100 / header.length));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: P.table.headerBg },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: P.table.headerBg },
      left: NB, right: NB,
      insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: P.table.innerLine },
      insideVertical: NB,
    },
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: header.map((text, idx) => new TableCell({
          children: [new Paragraph({ spacing: { line: 276 }, children: [new TextRun({ text: stripInline(text), bold: true, size: 21, color: P.table.headerText, font: FONT_HEAD })] })],
          shading: { type: ShadingType.CLEAR, fill: P.table.headerBg },
          margins: { top: 80, bottom: 80, left: 120, right: 120 },
          width: { size: colPct[idx], type: WidthType.PERCENTAGE },
        })),
      }),
      ...body.map((row, rIdx) => new TableRow({
        cantSplit: true,
        children: row.map((text, idx) => new TableCell({
          children: [new Paragraph({ spacing: { line: 276 }, children: [new TextRun({ text: stripInline(text), size: 21, color: "1A1A1A", font: FONT_BODY })] })],
          shading: rIdx % 2 === 1 ? { type: ShadingType.CLEAR, fill: P.table.surface } : undefined,
          margins: { top: 70, bottom: 70, left: 120, right: 120 },
          width: { size: colPct[idx], type: WidthType.PERCENTAGE },
        })),
      })),
    ],
  });
}

function renderCallout(title, bodyLines, P) {
  const children = [];
  if (title) children.push(new Paragraph({
    spacing: { after: 80 },
    children: [new TextRun({ text: title, bold: true, size: 22, color: P.accent, font: FONT_HEAD, characterSpacing: 30 })],
  }));
  bodyLines.forEach((line, idx) => {
    children.push(new Paragraph({
      spacing: { line: 300, after: idx === bodyLines.length - 1 ? 0 : 80 },
      children: parseInline(line, { size: 22, color: "232C3A" }),
    }));
  });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: NB, bottom: NB, right: NB,
      left: { style: BorderStyle.SINGLE, size: 24, color: P.accentBright },
      insideHorizontal: NB, insideVertical: NB,
    },
    rows: [new TableRow({
      cantSplit: true,
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, fill: P.calloutFill },
        margins: { top: 160, bottom: 160, left: 220, right: 220 },
        children,
      })],
    })],
  });
}

/** "## Key Concepts" becomes a shaded summary box. */
function renderKeyConcepts(items, P) {
  const children = [];
  items.forEach((item, idx) => {
    children.push(new Paragraph({
      bullet: { level: 0 },
      spacing: { line: 300, after: idx === items.length - 1 ? 0 : 80 },
      children: parseInline(item, { size: 22, color: "232C3A" }),
    }));
  });
  return [
    new Paragraph({
      keepNext: true,
      spacing: { before: 260, after: 100 },
      children: [new TextRun({ text: "KEY CONCEPTS", bold: true, size: 24, color: P.accent, font: FONT_HEAD, characterSpacing: 50 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 4, color: P.accent },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: P.accent },
        left: NB, right: NB, insideHorizontal: NB, insideVertical: NB,
      },
      rows: [new TableRow({
        cantSplit: true,
        children: [new TableCell({
          shading: { type: ShadingType.CLEAR, fill: P.table.surface },
          margins: { top: 160, bottom: 160, left: 220, right: 220 },
          children,
        })],
      })],
    }),
    new Paragraph({ spacing: { after: 160 }, children: [] }),
  ];
}

// ── Cover (Recipe R1, per design-system.md) ───────────────────────────────

function estimateTextWidth(text, pt) {
  let width = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    const isCJK = (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3000 && code <= 0x303f) || (code >= 0xff00 && code <= 0xffef);
    width += isCJK ? pt * 20 : pt * 11;
  }
  return width;
}

function calcTitleLayoutMixed(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  let titlePt = preferredPt;
  while (titlePt > minPt && estimateTextWidth(title, titlePt) > maxWidthTwips) titlePt -= 2;
  if (estimateTextWidth(title, titlePt) <= maxWidthTwips) return { titlePt, titleLines: [title] };
  // fall back: split on spaces into ≤3 balanced lines
  const words = title.split(" ");
  const lines = [];
  let current = "";
  for (const w of words) {
    const cand = current ? `${current} ${w}` : w;
    if (estimateTextWidth(cand, titlePt) > maxWidthTwips && current) { lines.push(current); current = w; }
    else current = cand;
  }
  if (current) lines.push(current);
  return { titlePt, titleLines: lines.slice(0, 3) };
}

function calcCoverSpacing(params) {
  const { titleLineCount = 1, titlePt = 36, hasSubtitle = false, hasEnglishLabel = false, metaLineCount = 0, fixedHeight = 800, pageHeight = 16838 } = params;
  const SAFETY = 1200;
  const usable = pageHeight - SAFETY;
  const titleHeight = titleLineCount * (titlePt * 23 + 200);
  const subtitleHeight = hasSubtitle ? (12 * 23 + 600) : 0;
  const englishHeight = hasEnglishLabel ? (9 * 23 + 600) : 0;
  const metaHeight = metaLineCount * (10 * 23 + 100);
  const implicit = 3 * 300;
  const content = titleHeight + subtitleHeight + englishHeight + metaHeight + fixedHeight + implicit;
  const remaining = Math.max(usable - content, 400);
  const FOOTER_MIN = 800;
  const rawTop = Math.floor(remaining * 0.45);
  const rawBottom = Math.floor(remaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, FOOTER_MIN);
  const topSpacing = Math.max(rawTop - Math.max(0, FOOTER_MIN - rawBottom), 400);
  return { topSpacing, bottomSpacing };
}

function buildCoverR1(config) {
  const P = config.palette;
  const padL = 1200, padR = 800;
  const availableWidth = 11906 - padL - padR - 300;
  const { titlePt, titleLines } = calcTitleLayoutMixed(config.title, availableWidth, 40, 24);
  const titleSize = titlePt * 2;
  const spacing = calcCoverSpacing({
    titleLineCount: titleLines.length, titlePt,
    hasSubtitle: !!config.subtitle, hasEnglishLabel: !!config.englishLabel,
    metaLineCount: (config.metaLines || []).length, fixedHeight: 400,
  });
  const accentLeft = { style: BorderStyle.SINGLE, size: 8, color: P.accentBright, space: 12 };
  const children = [];

  children.push(new Paragraph({ spacing: { before: spacing.topSpacing } }));

  if (config.englishLabel) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 500 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: P.accentBright, space: 8 } },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: P.accentBright, font: FONT_HEAD, characterSpacing: 40 })],
    }));
  }

  for (let i = 0; i < titleLines.length; i += 1) {
    children.push(new Paragraph({
      indent: { left: padL },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true, color: P.cover.titleColor, font: FONT_HEAD })],
    }));
  }

  if (config.subtitle) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 800, line: 340, lineRule: "atLeast" },
      children: [new TextRun({ text: config.subtitle, size: 24, color: P.cover.subtitleColor, font: FONT_BODY })],
    }));
  }

  for (const line of config.metaLines || []) {
    children.push(new Paragraph({
      indent: { left: padL + 200 }, spacing: { after: 80 },
      border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 24, color: P.cover.metaColor, font: FONT_BODY })],
    }));
  }

  children.push(new Paragraph({ spacing: { before: spacing.bottomSpacing } }));

  children.push(new Paragraph({
    indent: { left: padL, right: padR },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: P.accentBright, space: 8 } },
    spacing: { before: 200 },
    children: [
      new TextRun({ text: config.footerLeft || "", size: 16, color: P.cover.footerColor, font: FONT_HEAD }),
      new TextRun({ text: "                                        ", size: 16 }),
      new TextRun({ text: config.footerRight || "", size: 16, color: P.cover.footerColor, font: FONT_HEAD }),
    ],
  }));

  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [new TableRow({
      height: { value: 16838, rule: "exact" },
      children: [new TableCell({
        shading: { type: ShadingType.CLEAR, fill: P.bg }, borders: noBorders, verticalAlign: "top",
        children,
      })],
    })],
  })];
}

// ── Assembly ──────────────────────────────────────────────────────────────

function buildBook({ name, palette, cover, headerText, group, order, tocTitleText }) {
  // Reset per-book counters
  figCounter = 0;
  listCounter = 0;
  numberingConfigs.length = 0;
  const P = palette;

  const files = order.map((f) => path.join(BOOKS, "src", group, f));
  const frontFile = files[0];
  const bodyFiles = files.slice(1);

  const frontBlocks = parseMarkdown(frontFile);
  const bodyBlocks = bodyFiles.flatMap((f) => parseMarkdown(f));

  // Split "## Key Concepts" blocks into boxes
  const body = [];
  for (let idx = 0; idx < bodyBlocks.length; idx += 1) {
    const b = bodyBlocks[idx];
    if (b.type === "heading" && b.level === 2 && b.text === "Key Concepts") {
      const items = [];
      let j = idx + 1;
      while (j < bodyBlocks.length && bodyBlocks[j].type === "bullets") { items.push(...bodyBlocks[j].items); j += 1; }
      body.push(...renderKeyConcepts(items, P));
      idx = j - 1;
      continue;
    }
    body.push(...renderBlocks([b], P, { group }));
  }
  const front = renderBlocks(frontBlocks, P, { group });

  const tocChildren = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 480, after: 360 },
      children: [new TextRun({ text: tocTitleText, bold: true, size: 32, font: FONT_HEAD, color: P.primary })],
    }),
    new TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }),
    new Paragraph({
      spacing: { before: 200 },
      children: [new TextRun({
        text: "Note: This Table of Contents is generated via field codes. To ensure page number accuracy after editing, please right-click the TOC and select \"Update Field.\"",
        italics: true, size: 18, color: "888888", font: FONT_BODY,
      })],
    }),
  ];

  const runningHeader = new Header({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: P.accentBright, space: 6 } },
      children: [new TextRun({ text: headerText, size: 16, color: "6B7684", font: FONT_HEAD, characterSpacing: 20 })],
    })],
  });

  const footer = (roman) => new Footer({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ text: "Draft Edition · ", size: 16, color: "6B7684", font: FONT_HEAD }),
        new SimpleField(roman ? "PAGE \\* ROMAN \\* MERGEFORMAT" : "PAGE \\* arabic \\* MERGEFORMAT"),
      ],
    })],
  });

  const doc = new Document({
    creator: "Sean Wong",
    title: cover.title,
    description: headerText,
    styles: {
      default: {
        document: {
          run: { font: FONT_BODY, size: 24, color: "1A1A1A" },
          paragraph: { spacing: { line: 312 } },
        },
        heading1: { run: { font: FONT_HEAD, size: 36, bold: true, color: P.primary }, paragraph: { spacing: { before: 480, after: 200 } } },
        heading2: { run: { font: FONT_HEAD, size: 30, bold: true, color: P.primary }, paragraph: { spacing: { before: 320, after: 140 } } },
        heading3: { run: { font: FONT_HEAD, size: 26, bold: true, color: P.primary }, paragraph: { spacing: { before: 240, after: 100 } } },
      },
    },
    numbering: { config: numberingConfigs },
    sections: [
      { // cover — margin 0, no header/footer
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
        children: buildCoverR1({ ...cover, palette: P }),
      },
      { // front matter — Roman numerals
        properties: {
          type: SectionType.NEXT_PAGE,
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 },
            pageNumbers: { start: 1, formatType: NumberFormat.UPPER_ROMAN },
          },
        },
        headers: { default: runningHeader },
        footers: { default: footer(true) },
        children: [...front, ...tocChildren],
      },
      { // body — Arabic from 1
        properties: {
          type: SectionType.NEXT_PAGE,
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 },
            pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL },
          },
        },
        headers: { default: runningHeader },
        footers: { default: footer(false) },
        children: body,
      },
    ],
  });

  const outFile = path.join(BOOKS, `${name}.docx`);
  return Packer.toBuffer(doc).then((buf) => {
    fs.writeFileSync(outFile, buf);
    console.log(`wrote ${outFile} (${(buf.length / 1024).toFixed(0)} KB, ${figCounter} figures, ${numberingConfigs.length} lists)`);
  });
}

const MAIN_ORDER = ["00-front.md", "01-chasm.md", "02-stack.md", "03-boundaries.md", "04-gateway.md", "05-context.md", "06-guardrails.md", "07-identity.md", "08-evals.md", "09-evidence.md", "10-operating.md", "90-back.md"];
const WB_ORDER = ["00-front.md", "01-labs.md", "90-answer-keys.md"];

// Build sequentially: renderers use shared counters that must not race.
buildBook({
  name: "main-book", palette: PALETTES.main, group: "main", order: MAIN_ORDER,
  cover: {
    title: "Beyond the Model",
    subtitle: "Architecting Enterprise AI for Production, Scale, and Trust",
    englishLabel: "DRAFT EDITION",
    metaLines: [
      "The Beyond the Model Learning System · Book 1",
      "Author: Sean Wong",
      "Enterprise Architect · AI-Native Full-Stack Developer",
      "ACTA-Certified Technical Trainer · Singapore",
    ],
    footerLeft: "Main Book", footerRight: "Draft Edition",
  },
  headerText: "Beyond the Model — Architecting Enterprise AI · Draft Edition",
  tocTitleText: "Table of Contents",
})
  .then(() => buildBook({
    name: "companion-workbook", palette: PALETTES.workbook, group: "workbook", order: WB_ORDER,
    cover: {
      title: "Beyond the Model",
      subtitle: "Companion Workbook — Labs, Drills, and Complete Answer Keys",
      englishLabel: "DRAFT EDITION",
      metaLines: [
        "The Beyond the Model Learning System · Book 2",
        "Author: Sean Wong",
        "Ten labs · Five debugging challenges · Architecture worksheet",
        "Self-assessment rubric · Worked answer keys",
      ],
      footerLeft: "Companion Workbook", footerRight: "Draft Edition",
    },
    headerText: "Beyond the Model — Companion Workbook · Draft Edition",
    tocTitleText: "Contents",
  }))
  .then(() => console.log("done")).catch((err) => { console.error(err); process.exit(1); });
