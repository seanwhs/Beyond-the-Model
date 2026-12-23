import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// The base path is injected at build time so the site works both at the
// domain root (local dev) and under a repository sub-path (GitHub Pages).
// The GitHub Actions workflow sets VITE_BASE=/<repo-name>/.
const base = process.env.VITE_BASE ?? "/";

export default defineConfig({
  base,
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
