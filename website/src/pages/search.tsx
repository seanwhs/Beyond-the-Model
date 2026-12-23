import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Search as SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { buildIndex, searchDocs, type SearchDoc } from "@/lib/search";
import { listItems } from "@/lib/db";

export function SearchPage() {
  const [docs, setDocs] = useState<SearchDoc[] | null>(null);
  const [uploads, setUploads] = useState<SearchDoc[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    buildIndex().then(setDocs).catch(() => setDocs([]));
  }, []);

  // Uploaded text-ish items join the index (async from IndexedDB).
  useEffect(() => {
    listItems().then((items) => {
      setUploads(
        items
          .filter((i) => i.text)
          .map((i) => ({ id: `upload:${i.id}`, title: i.name, path: "/library", file: "", text: i.text ?? "" })),
      );
    }).catch(() => undefined);
  }, [docs]);

  const hits = docs ? searchDocs(docs, query, uploads) : [];

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-ink">Search the curriculum</h1>
      <p className="mt-2 text-muted-foreground">
        Full-text search across every chapter, lab, and tutorial part — plus your uploaded documents.
      </p>
      <div className="relative mt-6">
        <SearchIcon className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
        <Input className="pl-10 text-base" placeholder="Try: idempotency, guardrails, prompt injection, ratchet…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      </div>

      {docs === null ? (
        <Skeleton className="mt-8 h-40 w-full" />
      ) : query.trim().length < 2 ? (
        <p className="mt-8 text-sm text-muted-foreground">Type at least two characters. The index covers {docs.length} documents.</p>
      ) : hits.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">No matches for “{query}”. Try a broader term.</p>
      ) : (
        <ul className="mt-8 space-y-4">
          {hits.map(({ doc, excerpt }) => (
            <li key={doc.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{doc.path === "/tutorials" ? "tutorial" : doc.path === "/learn/workbook" ? "workbook" : doc.path === "/library" ? "library" : "book"}</Badge>
                <Link to={doc.file ? `${doc.path}/${doc.id.split("/").pop()}` : "/library"} className="font-semibold text-ink hover:text-primary">
                  {doc.title}
                </Link>
              </div>
              <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{excerpt}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
