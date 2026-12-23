/**
 * Markdown rendering pipeline shared by the book, workbook, and tutorial
 * readers. One source of truth: the SAME markdown that builds the printed
 * books renders here, with three enhancements:
 *   1. ::: callout blocks  → styled panels
 *   2. - [ ] task lists    → persistent interactive checkboxes
 *   3. mermaid fences      → lazy-rendered diagrams (with the ASCII fallback
 *                            kept in place for no-JS/low-bandwidth readers)
 */
import { marked } from "marked";
import hljs from "highlight.js/lib/core";
import tsLang from "highlight.js/lib/languages/typescript";
import bashLang from "highlight.js/lib/languages/bash";
import jsonLang from "highlight.js/lib/languages/json";
import yamlLang from "highlight.js/lib/languages/yaml";
import pythonLang from "highlight.js/lib/languages/python";
import markdownLang from "highlight.js/lib/languages/markdown";
import plainLang from "highlight.js/lib/languages/plaintext";

/** Runtime base path (needed by viewers to resolve content links). */
export const BASE = import.meta.env.BASE_URL.endsWith("/")
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

hljs.registerLanguage("typescript", tsLang);
hljs.registerLanguage("ts", tsLang);
hljs.registerLanguage("bash", bashLang);
hljs.registerLanguage("sh", bashLang);
hljs.registerLanguage("json", jsonLang);
hljs.registerLanguage("yaml", yamlLang);
hljs.registerLanguage("python", pythonLang);
hljs.registerLanguage("markdown", markdownLang);
hljs.registerLanguage("text", plainLang);
hljs.registerLanguage("plaintext", plainLang);

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

let configured = false;

function configureMarked(): void {
  if (configured) return;
  configured = true;
  marked.use({
    gfm: true,
    breaks: false,
    renderer: {
      code(token: unknown): string {
        // marked >= v5 passes a token object; older versions pass (code, lang)
        const info = (typeof token === "object" && token !== null ? token : { text: String(token), lang: arguments[1] }) as { text: string; lang?: string };
        const lang = (info.lang ?? "").trim().split(/\s+/)[0];
        if (lang === "mermaid") {
          return `<pre class="mermaid-src" data-lang="mermaid">${escapeHtml(info.text)}</pre>`;
        }
        if (lang && hljs.getLanguage(lang)) {
          const html = hljs.highlight(info.text, { language: lang }).value;
          return `<pre><code class="hljs language-${lang}">${html}</code></pre>`;
        }
        return `<pre><code>${escapeHtml(info.text)}</code></pre>`;
      },
    },
  });
}

/** Rewrite relative markdown links to router-friendly paths. */
function rewriteLinks(md: string): string {
  return md
    .replace(/\]\(\.\/(part-[^)]+)\.md\)/g, "](/tutorials/$1)")
    .replace(/\]\(\.\.\/website\/\)/g, "](/learn)")
    .replace(/\]\(\.\.\/\.\.\/website\/\)/g, "](/learn)")
    // book figure assets are copied to /content/books/assets/
    .replace(/\]\(assets\//g, "](/content/books/assets/");
}

/** Convert ::: callout blocks into styled panel HTML (inner markdown kept). */
function transformCallouts(md: string): string {
  return md.replace(
    /:::callout[ ]*([^\n]*)\n([\s\S]*?)\n:::/g,
    (_m, title: string, body: string) => {
      const t = title.trim() || "Note";
      return `<div class="md-callout">\n\n<div class="md-callout-title">${escapeHtml(t)}</div>\n\n${body.trim()}\n\n</div>`;
    },
  );
}

/** Task-list items become persistent interactive checkboxes. */
function transformTasks(md: string, docKey: string): string {
  let i = 0;
  return md
    .split("\n")
    .map((line) => {
      const m = /^(\s*)- \[( |x|X)\] (.*)$/.exec(line);
      if (!m) return line;
      i += 1;
      const key = `${docKey}#${i}`;
      const checked = m[2].toLowerCase() === "x";
      return `${m[1]}- <task-box key="${key}" checked="${checked}"></task-box> ${m[3]}`;
    })
    .join("\n");
}

export interface RenderResult {
  html: string;
  hasMermaid: boolean;
}

export function renderMarkdown(md: string, docKey = "doc"): RenderResult {
  configureMarked();
  const prepared = transformTasks(transformCallouts(rewriteLinks(md)), docKey);
  const html = marked.parse(prepared, { async: false }) as string;
  return { html, hasMermaid: html.includes("mermaid-src") };
}

/** Stable storage key for a task checkbox. */
export function taskStorageKey(docKey: string, itemKey: string): string {
  return `btm:task:${docKey}:${itemKey}`;
}
