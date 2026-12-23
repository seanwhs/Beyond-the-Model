/** Content layer: loads the seeded manifest and markdown documents. */

export const BASE = import.meta.env.BASE_URL.endsWith("/")
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

export interface TocItem {
  slug: string;
  title: string;
  file: string;
  description: string;
  minutes: number;
  part?: number;
  status?: string;
  lab?: number;
}

export interface DownloadItem {
  label: string;
  file: string;
  kind: "pdf";
}

export interface ComicItem {
  title: string;
  chapter: string;
  file: string;
}

export interface Manifest {
  series: string;
  edition: string;
  author: string;
  book: TocItem[];
  workbook: TocItem[];
  tutorials: TocItem[];
  downloads: DownloadItem[];
  comics: ComicItem[];
}

let manifestCache: Manifest | null = null;

export async function loadManifest(): Promise<Manifest> {
  if (manifestCache) return manifestCache;
  const res = await fetch(`${BASE}content/manifest.json`);
  if (!res.ok) throw new Error(`manifest unavailable (${res.status})`);
  manifestCache = (await res.json()) as Manifest;
  return manifestCache;
}

export async function fetchDoc(file: string): Promise<string> {
  const res = await fetch(file.startsWith("/") || file.startsWith("http") ? file : `${BASE}${file.replace(/^\//, "")}`);
  if (!res.ok) throw new Error(`document unavailable: ${file} (${res.status})`);
  return res.text();
}

export function downloadUrl(file: string): string {
  return `${BASE}${file.replace(/^\//, "")}`;
}
