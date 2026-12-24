import {
  ARCHIVE_FORMAT,
  ARCHIVE_VERSION,
  type ArchiveBlock,
  type ArchiveNote,
  type PapelArchive,
} from "@/lib/quire/backup";
import { bootEngine, createSession, type Session } from "@/lib/quire/engine";
import { loadPersisted, type Persisted, type Prefs, type SortMode, type StoredBinNote, type StoredBlock, type StoredVersion, type StoredNote } from "@/lib/quire/persist";
import { base64ToBytes, bytesToBase64, copyBytes, SKINS, type SkinId } from "@/lib/quire/text";
import { nextUntitled } from "@/lib/quire/titles";
import { isTabId, type TabId } from "@/lib/quire/tabs";
import { readLook, type BlockLook } from "@/lib/quire/typefaces";

export type NoteMeta = {
  id: string;
  title: string;
  wrap: boolean;
  edited: number;
  /** Extension the sheet was opened from (no dot), so Save can write it back. */
  sourceExt?: string;
  /** Exact filename last written to the sync folder (e.g. `Untitled 2.papel`). */
  diskName?: string;
  /** Per-block face and paragraph style, keyed by block id as a string. */
  looks?: Record<string, BlockLook>;
  /** While true the title follows the first line; a manual rename turns it off. */
  titleAuto?: boolean;
  /** Coloured tab on the card. */
  tab?: TabId;
  /** Pinned cards sort before the rest of the board. */
  pinned?: boolean;
};
export type OutlineItem = { id: number; kind: string; mime: string };
export type Place = { block_id: number; start: number; end: number };
export type Loaded = {
  notes: NoteMeta[];
  order: string[];
  activeId: string | null;
  prefs: Prefs;
  bin: StoredBinNote[];
  versions: Record<string, StoredVersion[]>;
};

export type CardInfo = {
  text: string;
  preview: string;
  words: number;
  lines: number;
  image: string | null;
  images: number;
  dirty: boolean;
};

export const sessions = new Map<string, Session>();
export const urls = new Map<string, string>();
let loadedCache: Loaded | null = null;
let loading: Promise<Loaded> | null = null;

export function outlineOf(session: Session): OutlineItem[] {
  return JSON.parse(session.outline()) as OutlineItem[];
}

export function imageUrl(noteId: string, imageId: number, session: Session): string {
  const key = `${noteId}:${imageId}`;
  const hit = urls.get(key);
  if (hit) return hit;
  const bytes = session.image_of(imageId);
  const mime = session.mime_of(imageId) || "image/png";
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: mime }));
  urls.set(key, url);
  return url;
}

export function dropUrls(noteId: string, imageId?: number) {
  for (const [key, url] of urls) {
    if (imageId === undefined ? key.startsWith(`${noteId}:`) : key === `${noteId}:${imageId}`) {
      URL.revokeObjectURL(url);
      urls.delete(key);
    }
  }
}

export function blankNote(titles: string[]): NoteMeta {
  const id = crypto.randomUUID();
  sessions.set(id, createSession());
  return { id, title: nextUntitled(titles), wrap: true, edited: Date.now(), titleAuto: true };
}

/** Deep-copies a live session plus its per-block looks (caller owns id/order/meta). */
export function duplicateSession(
  sourceId: string,
  looks: Record<string, BlockLook> = {},
): { session: Session; looks: Record<string, BlockLook> } | null {
  const source = sessions.get(sourceId);
  if (!source) return null;
  const session = createSession();
  const copied: Record<string, BlockLook> = {};
  if (!fromPapel(session, new TextEncoder().encode(toPapel(source, looks)), copied)) return null;
  session.mark_dirty();
  return { session, looks: copied };
}

const SORTS: SortMode[] = ["recent", "title", "tab", "manual"];

export async function ensureLoaded(): Promise<Loaded> {
  if (loadedCache) return loadedCache;
  if (!loading) {
    loading = (async () => {
      await bootEngine();
      const { doc, prefs } = await loadPersisted();
      const notes: NoteMeta[] = [];
      const order: string[] = [];
      if (doc && doc.notes.length > 0) {
        const byId = new Map(doc.notes.map((n) => [n.id, n]));
        const ids = doc.order.length ? doc.order : doc.notes.map((n) => n.id);
        for (const id of ids) {
          const stored = byId.get(id);
          if (!stored) continue;
          const { session, looks } = sessionFromStoredNote(stored);
          sessions.set(id, session);
          notes.push({
            id,
            title: stored.title,
            wrap: stored.wrap,
            edited: stored.edited ?? Date.now(),
            sourceExt: stored.sourceExt,
            diskName: stored.diskName,
            looks: Object.keys(looks).length ? looks : undefined,
            titleAuto: stored.titleAuto === true,
            tab: isTabId(stored.tab) ? stored.tab : undefined,
            pinned: stored.pinned === true,
          });
          if (stored.dirty) session.mark_dirty();
          order.push(id);
        }
      }
      // Sulphite is the house default for a fresh profile; a saved skin always wins.
      const skin = SKINS.some((s) => s.id === prefs?.skin) ? (prefs!.skin as SkinId) : "sulphite";
      const savedTemplates = Array.isArray(prefs?.templates)
        ? prefs.templates.filter(
            (t): t is { id: string; name: string; text: string } =>
              !!t &&
              typeof t.id === "string" &&
              typeof t.name === "string" &&
              typeof t.text === "string",
          )
        : undefined;
      loadedCache = {
        notes,
        order,
        activeId: doc?.activeId && order.includes(doc.activeId) ? doc.activeId : (order[0] ?? null),
        prefs: {
          skin,
          zoom: prefs?.zoom && prefs.zoom >= 10 && prefs.zoom <= 40 ? prefs.zoom : 16,
          autocorrect: prefs?.autocorrect ?? true,
          sort: prefs?.sort && SORTS.includes(prefs.sort) ? prefs.sort : "recent",
          lastBackup: typeof prefs?.lastBackup === "string" ? prefs.lastBackup : undefined,
          folderName: typeof prefs?.folderName === "string" ? prefs.folderName : undefined,
          sideCollapsed: typeof prefs?.sideCollapsed === "boolean" ? prefs.sideCollapsed : undefined,
          followSystemTheme:
            typeof prefs?.followSystemTheme === "boolean" ? prefs.followSystemTheme : undefined,
          templates: savedTemplates,
        },
        bin: doc?.bin ?? [],
        versions: doc?.carbon ?? {},
      };
      return loadedCache;
    })();
  }
  return loading;
}

/** Rebuilds one session and its block looks from a stored note. */
export function sessionFromStoredNote(stored: StoredNote): {
  session: Session;
  looks: Record<string, BlockLook>;
} {
  const session = createSession();
  session.restore_begin();
  const pending: [number, number[]][] = [];
  const pendingAligns: [number, number[]][] = [];
  const pendingStyles: [number, number[]][] = [];
  const pendingFonts: [number, number[]][] = [];
  // Pre-0.4.0 files stored one block-level align; migrate it to per-line aligns so
  // the contenteditable renderer (which reads the core's per-line aligns) keeps it.
  const pendingBlockAlign: [number, number][] = [];
  const looks: Record<string, BlockLook> = {};
  for (const block of stored.blocks) {
    if (block.kind === "text") {
      const blockId = session.restore_text(block.text);
      if (block.marks?.length) pending.push([blockId, block.marks]);
      if (block.aligns?.length) pendingAligns.push([blockId, block.aligns]);
      if (block.styles?.length) pendingStyles.push([blockId, block.styles]);
      if (block.fonts?.length) pendingFonts.push([blockId, block.fonts]);
      // The look travels inside the block, so the id this restore just handed
      // out is the right key even when block ids were renumbered.
      const look = readLook(block);
      if (look.font || look.style || look.align) looks[String(blockId)] = look;
      if (look.align && !block.aligns?.length) {
        const code = look.align === "center" ? 1 : look.align === "right" ? 2 : 0;
        if (code) pendingBlockAlign.push([blockId, code]);
      }
    } else if (block.kind === "table") {
      const blockId = session.restore_table(JSON.stringify({ cols: block.cols, cells: block.cells }));
      const look = readLook(block);
      if (look.font || look.style || look.align) looks[String(blockId)] = look;
    } else session.restore_image(block.mime, new Uint8Array(block.bytes));
  }
  session.restore_end(stored.eol, stored.encoding);
  for (const [blockId, marks] of pending) session.restore_marks(blockId, Uint32Array.from(marks));
  for (const [blockId, aligns] of pendingAligns) session.restore_aligns(blockId, Uint8Array.from(aligns));
  for (const [blockId, styles] of pendingStyles) session.restore_styles(blockId, Uint8Array.from(styles));
  for (const [blockId, fonts] of pendingFonts) session.restore_fonts(blockId, Uint8Array.from(fonts));
  for (const [blockId, code] of pendingBlockAlign) {
    const n = session.text_of(blockId).split("\n").length;
    session.restore_aligns(blockId, new Uint8Array(n).fill(code));
  }
  return { session, looks };
}

/** One live note as the IndexedDB shape. Shared by autosave, the bin and version history. */
export function storedNoteFromMeta(id: string, meta: NoteMeta): StoredNote | null {
  const session = sessions.get(id);
  if (!session) return null;
  const blocks: StoredBlock[] = outlineOf(session).map((item) => {
    if (item.kind === "image") {
      return { kind: "image", mime: item.mime || "image/png", bytes: copyBytes(session.image_of(item.id)) };
    }
    if (item.kind === "table") {
      const table = JSON.parse(session.table_json(item.id)) as { cols: number; cells: unknown[] };
      const look = meta.looks?.[String(item.id)] ?? {};
      return { kind: "table", cols: table.cols, cells: table.cells, ...(look.font ? { font: look.font } : {}) };
    }
    const marks = session.marks(item.id);
    const aligns = session.line_aligns(item.id);
    const hasAligns = aligns.some((a) => a !== 0);
    const styles = session.line_styles(item.id);
    const hasStyles = styles.some((s) => s !== 0);
    const fonts = session.line_fonts(item.id);
    const hasFonts = fonts.some((f) => f !== 0);
    const look = meta.looks?.[String(item.id)] ?? {};
    return {
      kind: "text" as const,
      text: session.text_of(item.id),
      ...(marks.length ? { marks: [...marks] } : {}),
      ...(look.font ? { font: look.font } : {}),
      ...(look.style ? { style: look.style } : {}),
      ...(look.align ? { align: look.align } : {}),
      ...(hasAligns ? { aligns: [...aligns] } : {}),
      ...(hasStyles ? { styles: [...styles] } : {}),
      ...(hasFonts ? { fonts: [...fonts] } : {}),
    };
  });
  return {
    id,
    title: meta.title,
    wrap: meta.wrap,
    edited: meta.edited,
    dirty: session.is_dirty(),
    sourceExt: meta.sourceExt,
    diskName: meta.diskName,
    titleAuto: meta.titleAuto,
    tab: meta.tab,
    pinned: meta.pinned,
    eol: session.eol(),
    encoding: session.encoding(),
    blocks,
  };
}

export function snapshot(
  notes: NoteMeta[],
  order: string[],
  activeId: string | null,
  bin: StoredBinNote[] = [],
  versions: Record<string, StoredVersion[]> = {},
): Persisted {
  const byId = new Map(notes.map((note) => [note.id, note]));
  return {
    activeId,
    order,
    notes: order
      .map((id): StoredNote | null => {
        const meta = byId.get(id);
        return meta ? storedNoteFromMeta(id, meta) : null;
      })
      .filter((note): note is StoredNote => note !== null),
    bin,
    // Persisted as `carbon` so saves from the earlier name keep loading.
    carbon: versions,
  };
}

/** Serialises a note to the .papel JSON format (v3 adds table blocks; text blocks may carry a look). */
export function toPapel(session: Session, looks: Record<string, BlockLook> = {}): string {
  const blocks = outlineOf(session).map((item) => {
    if (item.kind === "image") {
      return { type: "image", mime: item.mime || "image/png", data: bytesToBase64(session.image_of(item.id)) };
    }
    if (item.kind === "table") {
      const table = JSON.parse(session.table_json(item.id)) as { cols: number; cells: unknown[] };
      const look = looks[String(item.id)] ?? {};
      return { type: "table", cols: table.cols, cells: table.cells, ...(look.font ? { font: look.font } : {}) };
    }
    const marks = session.marks(item.id);
    const aligns = session.line_aligns(item.id);
    const hasAligns = aligns.some((a) => a !== 0);
    const styles = session.line_styles(item.id);
    const hasStyles = styles.some((s) => s !== 0);
    const fonts = session.line_fonts(item.id);
    const hasFonts = fonts.some((f) => f !== 0);
    const look = looks[String(item.id)] ?? {};
    return {
      type: "text",
      text: session.text_of(item.id),
      ...(marks.length ? { marks: [...marks] } : {}),
      ...(look.font ? { font: look.font } : {}),
      ...(look.style ? { style: look.style } : {}),
            ...(look.align ? { align: look.align } : {}),
      ...(hasAligns ? { aligns: [...aligns] } : {}),
      ...(hasStyles ? { styles: [...styles] } : {}),
      ...(hasFonts ? { fonts: [...fonts] } : {}),
    };
  });
  return JSON.stringify({
    format: "papel",
    version: 3,
    eol: session.eol(),
    encoding: session.encoding(),
    blocks,
  });
}

type PapelFile = {
  language?: string;
  eol?: string;
  encoding?: string;
  blocks?: Array<{
    type: string;
    text?: string;
    mime?: string;
    data?: string;
    marks?: number[];
    /** Per-line align codes (0 left, 1 centre, 2 right); absent = all left. */
    aligns?: number[];
    /** Per-line paragraph-style codes (0 = body); absent = all body. */
    styles?: number[];
    /** Per-line font codes (0 = inherit the block face); absent = no override. */
    fonts?: number[];
    /** Optional per-block face and paragraph style. */
    font?: string;
    style?: string;
    align?: string;
    cols?: number;
    cells?: unknown[];
  }>;
};

/**
 * Loads .papel / .quire JSON into a session. Returns false when the file is not valid
 * JSON. Pass `outLooks` to collect the per-block faces and paragraph styles that were
 * stored in the file, keyed by the block id the restore handed out.
 */
export function fromPapel(
  session: Session,
  bytes: Uint8Array,
  outLooks?: Record<string, BlockLook>,
): boolean {
  let parsed: PapelFile;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes)) as PapelFile;
  } catch {
    return false;
  }
  session.restore_begin();
  const pending: [number, number[]][] = [];
  const pendingAligns: [number, number[]][] = [];
  const pendingStyles: [number, number[]][] = [];
  const pendingFonts: [number, number[]][] = [];
  // Pre-0.4.0 block-level align -> per-line aligns (mirrors the IndexedDB restore path).
  const pendingBlockAlign: [number, number][] = [];
  for (const block of parsed.blocks ?? []) {
    if (block.type === "image" && block.data) {
      session.restore_image(block.mime || "image/png", base64ToBytes(block.data));
    } else if (block.type === "table" && Array.isArray(block.cells)) {
      const id = session.restore_table(JSON.stringify({ cols: block.cols ?? 1, cells: block.cells }));
      const look = readLook(block);
      if (outLooks && (look.font || look.style || look.align)) outLooks[String(id)] = look;
    } else {
      const id = session.restore_text(block.text ?? "");
      if (Array.isArray(block.marks) && block.marks.length) pending.push([id, block.marks]);
      if (Array.isArray(block.aligns) && block.aligns.length) pendingAligns.push([id, block.aligns]);
      if (Array.isArray(block.styles) && block.styles.length) pendingStyles.push([id, block.styles]);
      if (Array.isArray(block.fonts) && block.fonts.length) pendingFonts.push([id, block.fonts]);
      const look = readLook(block);
      if (outLooks && (look.font || look.style || look.align)) outLooks[String(id)] = look;
      if (look.align && !(Array.isArray(block.aligns) && block.aligns.length)) {
        const code = look.align === "center" ? 1 : look.align === "right" ? 2 : 0;
        if (code) pendingBlockAlign.push([id, code]);
      }
    }
  }
  session.restore_end(parsed.eol || "lf", parsed.encoding || "utf-8");
  for (const [id, marks] of pending) session.restore_marks(id, Uint32Array.from(marks.map((n) => Number(n) >>> 0)));
  for (const [id, aligns] of pendingAligns) session.restore_aligns(id, Uint8Array.from(aligns.map((n) => Number(n) & 0xff)));
  for (const [id, styles] of pendingStyles) session.restore_styles(id, Uint8Array.from(styles.map((n) => Number(n) & 0xff)));
  for (const [id, fonts] of pendingFonts) session.restore_fonts(id, Uint8Array.from(fonts.map((n) => Number(n) & 0xff)));
  for (const [id, code] of pendingBlockAlign) {
    const n = session.text_of(id).split("\n").length;
    session.restore_aligns(id, new Uint8Array(n).fill(code));
  }
  return true;
}

const cardCache = new Map<string, { stamp: string; info: CardInfo }>();

/** Card data for a note, cached until the note's stamp changes. */
export function cardInfo(id: string, stamp: string): CardInfo | null {
  const session = sessions.get(id);
  if (!session) return null;
  const hit = cardCache.get(id);
  if (hit && hit.stamp === stamp) return { ...hit.info, dirty: session.is_dirty() };
  const outline = outlineOf(session);
  const text = session.export_text();
  const images = outline.filter((i) => i.kind === "image");
  const trimmed = text.replace(/^\s+/, "");
  const info: CardInfo = {
    text,
    preview: trimmed.split("\n").slice(0, 8).join("\n").slice(0, 420),
    words: (text.match(/\S+/g) ?? []).length,
    lines: text.length ? text.split("\n").length : 0,
    image: images[0] ? imageUrl(id, images[0].id, session) : null,
    images: images.length,
    dirty: session.is_dirty(),
  };
  cardCache.set(id, { stamp, info });
  return info;
}

export function forgetCard(id: string) {
  cardCache.delete(id);
}

function blocksToArchive(session: Session, looks: Record<string, BlockLook> = {}): ArchiveBlock[] {
  return outlineOf(session).map((item) => {
    if (item.kind === "image") {
      return { kind: "image", mime: item.mime || "image/png", data: bytesToBase64(session.image_of(item.id)) };
    }
    if (item.kind === "table") {
      const table = JSON.parse(session.table_json(item.id)) as { cols: number; cells: unknown[] };
      const look = looks[String(item.id)] ?? {};
      return { kind: "table", cols: table.cols, cells: table.cells, ...(look.font ? { font: look.font } : {}) };
    }
    const marks = session.marks(item.id);
    const look = looks[String(item.id)] ?? {};
    return {
      kind: "text" as const,
      text: session.text_of(item.id),
      ...(marks.length ? { marks: [...marks] } : {}),
      ...(look.font ? { font: look.font } : {}),
      ...(look.style ? { style: look.style } : {}),
            ...(look.align ? { align: look.align } : {}),
    };
  });
}

/** Builds a full-board backup archive from the live sessions. */
export function buildArchive(
  notes: Array<{
    id: string;
    title: string;
    wrap: boolean;
    edited: number;
    sourceExt?: string;
    looks?: Record<string, BlockLook>;
  }>,
  order: string[],
): PapelArchive {
  const exportedAt = new Date().toISOString();
  const archived: ArchiveNote[] = [];
  for (const id of order) {
    const meta = notes.find((n) => n.id === id);
    const session = sessions.get(id);
    if (!meta || !session) continue;
    archived.push({
      id: meta.id,
      title: meta.title,
      wrap: meta.wrap,
      edited: meta.edited,
      dirty: session.is_dirty(),
      sourceExt: meta.sourceExt,
      eol: session.eol(),
      encoding: session.encoding(),
      blocks: blocksToArchive(session, meta.looks ?? {}),
    });
  }
  return {
    format: ARCHIVE_FORMAT,
    version: ARCHIVE_VERSION,
    exportedAt,
    order: archived.map((n) => n.id),
    notes: archived,
  };
}

/** Loads an archive note into a live session, with its per-block looks. */
export function sessionFromArchiveNote(note: ArchiveNote): {
  session: Session;
  looks: Record<string, BlockLook>;
} {
  const session = createSession();
  const papel = {
    format: "papel",
    version: 3,
    eol: note.eol,
    encoding: note.encoding,
    blocks: note.blocks.map((block) => {
      if (block.kind === "image") return { type: "image", mime: block.mime, data: block.data };
      if (block.kind === "table") return { type: "table", cols: block.cols, cells: block.cells, ...(block.font ? { font: block.font } : {}) };
      return {
        type: "text",
        text: block.text,
        ...(block.marks?.length ? { marks: block.marks } : {}),
        ...(block.font ? { font: block.font } : {}),
        ...(block.style ? { style: block.style } : {}),
        ...(block.align ? { align: block.align } : {}),
      };
    }),
  };
  const looks: Record<string, BlockLook> = {};
  const ok = fromPapel(session, new TextEncoder().encode(JSON.stringify(papel)), looks);
  if (!ok) {
    session.restore_begin();
    session.restore_text("");
    session.restore_end(note.eol || "lf", note.encoding || "utf-8");
  }
  if (note.dirty) session.mark_dirty();
  else session.mark_clean();
  return { session, looks };
}

export function relativeTime(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "Just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d} days ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
