/** Client-side search across seeded documents and uploaded text items. */
import { fetchDoc, loadManifest } from "./content";

export interface SearchDoc {
  id: string;
  title: string;
  path: string;
  file: string;
  text: string;
}

export interface SearchHit {
  doc: SearchDoc;
  score: number;
  excerpt: string;
}

let docsCache: SearchDoc[] | null = null;

function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*`|_-]+/g, " ")
    .replace(/:::callout[^\n]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function buildIndex(): Promise<SearchDoc[]> {
  if (docsCache) return docsCache;
  const manifest = await loadManifest();
  const groups: Array<[SearchDoc["path"], { slug: string; title: string; file: string }[]]> = [
    ["/learn/book", manifest.book],
    ["/learn/workbook", manifest.workbook],
    ["/tutorials", manifest.tutorials],
  ];
  const docs: SearchDoc[] = [];
  for (const [path, items] of groups) {
    for (const item of items) {
      try {
        const md = await fetchDoc(item.file);
        docs.push({ id: `${path}/${item.slug}`, title: item.title, path, file: item.file, text: stripMarkdown(md) });
      } catch {
        // A missing document must not break the index for the rest.
      }
    }
  }
  docsCache = docs;
  return docs;
}

export function searchDocs(docs: SearchDoc[], query: string, uploads: SearchDoc[] = []): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const terms = q.split(/\s+/).filter((t) => t.length > 1);
  const hits: SearchHit[] = [];
  for (const doc of [...docs, ...uploads]) {
    const lower = doc.text.toLowerCase();
    let score = 0;
    for (const term of terms) {
      const count = lower.split(term).length - 1;
      if (count === 0) {
        score = -1;
        break;
      }
      score += Math.min(count, 12) + (doc.title.toLowerCase().includes(term) ? 6 : 0);
    }
    if (score <= 0) continue;
    const firstIdx = lower.indexOf(terms[0]);
    const start = Math.max(0, firstIdx - 70);
    const excerpt = (start > 0 ? "… " : "") + doc.text.slice(start, start + 200) + " …";
    hits.push({ doc, score, excerpt });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 24);
}
