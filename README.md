# Beyond the Model

**Architecting Enterprise AI for Production, Scale, and Trust** — a complete learning system: two publication-grade books, a hands-on workbook with full answer keys, a nine-part engineering tutorial series (TypeScript 5.x on Node 22, fully offline), and an interactive website with a 3D defense simulation.

> **Draft Edition** — complete and review-ready. The label marks a text designed to be revised against live deployments; every judgment call is stated and every dataset is marked as sample data.

## What is inside

| Path | What it is |
| --- | --- |
| `books/main-book.docx` + `.pdf` | The Main Book: ten chapters from the demo-to-production chasm to the operating model, with the Meridian Mutual refund-agent case study running through all of them. Custom diagrams and cartoons included. |
| `books/companion-workbook.docx` + `.pdf` | The Companion Workbook: ten labs, five debugging challenges, an architecture worksheet, a self-assessment rubric, and complete worked answer keys. |
| `books/src/` | The markdown sources both books are built from (the website renders the same files). |
| `tutorials/part-00…08` | The engineering series: build the **Sentinel Gateway** — config, model adapters, routing, cache, guardrails, RBAC/OBO tokens, tool broker with idempotency and HITL tiers, bounded agent loop, tamper-evident evidence, golden evals, and a red-team harness. |
| `tutorials/sentinel-gateway/` | The finished reference implementation. Runs 100% offline against a deterministic mock model: `npm ci && npm run verify` executes 50 unit tests, a 12-case golden suite with a ratchet, 6 red-team probes, and a narrated demo. |
| `website/` | The interactive learning site (React 19 + Vite + Tailwind + shadcn-style UI + React Three Fiber). The full curriculum is readable online, both PDFs are downloadable, the workbook has persistent progress checkboxes, and a 3D simulation turns Chapter 6–7 into a game. Includes an IndexedDB-backed content uploader with JSON manifest export/import. |
| `tools/` | The reproducible build pipeline: `gen_assets.py` (diagrams & cartoons), `build_books.js` (docx), `make_print_pdf.py` / `gen_toc_entries.py` (PDFs with exact TOC pages), `expand_code.py` (tutorial code listings from real sources), `seed_website_content.py` (site content). |
| `.github/workflows/deploy-pages.yml` | GitHub Pages deployment that works for both the monorepo and a standalone `website/`-only repository. |

## Quick start

### Run the tutorial project (offline)

```bash
cd tutorials/sentinel-gateway
npm ci
npm run verify     # typecheck + tests + evals + red team + demo
npm run demo       # nine narrated scenarios with expected output
```

### Run the website locally

```bash
cd website
npm ci
npm run dev        # http://localhost:5173
```

### Verify a repository-sub-path build (what GitHub Pages does)

```bash
cd website
VITE_BASE=/beyond-the-model/ npm run build
npx serve dist -s
# open http://localhost:3000/beyond-the-model/
```

### Deploy to GitHub Pages

1. Push this repository (or only the `website/` folder, including its `.github/workflows/` copy) to GitHub.
2. Settings → Pages → Source: **GitHub Actions**.
3. The workflow runs `npm ci` (deterministic, from the committed `package-lock.json`), builds with `VITE_BASE=/<repo-name>/`, copies `index.html → 404.html` for SPA deep links, and publishes.

## Regenerating deliverables

Everything is reproducible from source, in order:

```bash
python3 tools/gen_assets.py                       # diagrams + cartoons → books/assets/
(cd tools && npm i docx)                          # one-time
NODE_PATH=tools/node_modules node tools/build_books.js          # books/*.docx
python3 tools/seed_website_content.py             # website/public/content/
cd website && npm run build                       # site bundle
```

## Author

**Sean Wong** — Enterprise Architect, AI-Native Full-Stack Developer, and ACTA-certified Technical Trainer based in Singapore, working at the intersection of agentic AI engineering and cybersecurity operations.

## License

MIT — see [LICENSE](./LICENSE). All sample data (orders, customers, policies, amounts) is synthetic; the AWS key, payment card, and IBAN used in examples are public documentation examples, so security scanners match while no real secret exists anywhere in the repository.
