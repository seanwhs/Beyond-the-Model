/** Tiny promise wrapper around IndexedDB for the content library. */

export interface LibraryItem {
  id: string;
  name: string;
  kind: "book" | "doc" | "comic" | "video" | "story" | "other";
  mime: string;
  size: number;
  addedAt: number;
  text?: string;
  blob?: Blob;
  link?: string;
  source: "upload" | "import";
}

const DB_NAME = "beyond-the-model";
const STORE = "library";
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("kind", "kind");
        store.createIndex("addedAt", "addedAt");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const db = await openDb();
  return db.transaction(STORE, mode).objectStore(STORE);
}

export async function listItems(): Promise<LibraryItem[]> {
  const store = await tx("readonly");
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as LibraryItem[]).sort((a, b) => b.addedAt - a.addedAt));
    req.onerror = () => reject(req.error);
  });
}

export async function putItem(item: LibraryItem): Promise<void> {
  const store = await tx("readwrite");
  return new Promise((resolve, reject) => {
    const req = store.put(item);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function deleteItem(id: string): Promise<void> {
  const store = await tx("readwrite");
  return new Promise((resolve, reject) => {
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export function detectKind(name: string, mime: string): LibraryItem["kind"] {
  const lower = name.toLowerCase();
  if (lower.endsWith(".docx") || lower.endsWith(".pdf")) return "book";
  if (lower.endsWith(".md") || lower.endsWith(".txt")) return "doc";
  if (mime.startsWith("image/")) return "comic";
  if (lower.endsWith(".mp4") || lower.endsWith(".webm") || mime.startsWith("video/")) return "video";
  if (lower.includes("story")) return "story";
  return "other";
}

export function newId(): string {
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Read a text-ish file into `text` alongside the blob. */
export async function fileToItem(file: File, source: LibraryItem["source"] = "upload"): Promise<LibraryItem> {
  const kind = detectKind(file.name, file.type);
  const item: LibraryItem = {
    id: newId(),
    name: file.name,
    kind,
    mime: file.type || "application/octet-stream",
    size: file.size,
    addedAt: Date.now(),
    blob: file,
    source,
  };
  if (kind === "doc" || kind === "story") {
    item.text = await file.text();
  }
  return item;
}
