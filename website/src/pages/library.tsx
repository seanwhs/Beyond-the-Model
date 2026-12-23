import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, Film, Image as ImageIcon, Import, Library as LibraryIcon, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  deleteItem, detectKind, fileToItem, listItems, newId, putItem,
  type LibraryItem,
} from "@/lib/db";
import { loadManifest } from "@/lib/content";

type KindFilter = "all" | LibraryItem["kind"];

const KIND_LABEL: Record<KindFilter, string> = {
  all: "All", book: "Books", doc: "Documents", comic: "Comics", video: "Videos", story: "Stories", other: "Other",
};

export function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [filter, setFilter] = useState<KindFilter>("all");
  const [status, setStatus] = useState<string>("");
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => { listItems().then(setItems).catch(() => setItems([])); }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const addFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setStatus(`Importing ${files.length} file(s)…`);
    try {
      for (const file of Array.from(files)) {
        await putItem(await fileToItem(file));
      }
      setStatus(`Added ${files.length} item(s) — stored locally in your browser.`);
    } catch (err) {
      setStatus(`Import failed: ${String(err)}`);
    }
    refresh();
  }, [refresh]);

  // Drag & drop
  const [dragging, setDragging] = useState(false);

  const exportManifest = useCallback(async () => {
    const manifest = await loadManifest();
    const payload = {
      exportedAt: new Date().toISOString(),
      seeded: manifest,
      items: items.map((i) => ({
        id: i.id, name: i.name, kind: i.kind, mime: i.mime, size: i.size, addedAt: i.addedAt, source: i.source,
        // text-like content embeds fully; binaries are described for re-attach
        text: i.text,
        embedBase64: i.blob && i.size <= 2 * 1024 * 1024 && (i.kind === "comic" || i.kind === "book") ? true : false,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "btm-library-manifest.json";
    a.click();
    URL.revokeObjectURL(url);
    setStatus("Manifest exported — commit it to the repository to share your additions.");
  }, [items]);

  const importManifest = useCallback(async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as { items?: LibraryItem[] };
      let count = 0;
      for (const raw of data.items ?? []) {
        if (raw.blob) continue; // never persist embedded blobs from untrusted JSON
        await putItem({ ...raw, source: "import", blob: undefined });
        count += 1;
      }
      setStatus(`Imported ${count} item(s) from manifest.`);
      refresh();
    } catch (err) {
      setStatus(`Import failed: ${String(err)}`);
    }
  }, [refresh]);

  const filtered = filter === "all" ? items : items.filter((i) => i.kind === filter);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length };
    for (const i of items) c[i.kind] = (c[i.kind] ?? 0) + 1;
    return c;
  }, [items]);

  const openItem = (item: LibraryItem) => {
    if (item.blob) {
      const url = URL.createObjectURL(item.blob);
      window.open(url, "_blank");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else if (item.link) {
      window.open(item.link, "_blank");
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-ink">Content Library</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Upload and categorize books (.docx/.pdf), documents (.md/.txt), comics (images), videos (.mp4 or links), and
        stories. Everything persists in your browser via IndexedDB and exports as a JSON manifest for committing back
        to the repository.
      </p>

      <div
        className={`mt-6 rounded-xl border-2 border-dashed p-8 text-center transition-colors ${dragging ? "border-primary bg-primary/5" : "border-border bg-card"}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void addFiles(e.dataTransfer.files); }}
      >
        <Upload className="mx-auto h-8 w-8 text-primary" />
        <p className="mt-2 font-semibold text-ink">Drag files here, or</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
          <Button onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" /> Choose files
          </Button>
          <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => void addFiles(e.target.files)} />
          <Button variant="outline" onClick={exportManifest}>
            <Download className="h-4 w-4" /> Export manifest
          </Button>
          <label className="inline-flex">
            <Button variant="ghost" onClick={() => document.getElementById("import-manifest")?.click()}>
              <Import className="h-4 w-4" /> Import manifest
            </Button>
            <input id="import-manifest" type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importManifest(f); }} />
          </label>
        </div>
        {status ? <p className="mt-3 text-sm text-muted-foreground">{status}</p> : null}
      </div>

      <Tabs defaultValue="all" className="mt-8" value={filter} onValueChange={(v) => setFilter(v as KindFilter)}>
        <TabsList className="flex-wrap">
          {(Object.keys(KIND_LABEL) as KindFilter[]).map((k) => (
            <TabsTrigger key={k} value={k}>{KIND_LABEL[k]}{counts[k] ? ` (${counts[k]})` : ""}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={filter}>
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center text-muted-foreground">
              <LibraryIcon className="mx-auto h-8 w-8 opacity-50" />
              <p className="mt-2">Nothing here yet — upload a file or export the seeded manifest to see how it works.</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((item) => (
                <Card key={item.id}>
                  <CardContent className="pt-6">
                    <div className="flex items-start justify-between gap-2">
                      {item.kind === "comic" ? <ImageIcon className="h-5 w-5 text-accent" /> :
                        item.kind === "video" ? <Film className="h-5 w-5 text-primary" /> :
                        item.kind === "book" ? <BookIcon /> : <FileText className="h-5 w-5 text-muted-foreground" />}
                      <Badge variant={item.source === "import" ? "secondary" : "outline"}>{item.source}</Badge>
                    </div>
                    <p className="mt-2 break-words font-semibold text-ink">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.kind} · {(item.size / 1024).toFixed(0)} KB · {new Date(item.addedAt).toLocaleDateString()}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => openItem(item)}>Open</Button>
                      <Button size="sm" variant="ghost" onClick={async () => { await deleteItem(item.id); refresh(); }}>
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BookIcon() {
  return (
    <span className="inline-block h-5 w-4 rounded-sm border-2 border-primary" aria-hidden />
  );
}

// keep tree-shaking honest about detectKind being part of the public lib API
void detectKind;
