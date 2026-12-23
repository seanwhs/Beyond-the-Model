import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, ArrowRight, Clock3 } from "lucide-react";
import { loadManifest, fetchDoc, type TocItem } from "@/lib/content";
import { MdViewer } from "@/components/md-viewer";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface DocSectionProps {
  kind: "book" | "workbook" | "tutorials";
  basePath: string;
  heading: string;
  intro: string;
}

/** Shared list + reader experience for book chapters, labs, and tutorials. */
export function DocSection({ kind, basePath, heading, intro }: DocSectionProps) {
  const [items, setItems] = useState<TocItem[] | null>(null);
  const location = useLocation();
  const slug = location.pathname.replace(basePath, "").replace(/^\//, "");

  useEffect(() => {
    loadManifest().then((m) => setItems(m[kind])).catch(() => setItems([]));
  }, [kind]);

  if (!items) return <Skeleton className="mx-auto mt-16 h-64 max-w-3xl" />;

  if (!slug) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <h1 className="text-3xl font-bold tracking-tight text-ink">{heading}</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">{intro}</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Link key={item.slug} to={`${basePath}/${item.slug}`} className="group">
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardContent className="pt-6">
                  {item.part !== undefined ? (
                    <Badge variant="accent" className="mb-2">Part {item.part}</Badge>
                  ) : item.lab !== undefined ? (
                    <Badge variant="accent" className="mb-2">Lab {item.lab}</Badge>
                  ) : null}
                  <h2 className="font-semibold leading-snug text-ink group-hover:text-primary">{item.title}</h2>
                  <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{item.description}</p>
                  <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock3 className="h-3.5 w-3.5" /> {item.minutes} min read
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return <DocReader items={items} slug={slug} kind={kind} basePath={basePath} />;
}

function DocReader({ items, slug, kind, basePath }: { items: TocItem[]; slug: string; kind: "book" | "workbook" | "tutorials"; basePath: string }) {
  const index = items.findIndex((i) => i.slug === slug);
  const item = items[index];
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setMarkdown(null);
    setError(null);
    fetchDoc(item.file).then(setMarkdown).catch((e) => setError(String(e)));
    try {
      const seen = new Set(JSON.parse(localStorage.getItem(`btm:seen:${kind}`) ?? "[]") as string[]);
      seen.add(slug);
      localStorage.setItem(`btm:seen:${kind}`, JSON.stringify([...seen]));
    } catch { /* private mode: progress tracking is best-effort */ }
  }, [item, slug, kind]);

  if (!item) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Not found</h1>
        <p className="mt-2 text-muted-foreground">That document does not exist in this section.</p>
        <Link className="mt-4 inline-block text-primary underline" to={basePath}>Back to the list</Link>
      </div>
    );
  }

  const prev = index > 0 ? items[index - 1] : null;
  const next = index < items.length - 1 ? items[index + 1] : null;

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[250px_1fr]">
      <aside className="hidden lg:block">
        <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-2">
          <Link to={basePath} className="flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> All {kind === "tutorials" ? "parts" : kind === "book" ? "chapters" : "labs"}
          </Link>
          <nav className="mt-4 space-y-1 border-l border-border text-sm">
            {items.map((it) => (
              <Link
                key={it.slug}
                to={`${basePath}/${it.slug}`}
                className={
                  it.slug === slug
                    ? "block truncate rounded-r-md border-l-2 border-primary bg-secondary/60 py-1.5 pl-3 pr-2 font-medium text-foreground"
                    : "block truncate rounded-r-md border-l-2 border-transparent py-1.5 pl-3 pr-2 text-muted-foreground hover:text-foreground"
                }
              >
                {it.title}
              </Link>
            ))}
          </nav>
        </div>
      </aside>

      <article className="min-w-0 max-w-3xl">
        {kind === "tutorials" && item.part !== undefined ? (
          <div className="mb-4 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 text-sm font-medium text-ink">
            Series: Beyond the Model Engineering Tutorials · Part {item.part} of 8
            {item.status ? <span className="ml-2 text-muted-foreground">{item.status}</span> : null}
          </div>
        ) : null}
        <h1 className="sr-only">{item.title}</h1>
        {error ? (
          <p className="rounded-lg bg-destructive/10 p-4 text-destructive">Failed to load this document: {error}</p>
        ) : markdown === null ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <MdViewer markdown={markdown} docKey={`${kind}:${slug}`} />
        )}

        <nav className="mt-12 flex items-center justify-between gap-4 border-t border-border pt-6">
          {prev ? (
            <Link to={`${basePath}/${prev.slug}`} className="group flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
              <span className="max-w-[16rem] truncate">{prev.title}</span>
            </Link>
          ) : <span />}
          {next ? (
            <Link to={`${basePath}/${next.slug}`} className="group flex items-center gap-2 text-right text-sm font-medium text-muted-foreground hover:text-foreground">
              <span className="max-w-[16rem] truncate">{next.title}</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          ) : <span />}
        </nav>
      </article>
    </div>
  );
}
