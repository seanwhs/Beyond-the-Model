#!/usr/bin/env node
/**
 * SPA fallback for GitHub Pages: Pages serves 404.html for unknown paths, so
 * a copy of index.html at 404.html lets the React Router handle deep links
 * like /learn/book/ch03 after a full page load.
 * Runs automatically after `vite build` (see package.json scripts).
 */
import { copyFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "..", "dist");
const index = resolve(dist, "index.html");
const fallback = resolve(dist, "404.html");

if (!existsSync(index)) {
  console.error("spa-fallback: dist/index.html not found — run `vite build` first.");
  process.exit(1);
}
copyFileSync(index, fallback);
console.log("spa-fallback: wrote dist/404.html (SPA deep links enabled)");
