import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { renderMarkdown, taskStorageKey, BASE } from "@/lib/markdown";

interface MdViewerProps {
  markdown: string;
  docKey: string;
  className?: string;
}

/**
 * Renders one of the book/workbook/tutorial markdown sources with:
 *  - persistent task checkboxes (workbook self-checks),
 *  - lazy mermaid diagram rendering,
 *  - copy buttons on code blocks,
 *  - base-path-aware internal links and images (GitHub Pages safe).
 */
export function MdViewer({ markdown, docKey, className }: MdViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [copied, setCopied] = useState<string | null>(null);
  const { html, hasMermaid } = renderMarkdown(markdown, docKey);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    // 1 · task boxes → interactive checkboxes persisted in localStorage
    root.querySelectorAll("task-box").forEach((el) => {
      const key = el.getAttribute("key") ?? "";
      const initiallyChecked = el.getAttribute("checked") === "true";
      const label = el.textContent ?? "";
      const li = el.closest("li");
      if (li) {
        li.classList.add("task");
        if (localStorage.getItem(taskStorageKey(docKey, key)) === "done" || initiallyChecked) li.classList.add("done");
      }
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("aria-label", label);
      input.checked = localStorage.getItem(taskStorageKey(docKey, key)) === "done" || initiallyChecked;
      input.addEventListener("change", () => {
        localStorage.setItem(taskStorageKey(docKey, key), input.checked ? "done" : "todo");
        li?.classList.toggle("done", input.checked);
      });
      const span = document.createElement("span");
      span.className = "task-label";
      span.textContent = label;
      el.replaceWith(input);
      input.after(span);
    });

    // 2 · internal links → SPA navigation with the runtime base path
    root.querySelectorAll<HTMLAnchorElement>("a[href^='/']").forEach((a) => {
      const target = a.getAttribute("href") ?? "/";
      a.addEventListener("click", (e) => {
        e.preventDefault();
        navigate(target);
      });
    });

    // 3 · images and resources → prefix with the runtime base
    root.querySelectorAll("img[src^='content/'], img[src^='/content/']").forEach((img) => {
      const src = img.getAttribute("src") ?? "";
      if (!src.startsWith(BASE)) img.setAttribute("src", `${BASE}${src.replace(/^\//, "")}`);
    });

    // 4 · copy buttons on code blocks
    root.querySelectorAll("pre").forEach((pre, i) => {
      if (pre.classList.contains("mermaid-src")) return;
      const btn = document.createElement("button");
      btn.className = "code-copy";
      btn.type = "button";
      btn.textContent = "Copy";
      btn.addEventListener("click", () => {
        navigator.clipboard.writeText(pre.textContent ?? "").then(() => {
          setCopied(String(i));
          window.setTimeout(() => setCopied(null), 1200);
        });
      });
      if (copied === String(i)) btn.innerHTML = `<span style="display:inline-flex;align-items:center;gap:4px">✓ Copied</span>`;
      pre.appendChild(btn);
    });

    // 5 · mermaid diagrams (lazy-loaded, ASCII fallback stays if it fails)
    if (hasMermaid) {
      let cancelled = false;
      (async () => {
        try {
          const mermaid = (await import("mermaid")).default;
          mermaid.initialize({ startOnLoad: false, theme: "neutral", securityLevel: "strict" });
          const blocks = Array.from(root.querySelectorAll("pre.mermaid-src"));
          for (let i = 0; i < blocks.length; i += 1) {
            const pre = blocks[i];
            const code = pre.textContent ?? "";
            try {
              const { svg } = await mermaid.render(`mmd-${docKey}-${i}-${Date.now()}`, code);
              if (cancelled) return;
              const div = document.createElement("div");
              div.className = "mermaid-svg";
              div.innerHTML = svg;
              pre.replaceWith(div);
            } catch {
              pre.classList.add("text-xs");
            }
          }
        } catch {
          // mermaid unavailable: the ASCII fallback text remains
        }
      })();
      return () => { cancelled = true; };
    }
  }, [html, docKey, hasMermaid, navigate, copied]);

  return (
    <div ref={containerRef} className={`md-body ${className ?? ""}`} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
