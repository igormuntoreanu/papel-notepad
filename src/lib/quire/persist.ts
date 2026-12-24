import type { AlignId, BlockLook, FontId, StyleId } from "@/lib/quire/typefaces";
import type { SkinId } from "@/lib/quire/text";

export type StoredBlock =
  | {
      kind: "text";
      text: string;
      marks?: number[];
      /** Chosen face for this block; absent means the paper default. */
      font?: FontId;
      /** Paragraph style (Title..Body); absent means Body. */
      style?: StyleId;
      /** Paragraph alignment; absent means left. */
      align?: AlignId;
      /** Per-line align codes (0 left, 1 centre, 2 right), one per line; absent = all left.
       *  Written by the per-line contenteditable renderer (Phase 2). */
      aligns?: number[];
      /** Per-line paragraph-style codes (0 = body), one per line; absent = all body.
       *  Written by the per-line contenteditable renderer (Phase 4). */
      styles?: number[];
      /** Per-line font codes (0 = inherit the block face), one per line; absent = no override.
       *  Written by the per-line contenteditable renderer (0.5.1). */
      fonts?: number[];
    }
  | { kind: "image"; mime: string; bytes: ArrayBuffer }
  | {
      kind: "table";
      cols: number;
      /** Cell objects from `table_json`: `{ t, f, m?, a? }`. */
      cells: unknown[];
      /** Chosen face for the whole table; absent means the paper default (BUG-3). */
      font?: FontId;
    };

export type StoredNote = {
  id: string;
  title: string;
  wrap: boolean;
  edited?: number;
  /** True when the sheet has edits that were not saved to a downloaded file. */
  dirty?: boolean;
  /** Extension the sheet was opened from (no dot). */
  sourceExt?: string;
  /** Filename in the sync folder. */
  diskName?: string;
  /** True while the title follows the first line (a manual rename turns this off). */
  titleAuto?: boolean;
  /** Coloured tab on the card, for the board's visual grouping. */
  tab?: string;
  /** Pinned cards sort before the rest of the board. */
  pinned?: boolean;
  /** Retired: every sheet is plain text. Kept optional so old saves still load. */
  language?: string;
  eol: string;
  encoding: string;
  blocks: StoredBlock[];
};

/** A deleted note waiting in the bin. The file stays on disk until it is purged. */
export type StoredBinNote = {
  note: StoredNote;
  deletedAt: number;
};

/** One saved version of a sheet: the .papel JSON at a point in time. */
export type StoredVersion = {
  at: number;
  papel: string;
  looks: Record<string, BlockLook>;
};

export type Persisted = {
  notes: StoredNote[];
  order: string[];
  activeId: string | null;
  bin?: StoredBinNote[];
  /** Per-note version history, keyed by note id. */
  /** Version history, keyed by note id. Kept under `carbon` so older saves load. */
  carbon?: Record<string, StoredVersion[]>;
};

export type SortMode = "recent" | "title" | "tab" | "manual";

export type NoteTemplate = {
  id: string;
  name: string;
  text: string;
};

export type Prefs = {
  skin: SkinId;
  zoom: number;
  autocorrect: boolean;
  sort: SortMode;
  /** ISO date of the last full-board backup export. */
  lastBackup?: string;
  /** Collapse the left sheet list in Focus view for distraction-free writing. */
  sideCollapsed?: boolean;
  /** Automatically pair light/dark paper skins with the OS color scheme. */
  followSystemTheme?: boolean;
  /** Saved reusable note templates. */
  templates?: NoteTemplate[];
  /** Display name of the linked sync folder (Chrome/Edge). */
  folderName?: string;
};

const DB = "papel";
const STORE = "kv";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadPersisted(): Promise<{ doc: Persisted | null; prefs: Partial<Prefs> | null }> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readonly");
  const store = tx.objectStore(STORE);
  const doc = (await request(store.get("doc"))) as Persisted | undefined;
  const prefs = (await request(store.get("prefs"))) as Partial<Prefs> | undefined;
  db.close();
  return { doc: doc ?? null, prefs: prefs ?? null };
}

export async function savePersisted(doc: Persisted, prefs: Prefs): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  store.put(doc, "doc");
  store.put(prefs, "prefs");
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
