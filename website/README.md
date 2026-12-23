# Beyond the Model — Website

The interactive learning hub for the **Beyond the Model** system: React 19 + Vite + TypeScript + Tailwind CSS + shadcn-style UI + React Three Fiber + React Router v7.

## What it includes

- **Full curriculum online** — the Main Book, the Companion Workbook, and all nine tutorial parts render from the same markdown sources as the printed books (`public/content/`, seeded by `tools/seed_website_content.py`).
- **PDF downloads** — both print editions, served from `public/content/downloads/`.
- **Gateway Guardian** — a React Three Fiber simulation: place guardrails, RBAC gates, DLP shields, and approval gates so attacks are stopped, legitimate requests pass, and above-cap refunds escalate to a human.
- **Workbook progress** — self-check checkboxes persist in `localStorage`; opened labs and completed tasks roll into a progress bar.
- **Content Library** — upload books (.docx/.pdf), documents (.md/.txt), comics (images), videos (.mp4/links), and stories; persisted in IndexedDB; JSON manifest export/import for committing additions back to the repo.
- **Search** — client-side full-text index across all seeded documents plus uploaded text.

## Development

```bash
npm ci
npm run dev        # http://localhost:5173
```

## Production build (GitHub Pages)

The base path is injected at build time — see `vite.config.ts`:

```ts
const base = process.env.VITE_BASE ?? "/";
```

Local verification of a repository-sub-path build:

```bash
VITE_BASE=/beyond-the-model/ npm run build
npx serve dist -s
# open http://localhost:3000/beyond-the-model/
```

The build also copies `dist/index.html → dist/404.html` (see `scripts/spa-fallback.mjs`) so deep links like `/learn/workbook/labs` survive a full page load on GitHub Pages.

The router uses `basename={import.meta.env.BASE_URL}` (`src/main.tsx`), and all content fetches go through the runtime base (`src/lib/content.ts`), which is what makes the same bundle work at `/` locally and `/repo-name/` in production. No absolute asset paths anywhere.

## Deployment

`.github/workflows/deploy-pages.yml` (also copied at `website/.github/workflows/deploy-pages.yml` for standalone use) detects whether `package.json` lives at the repository root or under `website/`, runs `npm ci` with the npm cache enabled, builds with `VITE_BASE=/<repo-name>/`, and publishes `dist/` via GitHub Actions. Enable Pages with Source = **GitHub Actions**.

`package-lock.json` is committed and synced with `package.json` — `npm ci` in CI never drifts.

## Structure

```text
website/
├── index.html
├── vite.config.ts            # VITE_BASE-aware
├── public/
│   ├── favicon.svg
│   └── content/              # seeded: manifest.json, books, workbook, tutorials,
│                             # downloads (PDFs), comics, books/assets
├── scripts/spa-fallback.mjs  # index.html → 404.html after build
└── src/
    ├── main.tsx              # BrowserRouter basename={import.meta.env.BASE_URL}
    ├── App.tsx               # routes
    ├── components/           # ui/ (shadcn-style), site header/footer, md-viewer, doc-section, game/scene
    ├── lib/                  # content, markdown (marked + highlight.js + mermaid), db (IndexedDB), search
    └── pages/                # home, learn, book, workbook, tutorials, game, library, search, about, 404
```
