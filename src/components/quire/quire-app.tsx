import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { desktopBridge, desktopPlatform } from "@/lib/desktop/bridge";
import { createSession, type Session } from "@/lib/quire/engine";
import { toggleBullets } from "@/lib/quire/blocks";
import { findInNote, type NoteHits } from "@/lib/quire/note-search";
import { FLAG, rangeHas, readMarks, type FlagName } from "@/lib/quire/marks";
import {
  savePersisted,
  type NoteTemplate,
  type Prefs,
  type SortMode,
  type StoredBinNote,
  type StoredVersion,
} from "@/lib/quire/persist";
import {
  blocksToMarkdown,
  clearCheckedLines,
  moveCheckedToBottom,
  versionPreview,
} from "@/lib/quire/markdown-export";
import {
  loadAutocorrectCustom,
  saveAutocorrectCustom,
} from "@/lib/quire/autocorrect";
import { CommandPalette, type PaletteItem } from "./command-palette";
import { Modal } from "./modal";
import { ARCHIVE_EXT, archiveFileName, formatLastBackup, mergeArchive, parseArchive, zipBackupFileName } from "@/lib/quire/backup";
import {
  canPickFolder,
  folderEntryCount,
  type FolderDir,
  loadFolderHandle,
  pickSyncFolder,
  removeFolderFile,
  renameFolderFile,
  uniqueFileName,
  verifyFolderPermission,
  writeFolderFile,
} from "@/lib/quire/folder-sync";
import { defaultSaveExt, extFromFilename, isRich as richFlags, saveExtensions } from "@/lib/quire/save-type";
import { folderPathOf, joinSavePath } from "@/lib/quire/save-path";
import { installTextures } from "@/lib/quire/textures";
import {
  canOpenFile,
  download,
  ENCODINGS,
  FILE_ACCEPT,
  fileStamp,
  mimeForExtension,
  safeName,
  SKINS,
  type DateStampStyle,
  type SkinId,
} from "@/lib/quire/text";
import { copyTitle, titleFromFilename, titleFromFirstLine, uniqueTitle } from "@/lib/quire/titles";
import { buildZip } from "@/lib/quire/zip";
import { Board, type CardActions } from "./board";
import { HeaderStrip } from "./header-strip";
import { Sheet, type FindState, type SheetActions, type StyleState } from "./sheet";
import type { CellRange, CellTarget } from "./table-block";
import { ceRootFrom, readCeSelection } from "@/lib/quire/ce-selection";
import { pageSheet, settlePageCaret } from "@/lib/quire/page-move";
import { neighbourAfterClose, visibleBoardOrder } from "@/lib/quire/board-order";
import { FONT_CODES, STYLE_CODES, type BlockLook } from "@/lib/quire/typefaces";
import { applyListStyle } from "@/lib/quire/lists";
import type { ListKind } from "@/lib/quire/lists";
import { isTabId, TABS, type TabId } from "@/lib/quire/tabs";
import { pushVersion } from "@/lib/quire/versions";
import {
  blankNote,
  buildArchive,
  cardInfo,
  dropUrls,
  duplicateSession,
  ensureLoaded,
  forgetCard,
  fromPapel,
  imageUrl,
  outlineOf,
  sessionFromArchiveNote,
  sessionFromStoredNote,
  sessions,
  snapshot,
  storedNoteFromMeta,
  toPapel,
  type NoteMeta,
  type Place,
} from "./store";

type Ask = {
  title: string;
  body: string;
  confirm: string;
  tone?: "danger";
  run: () => void;
  hardConfirm?: boolean;
  /** Text next to the tick box when `hardConfirm` is on. */
  ackLabel?: string;
};
type Sel = { blockId: number; start: number; end: number };

const ZOOM_MIN = 10;
const ZOOM_MAX = 40;
const ZOOM_DEFAULT = 16;
/** Autosave writes at most one saved version per sheet in this window. */
const VERSION_INTERVAL = 2 * 60_000;

function clampZoom(size: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(size)));
}

function sessionRich(session: Session): boolean {
  const outline = outlineOf(session);
  return richFlags({
    hasImage: outline.some((item) => item.kind === "image"),
    hasTable: outline.some((item) => item.kind === "table"),
    hasMarks: session.has_marks(),
  });
}

export function QuireApp() {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [notes, setNotes] = useState<NoteMeta[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [view, setView] = useState<"board" | "focus">("board");
  const [skin, setSkin] = useState<SkinId>("sulphite");
  const [zoom, setZoom] = useState(16);
  const [autocorrect, setAutocorrect] = useState(true);
  const [sort, setSort] = useState<SortMode>("recent");
  const [tabFilter, setTabFilter] = useState<TabId | "pinned" | null>(null);
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const [followSystemTheme, setFollowSystemTheme] = useState(false);
  const [templates, setTemplates] = useState<NoteTemplate[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [autocorrectOpen, setAutocorrectOpen] = useState(false);
  const [ignoredWordsText, setIgnoredWordsText] = useState("");
  const [customFixesText, setCustomFixesText] = useState("");
  const [dragOverlay, setDragOverlay] = useState(false);
  const [lastBinnedAt, setLastBinnedAt] = useState<number | null>(null);
  const [diskChanged, setDiskChanged] = useState(false);
  const diskChangedRef = useRef(false);
  const forceFolderWriteRef = useRef(false);
  const lastMtimeRef = useRef<number | null>(null);
  diskChangedRef.current = diskChanged;
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [folderPath, setFolderPath] = useState<string | null>(null);
  /** Deleted sheets kept until the bin is purged. */
  const [bin, setBin] = useState<StoredBinNote[]>([]);
  /** Per-sheet version history (stored in the `carbon` snapshot slot). */
  const [versions, setVersions] = useState<Record<string, StoredVersion[]>>({});
  const [binOpen, setBinOpen] = useState(false);
  const [historyId, setHistoryId] = useState<string | null>(null);
  /** Chromium: true until a sync folder is linked with write permission. */
  const [folderGate, setFolderGate] = useState(false);
  const [tick, setTick] = useState(0);
  const [sel, setSel] = useState<Sel>({ blockId: 0, start: 0, end: 0 });
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [repl, setRepl] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [line, setLine] = useState("");
  const [findStatus, setFindStatus] = useState("");
  const [message, setMessage] = useState("");
  const [alert, setAlert] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  // Extra "are you sure" gate for destructive dialogs (deleting a sheet): the confirm button
  // stays disabled until the box is ticked, so a stray click can never wipe a sheet + its file.
  const [ackDelete, setAckDelete] = useState(false);
  const [selectedImage, setSelectedImage] = useState<number | null>(null);
  const [cellTarget, setCellTarget] = useState<CellTarget | null>(null);
  const [cellRange, setCellRange] = useState<CellRange | null>(null);
  const [query, setQuery] = useState("");
  /** Result of the last "search notes" run: per-sheet matches, painted while the query
   *  still matches what was searched. Nothing here is written to a document. */
  const [noteSearch, setNoteSearch] = useState<{ query: string; byNote: Map<string, NoteHits> } | null>(null);
  /** Ctrl+A selects every text block in the sheet, not just the focused one. */
  const [selectAll, setSelectAll] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const focusRef = useRef<Place | null>(null);
  const pageSettleRef = useRef<{ x: number; y: number } | null>(null);
  const anchor = useRef<Place | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const backupRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<FolderDir | null>(null);
  const folderOkRef = useRef(false);
  const notesRef = useRef(notes);
  const orderRef = useRef(order);
  const activeRef = useRef(activeId);
  const selRef = useRef(sel);
  const openExternalRef = useRef<(files: File[]) => void>(() => {});
  notesRef.current = notes;
  orderRef.current = order;
  activeRef.current = activeId;
  selRef.current = sel;

  function notePayload(s: Session, meta: NoteMeta): { ext: string; data: string | Uint8Array } {
    const ext = defaultSaveExt({ sourceExt: meta.sourceExt });
    if (ext === "papel") return { ext, data: toPapel(s, meta.looks ?? {}) };
    return { ext, data: s.export_bytes() };
  }

  async function readDiskMtime(dir: FolderDir, name: string): Promise<number | null> {
    const bridge = desktopBridge();
    const path = folderPathOf(dir);
    if (!bridge?.fileMtime || !path) return null;
    try {
      return await bridge.fileMtime(path, name);
    } catch {
      return null;
    }
  }

  async function writeNoteToFolder(meta: NoteMeta, s: Session, prevDisk?: string): Promise<string | null> {
    const dir = folderRef.current;
    if (!dir || !folderOkRef.current) return null;
    const active = meta.id === activeRef.current;
    // An external edit is still waiting for Reload or an explicit save. Writing now
    // would rename or replace that file with the copy Papel still has in memory.
    if (active && diskChangedRef.current && !forceFolderWriteRef.current) return prevDisk ?? meta.diskName ?? null;
    if (active && prevDisk && !forceFolderWriteRef.current) {
      const mtime = await readDiskMtime(dir, prevDisk);
      if (mtime != null && lastMtimeRef.current != null && mtime > lastMtimeRef.current + 1500) {
        diskChangedRef.current = true;
        setDiskChanged(true);
        return prevDisk;
      }
    }
    const { ext, data } = notePayload(s, meta);
    const used = new Set(
      notesRef.current.filter((n) => n.id !== meta.id && n.diskName).map((n) => n.diskName!.toLowerCase()),
    );
    const name = uniqueFileName(meta.title, ext, used);
    try {
      if (prevDisk && prevDisk !== name) await renameFolderFile(dir, prevDisk, name, data);
      else await writeFolderFile(dir, name, data);
      s.mark_clean();
      if (active) {
        const mtime = await readDiskMtime(dir, name);
        if (mtime != null) lastMtimeRef.current = mtime;
        forceFolderWriteRef.current = false;
      }
      return name;
    } catch {
      setMessage("Could not write to the sync folder.");
      return null;
    }
  }

  function setDiskName(id: string, diskName: string | undefined) {
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, diskName } : n)));
  }

  async function linkFolder(handle: FolderDir) {
    folderRef.current = handle;
    folderOkRef.current = true;
    setFolderName(handle.name);
    setFolderPath(folderPathOf(handle));
    setFolderGate(false);
    // Migrate: if folder is empty, push every open sheet once.
    try {
      const count = await folderEntryCount(handle);
      if (count === 0) {
        for (const id of orderRef.current) {
          const meta = notesRef.current.find((n) => n.id === id);
          const s = sessions.get(id);
          if (!meta || !s) continue;
          const disk = await writeNoteToFolder(meta, s);
          if (disk) setDiskName(id, disk);
        }
      } else {
        for (const id of orderRef.current) {
          const meta = notesRef.current.find((n) => n.id === id);
          const s = sessions.get(id);
          if (!meta || !s) continue;
          const disk = await writeNoteToFolder(meta, s, meta.diskName);
          if (disk) setDiskName(id, disk);
        }
      }
    } catch {
      setMessage("Could not sync sheets to the folder.");
    }
    setTick((n) => n + 1);
  }

  const session = activeId ? (sessions.get(activeId) ?? null) : null;
  const note = notes.find((n) => n.id === activeId) ?? null;
  const historyNote = historyId ? (notes.find((n) => n.id === historyId) ?? null) : null;
  const skinMeta = SKINS.find((s) => s.id === skin) ?? SKINS[0];
  // Cards refresh once typing pauses, so the side column does not repaint on every keystroke.
  const [cardTick, setCardTick] = useState(0);

  useEffect(() => {
    installTextures();
    let cancel = false;
    void ensureLoaded()
      .then((data) => {
        if (cancel) return;
        setNotes(data.notes);
        setOrder(data.order);
        setActiveId(data.activeId);
        setSkin(data.prefs.skin);
        if (typeof data.prefs.sideCollapsed === "boolean") setSideCollapsed(data.prefs.sideCollapsed);
        if (typeof data.prefs.followSystemTheme === "boolean") setFollowSystemTheme(data.prefs.followSystemTheme);
        if (Array.isArray(data.prefs.templates)) setTemplates(data.prefs.templates);
        setZoom(data.prefs.zoom);
        setAutocorrect(data.prefs.autocorrect);
        setSort(data.prefs.sort);
        setLastBackup(data.prefs.lastBackup ?? null);
        setFolderName(data.prefs.folderName ?? null);
        setBin(data.bin);
        setVersions(data.versions);
        setReady(true);
        if (!canPickFolder()) {
          setFolderGate(false);
          return;
        }
        void loadFolderHandle().then(async (handle) => {
          if (cancel) return;
          if (!handle) {
            setFolderGate(true);
            return;
          }
          if (await verifyFolderPermission(handle, false)) {
            await linkFolder(handle);
          } else {
            folderRef.current = handle;
            folderOkRef.current = false;
            setFolderName(handle.name);
            setFolderPath(folderPathOf(handle));
            setFolderGate(true);
          }
        });
      })
      .catch((err: unknown) => {
        if (!cancel) setFailed(err instanceof Error ? err.message : "The editor core failed to start.");
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const handle = window.setTimeout(() => {
      const prefs: Prefs = {
        skin,
        zoom,
        autocorrect,
        sort,
        lastBackup: lastBackup ?? undefined,
        folderName: folderName ?? undefined,
        sideCollapsed,
        followSystemTheme,
        templates,
      };
      // A version at most every two minutes while a sheet is being edited.
      createVersion(activeId);
      void savePersisted(snapshot(notes, order, activeId, bin, versions), prefs).catch(() => {
        setMessage("Could not autosave this sheet.");
      });
    }, 400);
    return () => window.clearTimeout(handle);
  }, [ready, notes, order, activeId, skin, zoom, autocorrect, sort, lastBackup, folderName, sideCollapsed, followSystemTheme, templates, bin, versions, tick]);

  useEffect(() => {
    if (!followSystemTheme || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setSkin(mq.matches ? "blueprint" : "sulphite");
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [followSystemTheme]);

  const activeDiskName = notes.find((n) => n.id === activeId)?.diskName ?? null;

  useEffect(() => {
    const bridge = desktopBridge();
    const dir = folderRef.current;
    setDiskChanged(false);
    diskChangedRef.current = false;
    lastMtimeRef.current = null;
    if (!bridge?.fileMtime || !dir || !activeDiskName || !folderPath) return;
    const fileName = activeDiskName;
    let cancelled = false;
    const check = () => {
      void bridge
        .fileMtime?.(folderPath, fileName)
        .then((mtime) => {
          if (cancelled || mtime == null) return;
          if (lastMtimeRef.current === null) {
            lastMtimeRef.current = mtime;
          } else if (mtime > lastMtimeRef.current + 1500) {
            diskChangedRef.current = true;
            setDiskChanged(true);
          }
        })
        .catch(() => undefined);
    };
    check();
    window.addEventListener("focus", check);
    const interval = window.setInterval(check, 8000);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", check);
      window.clearInterval(interval);
    };
  }, [activeId, activeDiskName, folderPath]);

  // Ctrl + wheel zooms the sheet like a document viewer. A plain wheel keeps
  // scrolling, and the listener only swallows the gesture over the page so the board
  // never zooms by accident.
  // While the whole sheet is selected, Ctrl+C copies the document text, Delete clears it
  // and Escape drops the selection. The browser's per-textarea selection cannot do this.
  useEffect(() => {
    if (!selectAll) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Find is open on top of the sheet selection. Closing it comes first;
        // a second Escape drops the selection. Swallowing Escape here used to
        // leave the find bar up forever.
        if (findOpen) return;
        event.preventDefault();
        event.stopPropagation();
        setSelectAll(false);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && (event.key === "c" || event.key === "C")) {
        event.preventDefault();
        event.stopPropagation();
        const text = session ? session.export_text() : "";
        void navigator.clipboard?.writeText(text).catch(() => undefined);
        setMessage("Sheet copied");
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && (event.key === "x" || event.key === "X")) {
        event.preventDefault();
        event.stopPropagation();
        const text = session ? session.export_text() : "";
        void navigator.clipboard?.writeText(text).catch(() => undefined);
        clearWholeSheet();
        setMessage("Sheet cut");
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        event.stopPropagation();
        clearWholeSheet();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      const target = event.target as Element | null;
      if (!target || !target.closest(".page")) return;
      event.preventDefault();
      setZoom((current) => clampZoom(current + (event.deltaY < 0 ? 1 : -1)));
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    if (!ready || !folderOkRef.current || !folderRef.current) return;
    const handle = window.setTimeout(() => {
      void (async () => {
        for (const id of orderRef.current) {
          const meta = notesRef.current.find((n) => n.id === id);
          const s = sessions.get(id);
          if (!meta || !s) continue;
          const disk = await writeNoteToFolder(meta, s, meta.diskName);
          if (disk && disk !== meta.diskName) setDiskName(id, disk);
        }
      })();
    }, 700);
    return () => window.clearTimeout(handle);
  }, [ready, folderName, notes, order, tick]);

  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      for (const s of sessions.values()) {
        if (s.is_dirty()) {
          e.preventDefault();
          e.returnValue = "";
          return;
        }
      }
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!ready || !bridge?.takeOpenedFiles || !bridge.readOpenedFile) return;
    let cancel = false;
    const pull = () => {
      const take = bridge.takeOpenedFiles;
      const read = bridge.readOpenedFile;
      if (!take || !read) return;
      void (async () => {
        const paths = await take();
        if (cancel || paths.length === 0) return;
        const files: File[] = [];
        for (const path of paths) {
          const opened = await read(path);
          if (!opened) continue;
          files.push(new File([opened.bytes as BlobPart], opened.name));
        }
        if (!cancel && files.length) openExternalRef.current(files);
      })();
    };
    pull();
    window.addEventListener("papel-opened-files", pull);
    return () => {
      cancel = true;
      window.removeEventListener("papel-opened-files", pull);
    };
  }, [ready]);

  useEffect(() => {
    const id = window.setTimeout(() => setCardTick(tick), 500);
    return () => window.clearTimeout(id);
  }, [tick]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => setMessage(""), 4000);
    return () => window.clearTimeout(id);
  }, [message]);

  useEffect(() => {
    if (!alert) return;
    const id = window.setTimeout(() => setAlert(""), 6000);
    return () => window.clearTimeout(id);
  }, [alert]);

  function showAlert(text: string) {
    setAlert(text);
    setMessage(text);
  }

  useEffect(() => {
    const dirty = session?.is_dirty() ? "*" : "";
    document.title = view === "focus" && note ? `${dirty}${note.title} — Papel` : "Papel";
  }, [note, view, tick, session]);

  function bump(next?: Place | null) {
    if (next) focusRef.current = next;
    setTick((n) => n + 1);
  }

  function touch(id: string | null) {
    if (!id) return;
    forgetCard(id);
    const at = Date.now();
    setNotes((list) => {
      const meta = list.find((n) => n.id === id);
      if (!meta || at - meta.edited < 15_000) return list;
      return list.map((n) => (n.id === id ? { ...n, edited: at } : n));
    });
  }

  function edited() {
    touch(activeRef.current);
    syncAutoTitle(activeRef.current);
    setTick((n) => n + 1);
  }

  /** While the title is automatic, it follows the first non-empty line. */
  function syncAutoTitle(id: string | null) {
    if (!id) return;
    const meta = notesRef.current.find((n) => n.id === id);
    if (!meta || meta.titleAuto === false) return;
    const session = sessions.get(id);
    if (!session) return;
    const base = titleFromFirstLine(session.export_text());
    if (!base) return;
    const taken = notesRef.current.filter((n) => n.id !== id).map((n) => n.title);
    const title = uniqueTitle(base, taken);
    if (title !== meta.title) {
      setNotes((list) => list.map((n) => (n.id === id ? { ...n, title } : n)));
    }
  }

  function setNoteTab(id: string, tab: TabId | undefined) {
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, tab } : n)));
    setTick((n) => n + 1);
  }

  function togglePin(id: string) {
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)));
    setTick((n) => n + 1);
  }

  /** Opens the version history of one sheet (from the Save menu, Settings or a card). */
  function openHistory(id: string | null) {
    if (!id) return;
    setHistoryId(id);
  }

  /**
   * Writes one version of a sheet into its history. Called on an explicit Save and,
   * at most every two minutes, by autosave.
   */
  function createVersion(id: string | null, force = false) {
    if (!id) return;
    const session = sessions.get(id);
    const meta = notesRef.current.find((n) => n.id === id);
    if (!session || !meta) return;
    // Do not fill the history with empty sheets while a new one is still blank.
    if (!force && session.export_text().trim() === "") return;
    const copy: StoredVersion = {
      at: Date.now(),
      papel: toPapel(session, meta.looks ?? {}),
      looks: { ...(meta.looks ?? {}) },
    };
    setVersions((current) => {
      const list = current[id] ?? [];
      const last = list[list.length - 1];
      if (!force && last && copy.at - last.at < VERSION_INTERVAL) return current;
      return pushVersion(current, id, copy);
    });
  }

  /**
   * Replaces a sheet with one of its saved versions. The current state is kept as a
   * version first, and the restored sheet is opened so the change is visible.
   */
  function restoreVersion(at: number) {
    const id = historyId;
    if (!id) return;
    const copy = (versions[id] ?? []).find((entry) => entry.at === at);
    if (!copy) return;
    createVersion(id, true);
    const session = createSession();
    const looks: Record<string, BlockLook> = {};
    if (!fromPapel(session, new TextEncoder().encode(copy.papel), looks)) {
      showAlert("That version could not be read.");
      return;
    }
    sessions.set(id, session);
    setNotes((list) =>
      list.map((n) =>
        n.id === id ? { ...n, looks: Object.keys(looks).length ? looks : undefined, titleAuto: false } : n,
      ),
    );
    session.mark_dirty();
    setSel({ blockId: session.first_text_id(), start: 0, end: 0 });
    setHistoryId(null);
    setMessage("Version restored");
    activate(id);
    setTick((n) => n + 1);
  }

  function deleteVersion(at: number) {
    const id = historyId;
    if (!id) return;
    setVersions((current) => ({
      ...current,
      [id]: (current[id] ?? []).filter((entry) => entry.at !== at),
    }));
  }

  /** Brings a binned sheet back onto the board, reusing its file name. */
  function restoreFromBin(at: number) {
    const entry = bin.find((item) => item.deletedAt === at);
    if (!entry) return;
    const { session, looks } = sessionFromStoredNote(entry.note);
    const freshId = crypto.randomUUID();
    sessions.set(freshId, session);
    const titles = notesRef.current.map((n) => n.title);
    const meta: NoteMeta = {
      id: freshId,
      title: uniqueTitle(entry.note.title || "Untitled", titles),
      wrap: entry.note.wrap,
      edited: entry.note.edited ?? Date.now(),
      sourceExt: entry.note.sourceExt,
      diskName: entry.note.diskName,
      looks: Object.keys(looks).length ? looks : undefined,
      titleAuto: entry.note.titleAuto === true,
      tab: isTabId(entry.note.tab) ? entry.note.tab : undefined,
      pinned: entry.note.pinned === true,
    };
    setNotes((list) => [...list, meta]);
    setOrder((list) => [...list, freshId]);
    setBin((list) => list.filter((item) => item.deletedAt !== at));
    // The history was keyed by the old id; move it to the restored sheet's new id.
    setVersions((current) => {
      const copies = current[entry.note.id];
      if (!copies) return current;
      const next = { ...current, [freshId]: copies };
      delete next[entry.note.id];
      return next;
    });
    if (entry.note.dirty) session.mark_dirty();
    else session.mark_clean();
    void writeNoteToFolder(meta, session, meta.diskName).then((disk) => {
      if (disk) setDiskName(freshId, disk);
    });
    setMessage(`Restored ${meta.title}`);
    setTick((n) => n + 1);
  }

  function emptyBin() {
    if (bin.length === 0) return;
    setAckDelete(false);
    setAsk({
      title: `Empty bin (${bin.length} ${bin.length === 1 ? "sheet" : "sheets"})?`,
      body: "Every sheet in the bin and its file in your sync folder will be permanently deleted. This cannot be undone.",
      confirm: "Empty bin",
      tone: "danger",
      hardConfirm: true,
      ackLabel: "Yes, permanently delete every sheet in the bin",
      run: () => {
        const dir = folderRef.current;
        for (const entry of bin) {
          if (entry.note.diskName && dir && folderOkRef.current) {
            void removeFolderFile(dir, entry.note.diskName);
          }
        }
        setBin([]);
        setLastBinnedAt(null);
        setBinOpen(false);
        setMessage("Bin emptied");
        setTick((n) => n + 1);
      },
    });
  }

  function openAutocorrectEditor() {
    const custom = loadAutocorrectCustom();
    setIgnoredWordsText(custom.ignored.join(", "));
    setCustomFixesText(
      Object.entries(custom.fixes)
        .map(([k, v]) => `${k} = ${v}`)
        .join("\n"),
    );
    setAutocorrectOpen(true);
  }

  function saveAutocorrectEditor() {
    const ignored = ignoredWordsText
      .split(/[,\n]+/)
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean);
    const fixes: Record<string, string> = {};
    for (const row of customFixesText.split("\n")) {
      const idx = row.indexOf("=");
      if (idx <= 0) continue;
      const k = row.slice(0, idx).trim().toLowerCase();
      const v = row.slice(idx + 1).trim();
      if (k && v) fixes[k] = v;
    }
    saveAutocorrectCustom({ ignored, fixes });
    setAutocorrectOpen(false);
    setMessage("Saved custom autocorrect dictionary");
  }

  function createFromTemplate(tpl: NoteTemplate) {
    const freshId = crypto.randomUUID();
    const freshSession = createSession();
    if (tpl.text) {
      freshSession.edit(freshSession.first_text_id(), 0, 0, tpl.text, false);
    }
    sessions.set(freshId, freshSession);
    const title = uniqueTitle(
      tpl.name,
      notesRef.current.map((n) => n.title),
    );
    const fresh: NoteMeta = {
      id: freshId,
      title,
      titleAuto: false,
      wrap: true,
      edited: Date.now(),
    };
    setNotes((list) => [...list, fresh]);
    setOrder((list) => [...list, freshId]);
    setTabFilter(null);
    activate(freshId);
    void writeNoteToFolder(fresh, freshSession).then((disk) => {
      if (disk) setDiskName(freshId, disk);
    });
    setMessage(`Created from template "${tpl.name}"`);
  }

  /** Removes a binned sheet for good, including its file in the sync folder. */
  function purgeFromBin(at: number) {
    const entry = bin.find((item) => item.deletedAt === at);
    if (!entry) return;
    const run = () => {
      const dir = folderRef.current;
      if (entry.note.diskName && dir && folderOkRef.current) {
        void removeFolderFile(dir, entry.note.diskName);
      }
      setBin((list) => list.filter((item) => item.deletedAt !== at));
      setVersions((current) => {
        if (!current[entry.note.id]) return current;
        const next = { ...current };
        delete next[entry.note.id];
        return next;
      });
      setMessage("Sheet deleted for good");
      setTick((n) => n + 1);
    };
    setAckDelete(false);
    setAsk({
      title: "Delete this sheet for good?",
      body: `${entry.note.title || "This sheet"} will leave the bin${entry.note.diskName ? ` and ${entry.note.diskName} will be removed from your folder` : ""}. This cannot be undone.`,
      confirm: "Delete for good",
      tone: "danger",
      hardConfirm: true,
      ackLabel: "Yes, delete this sheet and its file for good",
      run,
    });
  }

  /** Release focus and selection inside the contenteditable editor before switching/unmounting. */
  function releaseEditorSelection() {
    const selObj = window.getSelection();
    if (selObj && selObj.rangeCount > 0) {
      const node = selObj.anchorNode;
      const el = node instanceof Element ? node : node?.parentElement ?? null;
      if (el?.closest(".ce-root")) selObj.removeAllRanges();
    }
    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLElement && activeEl.closest(".ce-root")) {
      activeEl.blur();
    }
  }

  function activate(id: string, caretAtEnd = false) {
    releaseEditorSelection();
    if (activeRef.current) forgetCard(activeRef.current);
    const s = sessions.get(id);
    setActiveId(id);
    setView("focus");
    setSelectedImage(null);
    setMessage("");
    anchor.current = null;
    if (s) {
      const items = outlineOf(s).filter((i) => i.kind === "text");
      const target = caretAtEnd ? items[items.length - 1] : items[0];
      const blockId = target?.id ?? s.first_text_id();
      const pos = caretAtEnd ? s.text_of(blockId).length : 0;
      setSel({ blockId, start: pos, end: pos });
      focusRef.current = { block_id: blockId, start: pos, end: pos };
    }
    setCardTick((n) => n + 1);
    setTick((n) => n + 1);
  }

  function toBoard() {
    releaseEditorSelection();
    if (activeRef.current) forgetCard(activeRef.current);
    setCardTick((n) => n + 1);
    setView("board");
    setFindOpen(false);
    setSelectedImage(null);
  }

  function insertAfter(afterId: string, newId: string) {
    setOrder((list) => {
      const at = list.indexOf(afterId);
      if (at < 0) return [...list, newId];
      const copy = list.slice();
      copy.splice(at + 1, 0, newId);
      return copy;
    });
  }

  function createNote() {
    if (folderGate) {
      setMessage("Choose a folder first so sheets can be saved.");
      return;
    }
    const fresh = blankNote(notesRef.current.map((n) => n.title));
    setNotes((list) => [...list, fresh]);
    setOrder((list) => [...list, fresh.id]);
    setTabFilter(null);
    activate(fresh.id);
    const s = sessions.get(fresh.id);
    if (s) {
      void writeNoteToFolder(fresh, s).then((disk) => {
        if (disk) setDiskName(fresh.id, disk);
      });
    }
  }

  /** Blank sheet placed under the given card. */
  function createNoteBelow(afterId: string) {
    if (folderGate) {
      setMessage("Choose a folder first so sheets can be saved.");
      return;
    }
    const fresh = blankNote(notesRef.current.map((n) => n.title));
    setNotes((list) => [...list, fresh]);
    insertAfter(afterId, fresh.id);
    setTabFilter(null);
    activate(fresh.id);
    const s = sessions.get(fresh.id);
    if (s) {
      void writeNoteToFolder(fresh, s).then((disk) => {
        if (disk) setDiskName(fresh.id, disk);
      });
    }
  }

  /** Full copy of a sheet, placed under the original. */
  function duplicateNote(id: string) {
    if (folderGate) {
      setMessage("Choose a folder first so sheets can be saved.");
      return;
    }
    const meta = notesRef.current.find((n) => n.id === id);
    const copy = duplicateSession(id, meta?.looks ?? {});
    if (!meta || !copy) {
      showAlert("Could not duplicate that sheet.");
      return;
    }
    const session = copy.session;
    const freshId = crypto.randomUUID();
    sessions.set(freshId, session);
    const titles = notesRef.current.map((n) => n.title);
    const fresh: NoteMeta = {
      id: freshId,
      title: uniqueTitle(copyTitle(meta.title, titles), titles),
      wrap: meta.wrap,
      edited: Date.now(),
      sourceExt: meta.sourceExt,
      looks: copy.looks,
      titleAuto: false,
      tab: meta.tab,
      pinned: false,
    };
    setNotes((list) => [...list, fresh]);
    insertAfter(id, freshId);
    activate(freshId);
    void writeNoteToFolder(fresh, session).then((disk) => {
      if (disk) setDiskName(freshId, disk);
    });
    setMessage(`Duplicated as ${fresh.title}`);
  }

  function closeNote(id: string) {
    const meta = notesRef.current.find((n) => n.id === id);
    const fromFocus = view === "focus";
    // Move straight to the bin (non-destructive) and offer an instant Undo toast.
    const snapshotNote = meta ? storedNoteFromMeta(id, meta) : null;
    if (snapshotNote) {
      const deletedAt = Date.now();
      setBin((list) => [{ note: snapshotNote, deletedAt }, ...list]);
      setLastBinnedAt(deletedAt);
    }
    sessions.delete(id);
    dropUrls(id);
    forgetCard(id);
    const metaById = new Map(notesRef.current.map((note) => [note.id, note]));
    const neighbour = neighbourAfterClose(
      visibleBoardOrder(orderRef.current, metaById, sort),
      id,
    );
    const nextOrder = orderRef.current.filter((item) => item !== id);
    setNotes((list) => list.filter((item) => item.id !== id));
    setOrder(nextOrder);
    if (activeRef.current === id) {
      releaseEditorSelection();
      if (fromFocus && neighbour) activate(neighbour);
      else {
        setActiveId(neighbour);
        toBoard();
      }
    }
    setMessage(`Moved "${meta?.title ?? "sheet"}" to Bin`);
    setTick((n) => n + 1);
  }

  function rename(id: string, title: string) {
    const taken = notesRef.current.filter((n) => n.id !== id).map((n) => n.title);
    const next = uniqueTitle(title.trim() || "Untitled", taken);
    const prev = notesRef.current.find((n) => n.id === id);
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, title: next, titleAuto: false } : n)));
    const s = sessions.get(id);
    if (prev && s) {
      const updated = { ...prev, title: next };
      void writeNoteToFolder(updated, s, prev.diskName).then((disk) => {
        if (disk) setDiskName(id, disk);
      });
    }
  }

  function moveNote(id: string, delta: number) {
    const byId = new Map(notesRef.current.map((n) => [n.id, n]));
    const pinnedFlag = byId.get(id)?.pinned === true;
    const shown = visibleBoardOrder(orderRef.current, byId, sort).filter((cid) => {
      const m = byId.get(cid);
      if (!m) return false;
      if (tabFilter === "pinned") return m.pinned === true;
      if (tabFilter) return m.tab === tabFilter;
      return true;
    });
    const shownIdx = shown.indexOf(id);
    const neighbourId = shown[shownIdx + delta];
    if (neighbourId && (byId.get(neighbourId)?.pinned === true) === pinnedFlag) {
      reorder(id, neighbourId);
      return;
    }
    setOrder((list) => {
      const from = list.indexOf(id);
      const to = Math.max(0, Math.min(list.length - 1, from + delta));
      if (from < 0 || from === to) return list;
      const copy = list.slice();
      copy.splice(from, 1);
      copy.splice(to, 0, id);
      return copy;
    });
  }

  function reorder(id: string, beforeId: string) {
    setOrder((list) => {
      const from = list.indexOf(id);
      const to = list.indexOf(beforeId);
      if (from < 0 || to < 0 || from === to) return list;
      const copy = list.slice();
      copy.splice(from, 1);
      copy.splice(to, 0, id);
      return copy;
    });
  }

  function toggleWrap() {
    if (!activeId) return;
    setNotes((list) => list.map((n) => (n.id === activeId ? { ...n, wrap: !n.wrap } : n)));
  }

  /**
   * Download save. New sheets → `.papel`. Opened plain files keep their type.
   * Folder sync already keeps a live copy when a folder is linked.
   */
  function saveNote(id: string | null, requested?: string) {
    const s = id ? sessions.get(id) : null;
    const meta = notesRef.current.find((n) => n.id === id);
    if (!s || !meta) return;
    const rich = sessionRich(s);
    const ext = requested ?? defaultSaveExt({ sourceExt: meta.sourceExt });
    if (rich && ext !== "papel") {
      setAsk({
        title: "Save text only?",
        body: `A .${ext} file cannot keep pasted images, colors, highlights or tables. The words are saved; everything else stays on this sheet.`,
        confirm: "Save text",
        run: () => writeText(ext),
      });
      return;
    }
    if (ext === "papel") writePapel();
    else writeText(ext);

    function writeText(as: string) {
      if (!s || !meta) return;
      try {
        const name = safeName(meta.title, as);
        download(name, s.export_bytes(), mimeForExtension(as));
        s.mark_clean();
        createVersion(id, true);
        // Ctrl+S is an explicit choice to keep this sheet, including over an external edit.
        if (id === activeRef.current && diskChangedRef.current) {
          forceFolderWriteRef.current = true;
          diskChangedRef.current = false;
          setDiskChanged(false);
        }
        setMessage(`Saved ${name}`);
        setTick((n) => n + 1);
      } catch (err) {
        showAlert(err instanceof Error ? err.message : "Could not encode this file.");
      }
    }
    function writePapel() {
      if (!s || !meta) return;
      const name = safeName(meta.title, "papel");
      download(name, toPapel(s, meta.looks ?? {}), "application/json");
      s.mark_clean();
      createVersion(id, true);
      if (id === activeRef.current && diskChangedRef.current) {
        forceFolderWriteRef.current = true;
        diskChangedRef.current = false;
        setDiskChanged(false);
      }
      setMessage(`Saved ${name}`);
      setTick((n) => n + 1);
    }
  }

  function reloadActiveFromDisk() {
    const id = activeRef.current;
    const meta = id ? notesRef.current.find((n) => n.id === id) : null;
    const dir = folderRef.current;
    if (!id || !meta?.diskName || !dir) return;
    const diskName = meta.diskName;
    void dir
      .getFileHandle(diskName)
      .then((handle) => handle.getFile())
      .then(async (file) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const fresh = createSession();
        const looks: Record<string, BlockLook> = {};
        const lower = diskName.toLowerCase();
        if (lower.endsWith(".papel") || lower.endsWith(".quire")) {
          if (!fromPapel(fresh, bytes, looks)) {
            showAlert(`${diskName} is not a Papel file.`);
            return;
          }
        } else {
          const opened = fresh.open_bytes(bytes);
          if (opened.startsWith("err:")) {
            showAlert(opened.slice(4));
            return;
          }
        }
        fresh.mark_clean();
        sessions.set(id, fresh);
        forgetCard(id);
        setNotes((list) =>
          list.map((n) => (n.id === id ? { ...n, looks: Object.keys(looks).length ? looks : undefined } : n)),
        );
        syncAutoTitle(id);
        setSel({ blockId: fresh.first_text_id(), start: 0, end: 0 });
        diskChangedRef.current = false;
        setDiskChanged(false);
        const mtime = await readDiskMtime(dir, diskName);
        lastMtimeRef.current = mtime ?? file.lastModified ?? Date.now();
        setMessage("Reloaded sheet from disk");
        setCardTick((n) => n + 1);
        bump();
      })
      .catch(() => showAlert("Could not reload file from disk."));
  }

  /**
   * Applies a paragraph style or face to one text block. The look is presentation,
   * not content, so it lives on the note meta and is written into each .papel block;
   * it is deliberately not part of the core's undo history.
   */
  function setBlockLook(blockId: number, patch: BlockLook) {
    const id = activeRef.current;
    if (!id) return;
    setNotes((list) =>
      list.map((n) => {
        if (n.id !== id) return n;
        const looks = { ...(n.looks ?? {}) };
        const key = String(blockId);
        const next = { ...(looks[key] ?? {}), ...patch };
        if (!next.font) delete next.font;
        if (!next.style) delete next.style;
        if (!next.align) delete next.align;
        if (next.font || next.style || next.align) looks[key] = next;
        else delete looks[key];
        return { ...n, looks: Object.keys(looks).length ? looks : undefined };
      }),
    );
    sessions.get(id)?.mark_dirty();
    edited();
  }
  async function importBackup(file: File) {
    const text = await file.text();
    const archive = parseArchive(text);
    if (!archive) {
      showAlert("That file is not a Papel backup.");
      return;
    }
    const existing = new Set(notesRef.current.map((n) => n.id));
    const { imported, skipped, notes: incoming } = mergeArchive(archive, existing);
    if (!incoming.length) {
      setMessage(`Imported 0, skipped ${skipped}`);
      return;
    }
    const metas: NoteMeta[] = [];
    const ids: string[] = [];
    for (const note of incoming) {
      const restored = sessionFromArchiveNote(note);
      sessions.set(note.id, restored.session);
      const taken = [...notesRef.current, ...metas].map((n) => n.title);
      metas.push({
        id: note.id,
        title: uniqueTitle(note.title, taken),
        titleAuto: false,
        wrap: note.wrap,
        edited: note.edited ?? Date.now(),
        sourceExt: note.sourceExt,
        looks: Object.keys(restored.looks).length ? restored.looks : undefined,
      });
      ids.push(note.id);
    }
    setNotes((curr) => [...curr, ...metas]);
    setOrder((curr) => [...curr, ...ids]);
    for (const meta of metas) {
      const s = sessions.get(meta.id);
      if (!s) continue;
      void writeNoteToFolder(meta, s).then((disk) => {
        if (disk) setDiskName(meta.id, disk);
      });
    }
    setMessage(`Imported ${imported}, skipped ${skipped}`);
    setTick((n) => n + 1);
  }

  async function openFiles(files: FileList | File[], options?: { allowWithoutFolder?: boolean }) {
    if (folderGate && !options?.allowWithoutFolder) {
      setMessage("Choose a folder first so sheets can be saved.");
      return;
    }
    let first: string | null = null;
    const pending: NoteMeta[] = [];
    for (const file of [...files]) {
      if (!canOpenFile(file.name)) {
        showAlert(`${file.name}: not a type Papel can open.`);
        continue;
      }
      const stem = titleFromFilename(file.name);
      const taken = [...notesRef.current, ...pending].map((n) => n.title);
      const title = uniqueTitle(stem, taken);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const id = crypto.randomUUID();
      const s = createSession();
      const lower = file.name.toLowerCase();
      const sourceExt = extFromFilename(file.name) ?? undefined;
      const plainExt = sourceExt === "papel" || sourceExt === "quire" ? undefined : sourceExt;
      const importedLooks: Record<string, BlockLook> = {};
      if (lower.endsWith(".papel") || lower.endsWith(".quire")) {
        if (!fromPapel(s, bytes, importedLooks)) {
          showAlert(`${file.name} is not a Papel file.`);
          continue;
        }
      } else {
        s.open_bytes(bytes);
      }
      s.mark_clean();
      sessions.set(id, s);
      const meta: NoteMeta = {
        id,
        title,
        wrap: true,
        edited: file.lastModified || Date.now(),
        sourceExt: plainExt,
        looks: Object.keys(importedLooks).length ? importedLooks : undefined,
        titleAuto: false,
      };
      pending.push(meta);
      first = first ?? id;
    }
    if (!pending.length) return;
    setNotes((curr) => [...curr, ...pending]);
    setOrder((curr) => [...curr, ...pending.map((n) => n.id)]);
    setTabFilter(null);
    for (const meta of pending) {
      const s = sessions.get(meta.id);
      if (!s) continue;
      void writeNoteToFolder(meta, s).then((disk) => {
        if (disk) setDiskName(meta.id, disk);
      });
    }
    if (first) activate(first);
  }

  openExternalRef.current = (files) => {
    void openFiles(files, { allowWithoutFolder: true });
  };

  async function insertImageFile(file: File, from: "picker" | "paste" = "picker") {
    if (!session || !activeId) return;
    if (!file.type.startsWith("image/")) {
      showAlert("That file is not an image.");
      return;
    }
    if (file.size > 12_000_000) {
      showAlert("Images over 12 MB are refused.");
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const blockId = selRef.current.blockId || session.first_text_id();
    const at = selRef.current.start;
    const before = new Set(outlineOf(session).filter((i) => i.kind === "image").map((i) => i.id));
    const next = session.insert_image_caret(blockId, at, file.type, bytes);
    if (!next) {
      showAlert("Could not place that image.");
      return;
    }
    const added = outlineOf(session).find((i) => i.kind === "image" && !before.has(i.id));
    if (added) imageUrl(activeId, added.id, session);
    setSel({ blockId: next.block_id, start: next.start, end: next.start });
    setMessage(from === "paste" ? "Image pasted onto the sheet." : "Image inserted");
    touch(activeId);
    bump({ block_id: next.block_id, start: next.start, end: next.end });
  }

  /** Grid-shaped clipboard text becomes a real table after the block it was pasted into. */
  /** Applies or toggles a list style across the selected lines of the active block. */
  function applyList(kind: ListKind) {
    if (!session || !activeId) return;
    const id = sel.blockId || session.first_text_id();
    const text = session.text_of(id);
    const change = applyListStyle(text, sel.start, sel.end, kind);
    // applyListStyle rewrites the whole block but preserves the line count, so the
    // caret's line index is stable across the edit. Keep the caret at the END of that
    // same line (right after a freshly added marker) so the user can type immediately,
    // instead of throwing it to the end of the block.
    const anchor = Math.min(sel.start, sel.end);
    const lineIndex = text.slice(0, anchor).split("\n").length - 1;
    session.edit(id, change.start, change.end, change.insert, false);
    const newLines = change.insert.split("\n");
    let pos = 0;
    for (let i = 0; i < lineIndex && i < newLines.length; i += 1) pos += newLines[i].length + 1;
    pos = Math.min(pos + (newLines[lineIndex]?.length ?? 0), change.insert.length);
    setSel({ blockId: id, start: pos, end: pos });
    setMessage(change.removed ? "List removed" : "List applied");
    touch(activeId);
    bump({ block_id: id, start: pos, end: pos });
  }
  /** One Ctrl+Z has to take a pasted grid away, not one press per cell. */
  function pasteTable(blockId: number, rows: string[][]) {
    if (!session || !activeId) return;
    const cols = rows[0]?.length ?? 0;
    if (cols < 2 || rows.length === 0) return;
    const caret = liveCaret();
    const at = caret.blockId === blockId ? Math.min(caret.start, caret.end) : session.text_of(blockId).length;
    // The split and every cell write are separate core calls, so each one used to record
    // its own undo step: a 3×3 paste needed ten presses to clear. Grouping them makes the
    // whole paste one structural step, and the caret we hand the group is where that one
    // undo has to put the cursor back.
    session.begin_group(blockId, at, at);
    try {
      const placed = splitInsertTable(blockId, at, cols, rows.length);
      if (!placed) return;
      rows.forEach((row, r) => {
        row.forEach((value, c) => {
          if (value) session.table_set_text(placed.tableId, r, c, value);
        });
      });
      setSel({ blockId: placed.belowId, start: 0, end: 0 });
      setMessage(`Pasted ${rows.length} × ${cols} as a table`);
      touch(activeId);
      bump({ block_id: placed.belowId, start: 0, end: 0 });
    } finally {
      session.end_group();
    }
  }

  function selectWholeSheet() {
    if (!session) return;
    setSelectAll(true);
    setMessage("Whole sheet selected");
  }

  /** Clears the whole sheet: text, tables and images, as one visible action. */
  function clearWholeSheet() {
    if (!session || !activeId) return;
    // Same reason as `pasteTable`: clearing a sheet touches every block, and each call
    // records a step on its own. One group keeps "clear the sheet" to one undo.
    const { blockId: caretBlock, start: caretStart, end: caretEnd } = selRef.current;
    session.begin_group(caretBlock || session.first_text_id(), caretStart, caretEnd);
    try {
      for (const item of outlineOf(session)) {
        if (item.kind === "text") {
          const text = session.text_of(item.id);
          if (text.length) session.edit(item.id, 0, text.length, "", false);
        } else if (item.kind === "table") {
          session.delete_table(item.id);
        } else if (item.kind === "image") {
          session.delete_image(item.id);
        }
      }
    } finally {
      session.end_group();
    }
    setSelectAll(false);
    touch(activeId);
    bump({ block_id: session.first_text_id(), start: 0, end: 0 });
  }
  function deleteTable(tableId: number) {
    if (!session || !activeId) return;
    const next = session.delete_table(tableId);
    if (!next) return;
    setCellTarget((prev) => (prev?.tableId === tableId ? null : prev));
    touch(activeId);
    setSel({ blockId: next.block_id, start: next.start, end: next.start });
    bump({ block_id: next.block_id, start: next.start, end: next.end });
  }

  function deleteImage(imageId: number) {
    if (!session || !activeId) return;
    const next = session.delete_image(imageId);
    dropUrls(activeId, imageId);
    setSelectedImage(null);
    touch(activeId);
    if (next) {
      setSel({ blockId: next.block_id, start: next.start, end: next.start });
      bump({ block_id: next.block_id, start: next.start, end: next.end });
    } else bump();
  }

  /** Empty tables can leave on Backspace/Delete; a table with text must not vanish on one key. */
  function tableIsEmpty(tableId: number): boolean {
    if (!session) return false;
    try {
      const data = JSON.parse(session.table_json(tableId)) as { cells?: { t?: string }[] };
      return (data.cells ?? []).every((cell) => !(cell.t ?? "").length);
    } catch {
      return false;
    }
  }

  function focusTableEdge(tableId: number, edge: "first" | "last") {
    const host = document.querySelector<HTMLElement>(`.table-block[data-block-id="${tableId}"]`);
    const cells = host ? [...host.querySelectorAll<HTMLTextAreaElement>("textarea.cell-input")] : [];
    const ta = edge === "first" ? cells[0] : cells[cells.length - 1];
    if (!ta) return;
    ta.focus();
    const pos = edge === "last" ? ta.value.length : 0;
    ta.setSelectionRange(pos, pos);
  }

  function insertDate(style: DateStampStyle = "local") {
    if (!session) return;
    const { blockId: b, start, end } = selRef.current;
    const blockId = b || session.first_text_id();
    const stamp = fileStamp(style);
    const before = start > 0 ? session.text_of(blockId).slice(start - 1, start) : "";
    const insert = before && !/\s/.test(before) ? ` ${stamp}` : stamp;
    session.edit(blockId, start, end, insert, false);
    const pos = start + insert.length;
    setSel({ blockId, start: pos, end: pos });
    touch(activeId);
    bump({ block_id: blockId, start: pos, end: pos });
  }

  /** 1-based index of `hit` among all matches for the current query. */
  function findMatchIndex(query: string, matchCase: boolean, hit: Place): number {
    if (!session) return 0;
    let index = 0;
    for (const item of outlineOf(session).filter((i) => i.kind === "text")) {
      let from = 0;
      const len = session.text_of(item.id).length;
      while (from <= len) {
        const m = session.find(query, matchCase, item.id, from, false);
        if (!m || m.block_id !== item.id) break;
        index += 1;
        if (m.block_id === hit.block_id && m.start === hit.start && m.end === hit.end) return index;
        const next = m.end > from ? m.end : from + 1;
        if (next <= from) break;
        from = next;
      }
    }
    return index;
  }

  /**
   * Splits text block `id` at UTF-16 offset `at`, inserts a table, and returns
   * `{ tableId, belowId }` for the new table and the text block under it.
   * Mirrors image insert: left text | table | right text.
   */
  function splitInsertTable(id: number, at: number, cols: number, rows: number): { tableId: number; belowId: number } | null {
    if (!session) return null;
    const full = session.text_of(id);
    const cut = Math.max(0, Math.min(at, full.length));
    const outlineBefore = outlineOf(session);
    const blockIndex = outlineBefore.findIndex((item) => item.id === id);

    // Caret at the end: keep the classic "table after this block" behaviour.
    if (cut >= full.length) {
      const tableId = session.insert_table(id, cols, rows);
      const outline = outlineOf(session);
      const tIdx = outline.findIndex((item) => item.id === tableId);
      const below = tIdx >= 0 ? outline[tIdx + 1] : undefined;
      return { tableId, belowId: below?.kind === "text" ? below.id : tableId };
    }

    // Caret at the start: insert after the previous block so we do not leave an
    // empty text block above the table.
    if (cut === 0 && blockIndex > 0) {
      const prev = outlineBefore[blockIndex - 1]!;
      const tableId = session.insert_table(prev.id, cols, rows);
      return { tableId, belowId: id };
    }

    const left = full.slice(0, cut);
    const right = full.slice(cut);
    const priorMarks = readMarks(session.marks(id));
    session.edit(id, 0, full.length, left, false);
    const tableId = session.insert_table(id, cols, rows);
    const outline = outlineOf(session);
    const tIdx = outline.findIndex((item) => item.id === tableId);
    const below = tIdx >= 0 ? outline[tIdx + 1] : undefined;
    if (!below || below.kind !== "text") return { tableId, belowId: tableId };
    if (right) {
      session.edit(below.id, 0, 0, right, false);
      for (const mark of priorMarks) {
        if (mark.end <= cut) continue;
        const from = Math.max(mark.start, cut) - cut;
        const to = mark.end - cut;
        if (to <= from) continue;
        if (mark.flags & FLAG.bold) session.apply_style(below.id, from, to, "bold", 1);
        if (mark.flags & FLAG.italic) session.apply_style(below.id, from, to, "italic", 1);
        if (mark.flags & FLAG.underline) session.apply_style(below.id, from, to, "underline", 1);
        if (mark.flags & FLAG.strike) session.apply_style(below.id, from, to, "strike", 1);
        if (mark.ink) session.apply_style(below.id, from, to, "ink", mark.ink);
        if (mark.hl) session.apply_style(below.id, from, to, "hl", mark.hl);
      }
    }
    return { tableId, belowId: below.id };
  }

  /** Inserts a table at the caret, splitting the text block (same as paste image). */
  function insertTable(rows: number, cols: number) {
    if (!session) return;
    // A cell is text, marks, and a fill — not a list of blocks — so a table
    // cannot sit inside it. Place the new table directly under this one
    // instead of using a stale text caret.
    const cell = liveCellTarget();
    if (cell) {
      const tableId = session.insert_table(cell.tableId, cols, rows);
      const outline = outlineOf(session);
      const tIdx = outline.findIndex((item) => item.id === tableId);
      const below = tIdx >= 0 ? outline[tIdx + 1] : undefined;
      const belowId = below?.kind === "text" ? below.id : tableId;
      setCellTarget(null);
      setCellRange(null);
      setSel({ blockId: belowId, start: 0, end: 0 });
      setMessage("A cell holds text, so the new table was placed under this one.");
      touch(activeId);
      bump({ block_id: belowId, start: 0, end: 0 });
      return;
    }
    const { blockId, start, end } = liveCaret();
    const id = blockId || session.first_text_id();
    const at = Math.min(start, end);
    const placed = splitInsertTable(id, at, cols, rows);
    setCellTarget(null);
    if (!placed) return;
    setSel({ blockId: placed.belowId, start: 0, end: 0 });
    touch(activeId);
    bump({ block_id: placed.belowId, start: 0, end: 0 });
  }

  /** Adds or removes `• ` on the lines the selection covers. */
  function toggleBulletList() {
    if (!session) return;
    const { blockId: b, start, end } = selRef.current;
    const blockId = b || session.first_text_id();
    const change = toggleBullets(session.text_of(blockId), start, end);
    session.edit(blockId, change.start, change.end, change.insert, false);
    const pos = change.start + change.insert.length;
    setSel({ blockId, start: pos, end: pos });
    touch(activeId);
    bump({ block_id: blockId, start: pos, end: pos });
  }

  function doUndo(redo: boolean) {
    if (!session) return;
    const next = redo ? session.redo() : session.undo();
    if (!next) return;
    anchor.current = null;
    setSel({ blockId: next.block_id, start: next.start, end: next.start });
    bump({ block_id: next.block_id, start: next.start, end: next.end });
  }

  function findMove(back: boolean) {
    if (!session || !findQuery) {
      setFindStatus("—");
      return;
    }
    const cur = selRef.current;
    const block = anchor.current?.block_id || cur.blockId || session.first_text_id();
    const pos = anchor.current ? (back ? anchor.current.start : anchor.current.end) : back ? cur.start : cur.end;
    let hit = session.find(findQuery, matchCase, block, pos, back);
    if (!hit) {
      const ids = outlineOf(session).filter((i) => i.kind === "text");
      const edge = back ? ids[ids.length - 1] : ids[0];
      if (edge) {
        const from = back ? session.text_of(edge.id).length : 0;
        hit = session.find(findQuery, matchCase, edge.id, from, back);
      }
    }
    const count = session.find_count(findQuery, matchCase);
    if (!hit || count === 0) {
      anchor.current = null;
      setFindStatus("0/0");
      return;
    }
    const place = { block_id: hit.block_id, start: hit.start, end: hit.end };
    anchor.current = place;
    setSel({ blockId: hit.block_id, start: hit.start, end: hit.end });
    const index = findMatchIndex(findQuery, matchCase, place);
    setFindStatus(`${index}/${count}`);
    bump(place);
    // Refocus Find so Enter keeps searching; selection highlight lives on the overlay.
    window.setTimeout(() => findRef.current?.focus(), 0);
  }

  function replaceOne() {
    if (!session || !findQuery) return;
    const hit = anchor.current;
    if (!hit) {
      findMove(false);
      return;
    }
    session.edit(hit.block_id, hit.start, hit.end, repl, false);
    anchor.current = { block_id: hit.block_id, start: hit.start, end: hit.start + repl.length };
    touch(activeId);
    bump(anchor.current);
    findMove(false);
  }

  function replaceAll() {
    if (!session || !findQuery) return;
    const count = session.replace_all(findQuery, repl, matchCase);
    anchor.current = null;
    setFindStatus(count ? `Replaced ${count}.` : "No matches.");
    if (count) touch(activeId);
    bump();
  }

  function jumpLine() {
    if (!session) return;
    const n = Number.parseInt(line, 10);
    if (!Number.isFinite(n)) return;
    const next = session.line_to_caret(n);
    const total = session.metrics(session.first_text_id(), 0)[2] ?? 1;
    if (n > total) setFindStatus(`File has ${total} lines`);
    setSel({ blockId: next.block_id, start: next.start, end: next.start });
    bump({ block_id: next.block_id, start: next.start, end: next.end });
  }

  function openFind() {
    setFindOpen(true);
    window.setTimeout(() => findRef.current?.focus(), 0);
  }

  /**
   * The selection to act on. Reads the focused editor directly instead of trusting the
   * last React state: a mark applied in the same tick as a fresh selection used to act on
   * the previous range and look like nothing happened.
   */
  function liveSelection(): Sel {
    const el = document.activeElement;
    const ce = ceRootFrom(el);
    if (ce) {
      const host = ce.closest<HTMLElement>(".block");
      const blockId = Number(host?.dataset.blockId ?? "");
      const range = readCeSelection(ce);
      if (range && Number.isFinite(blockId) && range.end > range.start) {
        return { blockId, start: range.start, end: range.end };
      }
    }
    if (el instanceof HTMLTextAreaElement && el.classList.contains("editor")) {
      const host = el.closest<HTMLElement>(".block");
      const blockId = Number(host?.dataset.blockId ?? "");
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? start;
      if (Number.isFinite(blockId) && end > start) return { blockId, start, end };
    }
    return selRef.current;
  }

  useLayoutEffect(() => {
    const pending = pageSettleRef.current;
    if (!pending) return;
    pageSettleRef.current = null;
    settlePageCaret(pending.x, pending.y);
    setSel(liveCaret());
  }, [tick]);

  /** Caret (or range) from the focused text editor, including a collapsed caret. */
  function liveCaret(): Sel {
    const el = document.activeElement;
    const ce = ceRootFrom(el);
    if (ce) {
      const host = ce.closest<HTMLElement>(".block");
      const blockId = Number(host?.dataset.blockId ?? "");
      const range = readCeSelection(ce);
      if (range && Number.isFinite(blockId)) return { blockId, start: range.start, end: range.end };
    }
    if (el instanceof HTMLTextAreaElement && el.classList.contains("editor")) {
      const host = el.closest<HTMLElement>(".block");
      const blockId = Number(host?.dataset.blockId ?? "");
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? start;
      if (Number.isFinite(blockId)) return { blockId, start, end };
    }
    return selRef.current;
  }

  /** Live cell under focus, or null when a text editor owns the caret. */
  function liveCellTarget(): CellTarget | null {
    const el = document.activeElement;
    if (ceRootFrom(el)) return null;
    if (el instanceof HTMLTextAreaElement && el.classList.contains("editor")) return null;
    if (el instanceof HTMLTextAreaElement && el.classList.contains("cell-input")) {
      const host = el.closest<HTMLElement>(".table-block");
      const tableId = Number(host?.dataset.blockId ?? "");
      const cells = host ? [...host.querySelectorAll("textarea.cell-input")] : [];
      const index = cells.indexOf(el);
      const cols = Math.max(1, Number(host?.querySelector("table")?.rows[0]?.cells.length ?? 1));
      if (!Number.isFinite(tableId) || index < 0) return cellTarget;
      return {
        tableId,
        row: Math.floor(index / cols),
        col: index % cols,
        start: el.selectionStart ?? 0,
        end: el.selectionEnd ?? 0,
      };
    }
    return cellTarget;
  }

  /** Every non-empty text span on the sheet: text blocks and table cells. */
  function eachSheetSpan(fn: (kind: "text" | "cell", id: number, row: number, col: number, len: number) => void) {
    if (!session) return;
    for (const item of outlineOf(session)) {
      if (item.kind === "text") {
        const len = session.text_of(item.id).length;
        if (len) fn("text", item.id, 0, 0, len);
      } else if (item.kind === "table") {
        let table: { cols: number; cells: { t?: string }[] };
        try {
          table = JSON.parse(session.table_json(item.id)) as { cols: number; cells: { t?: string }[] };
        } catch {
          continue;
        }
        const cols = Math.max(1, table.cols || 1);
        table.cells.forEach((cell, index) => {
          const len = cell.t?.length ?? 0;
          if (!len) return;
          fn("cell", item.id, Math.floor(index / cols), index % cols, len);
        });
      }
    }
  }

  function eachRangeCell(range: CellRange, fn: (row: number, col: number, len: number) => void) {
    if (!session) return;
    let table: { cols: number; cells: { t?: string }[] };
    try {
      table = JSON.parse(session.table_json(range.tableId)) as { cols: number; cells: { t?: string }[] };
    } catch {
      return;
    }
    const cols = Math.max(1, table.cols || 1);
    const r0 = Math.min(range.r0, range.r1);
    const r1 = Math.max(range.r0, range.r1);
    const c0 = Math.min(range.c0, range.c1);
    const c1 = Math.max(range.c0, range.c1);
    for (let row = r0; row <= r1; row += 1) {
      for (let col = c0; col <= c1; col += 1) {
        fn(row, col, table.cells[row * cols + col]?.t?.length ?? 0);
      }
    }
  }

  function applyStyle(kind: string, value: number) {
    if (!session) return;
    if (selectAll) {
      eachSheetSpan((where, id, row, col, len) => {
        if (where === "text") session.apply_style(id, 0, len, kind, value);
        else session.table_style(id, row, col, 0, len, kind, value);
      });
      touch(activeId);
      bump();
      return;
    }
    if (cellRange) {
      eachRangeCell(cellRange, (row, col, len) => {
        if (len) session.table_style(cellRange.tableId, row, col, 0, len, kind, value);
      });
      touch(activeId);
      bump();
      return;
    }
    // Focused table cell takes the style; a focused text editor always wins over a stale cellTarget.
    const cell = liveCellTarget();
    if (cell) {
      const { tableId, row, col, start, end } = cell;
      if (end <= start) {
        setMessage("Select some text first.");
        return;
      }
      if (session.table_style(tableId, row, col, start, end, kind, value)) {
        touch(activeId);
        bump();
      }
      return;
    }
    const { blockId, start, end } = liveSelection();
    if (end <= start) {
      setMessage("Select some text first.");
      return;
    }
    if (session.apply_style(blockId, start, end, kind, value)) touch(activeId);
    bump({ block_id: blockId, start, end });
  }

  function toggleFlag(flag: FlagName) {
    if (!session) return;
    if (selectAll) {
      let any = false;
      let all = true;
      eachSheetSpan((where, id, row, col, len) => {
        any = true;
        const marks = where === "text" ? readMarks(session.marks(id)) : readMarks(session.table_marks(id, row, col));
        if (!rangeHas(marks, 0, len, FLAG[flag])) all = false;
      });
      applyStyle(flag, any && all ? 0 : 1);
      return;
    }
    if (cellRange) {
      let any = false;
      let all = true;
      eachRangeCell(cellRange, (row, col, len) => {
        if (!len) return;
        any = true;
        if (!rangeHas(readMarks(session.table_marks(cellRange.tableId, row, col)), 0, len, FLAG[flag])) all = false;
      });
      applyStyle(flag, any && all ? 0 : 1);
      return;
    }
    const cell = liveCellTarget();
    if (cell) {
      const runs = readMarks(session.table_marks(cell.tableId, cell.row, cell.col));
      const on = rangeHas(runs, cell.start, cell.end, FLAG[flag]);
      applyStyle(flag, on ? 0 : 1);
      return;
    }
    const { blockId, start, end } = liveSelection();
    const on = rangeHas(readMarks(session.marks(blockId)), start, end, FLAG[flag]);
    applyStyle(flag, on ? 0 : 1);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const inEditor =
        (el?.tagName === "TEXTAREA" && el.classList.contains("editor")) || !!ceRootFrom(el);
      // A table cell's textarea holds document content (its edits live in the document
      // undo stack) but is not `.editor`, so it falls into `field` below. Keep it a
      // `field` for Escape/menu purposes, yet still route Ctrl+Z / Ctrl+Y to the
      // document undo and preventDefault — otherwise the browser's native textarea undo
      // reverts only the cell's text and strands the app's marks (BUG-1).
      const inCell = el?.tagName === "TEXTAREA" && el.classList.contains("cell-input");
      const field = el?.tagName === "INPUT" || el?.tagName === "SELECT" || (el?.tagName === "TEXTAREA" && !inEditor);
      const meta = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (e.key === "Escape") {
        if (ask) setAsk(null);
        else if (findOpen) setFindOpen(false);
        else if (view === "focus" && !field) toBoard();
        return;
      }
      if (meta && key === "n") {
        e.preventDefault();
        createNote();
        return;
      }
      if (meta && key === "o") {
        e.preventDefault();
        fileRef.current?.click();
        return;
      }
      if (meta && key === "f") {
        e.preventDefault();
        if (view === "focus") openFind();
        else searchRef.current?.focus();
        return;
      }
      // These shortcuts are advertised on the board as well as inside a sheet.
      // The focus-only return below used to swallow them until a sheet was open.
      if (meta && key === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (meta && key === "p") {
        e.preventDefault();
        window.print();
        return;
      }
      if (meta && e.key === "\\") {
        e.preventDefault();
        setSideCollapsed((v) => !v);
        return;
      }
      if (meta && e.shiftKey && key === "t") {
        const bridge = desktopBridge();
        if (bridge?.setAlwaysOnTop && bridge.isAlwaysOnTop) {
          e.preventDefault();
          void bridge.isAlwaysOnTop().then((on) => {
            void bridge.setAlwaysOnTop?.(!on);
            setMessage(!on ? "Pinned window on top" : "Unpinned window from top");
          });
        }
        return;
      }
      if (view !== "focus") return;
      if (meta && key === "s") {
        e.preventDefault();
        saveNote(activeRef.current);
        return;
      }
      if (meta && key === "g") {
        e.preventDefault();
        openFind();
        return;
      }
      if (meta && key === "h") {
        // Cmd+H hides the app. The macOS menu owns that shortcut.
        if (desktopPlatform() === "macos" && e.metaKey && !e.ctrlKey) return;
        e.preventDefault();
        openFind();
        return;
      }
      if ((inEditor || inCell) && (e.key === "PageDown" || e.key === "PageUp") && !e.shiftKey && !e.altKey && !meta) {
        e.preventDefault();
        const move = pageSheet(e.key === "PageDown" ? 1 : -1);
        if (!move) return;
        const { land } = move;
        if (land.kind === "text") {
          setCellTarget(null);
          setSel({ blockId: land.blockId, start: land.offset, end: land.offset });
          pageSettleRef.current = { x: move.x, y: move.y };
          bump({ block_id: land.blockId, start: land.offset, end: land.offset });
          return;
        }
        const host = document.querySelector<HTMLElement>(`.table-block[data-block-id="${land.tableId}"]`);
        const cells = host ? [...host.querySelectorAll<HTMLTextAreaElement>("textarea.cell-input")] : [];
        const cols = Math.max(1, host?.querySelector("table")?.rows[0]?.cells.length ?? 1);
        const ta = cells[land.row * cols + land.col];
        if (!ta) return;
        ta.focus();
        const pos = Math.min(land.offset, ta.value.length);
        ta.setSelectionRange(pos, pos);
        setCellTarget({ tableId: land.tableId, row: land.row, col: land.col, start: pos, end: pos });
        settlePageCaret(move.x, move.y);
        return;
      }
      if (field) {
        // A focused table cell is document content: give it the document undo/redo and
        // suppress the native textarea undo (see `inCell` above).
        if (inCell && meta && key === "z" && !e.shiftKey) {
          e.preventDefault();
          doUndo(false);
        } else if (inCell && meta && (key === "y" || (key === "z" && e.shiftKey))) {
          e.preventDefault();
          doUndo(true);
        } else if (inCell && meta && !e.altKey) {
          const flag: FlagName | null =
            key === "b" && !e.shiftKey
              ? "bold"
              : key === "i" && !e.shiftKey
                ? "italic"
                : key === "u" && !e.shiftKey
                  ? "underline"
                  : key === "x" && e.shiftKey
                    ? "strike"
                    : null;
          if (flag) {
            e.preventDefault();
            toggleFlag(flag);
          }
        }
        return;
      }
      if (inEditor && (e.key === "Backspace" || e.key === "Delete") && !meta && !e.altKey) {
        const caret = liveCaret();
        if (caret.start === caret.end && session) {
          const outline = outlineOf(session);
          const idx = outline.findIndex((item) => item.id === caret.blockId);
          // Each text block is its own contenteditable, so Backspace at 0 and Delete
          // at the end never see the image or table sitting next to the block.
          if (e.key === "Backspace" && caret.start === 0) {
            const prev = idx > 0 ? outline[idx - 1] : undefined;
            if (prev?.kind === "image") {
              e.preventDefault();
              deleteImage(prev.id);
              return;
            }
            if (prev?.kind === "table") {
              e.preventDefault();
              if (tableIsEmpty(prev.id)) deleteTable(prev.id);
              else focusTableEdge(prev.id, "last");
              return;
            }
          }
          if (e.key === "Delete" && caret.start === session.text_of(caret.blockId).length) {
            const next = idx >= 0 ? outline[idx + 1] : undefined;
            if (next?.kind === "image") {
              e.preventDefault();
              deleteImage(next.id);
              return;
            }
            if (next?.kind === "table") {
              e.preventDefault();
              if (tableIsEmpty(next.id)) deleteTable(next.id);
              else focusTableEdge(next.id, "first");
              return;
            }
          }
        }
      }
      if (inEditor && meta && !e.altKey) {
        const flag: FlagName | null =
          key === "b" && !e.shiftKey
            ? "bold"
            : key === "i" && !e.shiftKey
              ? "italic"
              : key === "u" && !e.shiftKey
                ? "underline"
                : key === "x" && e.shiftKey
                  ? "strike"
                  : null;
        if (flag) {
          e.preventDefault();
          toggleFlag(flag);
          return;
        }
      }
      if (e.key === "F5") {
        e.preventDefault();
        insertDate();
      } else if (meta && key === "z" && !e.shiftKey) {
        e.preventDefault();
        doUndo(false);
      } else if (meta && (key === "y" || (key === "z" && e.shiftKey))) {
        e.preventDefault();
        doUndo(true);
      } else if (meta && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        setZoom((z) => clampZoom(z + 1));
      } else if (meta && e.key === "-") {
        e.preventDefault();
        setZoom((z) => clampZoom(z - 1));
      } else if (meta && e.key === "0") {
        e.preventDefault();
        setZoom(ZOOM_DEFAULT);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (failed) {
    return (
      <div className="desk" data-skin="ink">
        <main className="desk-body">
          <div className="empty-sheet">
            <h2>The sheet did not open</h2>
            <p>{failed}</p>
          </div>
        </main>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="desk" data-skin={skin}>
        <main className="desk-body">
          <p className="boot-line">Opening a fresh sheet…</p>
        </main>
      </div>
    );
  }

  /** Searches every sheet for the strip query; highlights are painted, never stored. */
  function runNoteSearch() {
    const q = query.trim();
    if (!q) {
      setNoteSearch(null);
      return;
    }
    const byNote = new Map<string, NoteHits>();
    let total = 0;
    for (const id of orderRef.current) {
      const sheet = sessions.get(id);
      if (!sheet) continue;
      const textIds = outlineOf(sheet)
        .filter((item) => item.kind === "text")
        .map((item) => item.id);
      const hits = findInNote(sheet, textIds, q);
      if (hits.total > 0) {
        byNote.set(id, hits);
        total += hits.total;
      }
    }
    setNoteSearch({ query: q, byNote });
    if (total === 0) {
      setMessage(`No matches for “${q}”`);
      return;
    }
    const sheets = byNote.size;
    // Nothing to look at here — the board shows no sheet, and this sheet has no match —
    // so open the first sheet that does have one.
    const here = activeRef.current;
    if (view === "board" || !here || !byNote.has(here)) {
      const first = orderRef.current.find((id) => byNote.has(id));
      if (first) {
        activate(first);
        // Opening the sheet must not pull the caret out of the search field: drop the
        // focus handoff `activate` queued for the editor.
        focusRef.current = null;
        const title = notesRef.current.find((n) => n.id === first)?.title ?? "";
        setMessage(`${total} ${total === 1 ? "match" : "matches"} in ${sheets} ${sheets === 1 ? "sheet" : "sheets"} · opened ${title}`);
        return;
      }
    }
    setMessage(`${total} ${total === 1 ? "match" : "matches"} in ${sheets} ${sheets === 1 ? "sheet" : "sheets"}`);
  }

  const metaById = new Map(notes.map((n) => [n.id, n]));
  const infoFor = (id: string) => cardInfo(id, id === activeId ? `a:${cardTick}` : `s:${metaById.get(id)?.edited ?? 0}`);
  // A search only paints while the field still holds the text that was searched: editing
  // or clearing the query takes the yellow away without touching the sheet.
  const search = noteSearch && noteSearch.query === query.trim() ? noteSearch : null;
  const searchHits = new Map<number, Array<{ start: number; end: number }>>();
  if (search && activeId) {
    for (const block of search.byNote.get(activeId)?.blocks ?? []) searchHits.set(block.blockId, block.ranges);
  }
  const allVisible = visibleBoardOrder(order, metaById, sort);
  const visible = allVisible.filter((id) => {
    const meta = metaById.get(id);
    if (!meta) return false;
    if (tabFilter === "pinned") return meta.pinned === true;
    if (tabFilter) return meta.tab === tabFilter;
    return true;
  });
  const canReorder = sort === "manual";
  const unsaved = order.filter((id) => sessions.get(id)?.is_dirty()).length;

  const cardActions: CardActions = {
    open: (id) => activate(id),
    rename,
    save: (id) => saveNote(id),
    newBelow: createNoteBelow,
    duplicate: duplicateNote,
    close: closeNote,
    move: moveNote,
    reorder,
    pin: togglePin,
    setTab: setNoteTab,
    history: (id) => openHistory(id),
    openNewWindow: desktopBridge()?.openNewWindow
      ? (id) => {
          const targetMeta = metaById.get(id);
          const filePath =
            folderPath && targetMeta?.diskName ? joinSavePath(folderPath, targetMeta.diskName) : undefined;
          void desktopBridge()?.openNewWindow?.(filePath).catch(() => showAlert("Could not open a new window."));
        }
      : undefined,
  };

  const blockId = sel.blockId || session?.first_text_id() || 0;
  const metrics = session ? session.metrics(blockId, sel.start) : [1, 1, 1, 0];
  // Which kind of block holds the caret: the toolbar shows Delete table only for one.
  const activeBlock = session ? outlineOf(session).find((item) => item.id === sel.blockId) : undefined;
  const richNow = session ? sessionRich(session) : false;
  const saveExts = note ? saveExtensions({ rich: richNow, sourceExt: note.sourceExt }) : ["papel"];
  const saveExt = saveExts[0] ?? "papel";
  // Prefer live focus so a stale cellTarget after leaving a table does not disable the toolbar.
  const styleCell = liveCellTarget();
  const rest = styleCell
    ? { start: styleCell.start, end: styleCell.end }
    : { start: sel.start, end: sel.end };
  const marksNow = styleCell && session
    ? readMarks(session.table_marks(styleCell.tableId, styleCell.row, styleCell.col))
    : session && sel.end > sel.start
      ? readMarks(session.marks(blockId))
      : [];
  const at = marksNow.find((m) => m.start <= rest.start && m.end > rest.start);
  const styles: StyleState = {
    hasSelection: selectAll || cellRange !== null || rest.end > rest.start,
    active: {
      bold: rangeHas(marksNow, rest.start, rest.end, FLAG.bold),
      italic: rangeHas(marksNow, rest.start, rest.end, FLAG.italic),
      underline: rangeHas(marksNow, rest.start, rest.end, FLAG.underline),
      strike: rangeHas(marksNow, rest.start, rest.end, FLAG.strike),
    },
    ink: at?.ink ?? 0,
    hl: at?.hl ?? 0,
    toggle: toggleFlag,
    setInk: (ink) => applyStyle("ink", ink),
    setHl: (hl) => applyStyle("hl", hl),
    clear: () => applyStyle("clear", 0),
  };
  const find: FindState = {
    open: findOpen,
    query: findQuery,
    setQuery: (v) => {
      setFindQuery(v);
      anchor.current = null;
      // Mid-edit: reset cycle; show total until Enter picks match 1/N.
      if (!v) setFindStatus("—");
      else if (session) {
        const count = session.find_count(v, matchCase);
        setFindStatus(count ? `1/${count}` : "0/0");
      } else setFindStatus("—");
    },
    repl,
    setRepl,
    matchCase,
    setMatchCase,
    line,
    setLine,
    status: findStatus,
    inputRef: findRef,
    move: findMove,
    replaceOne,
    replaceAll,
    jump: jumpLine,
    close: () => setFindOpen(false),
  };
  function currentMarkdown(): string {
    if (!session || !note) return "";
    const blocks = outlineOf(session).map((item) => {
      if (item.kind === "text") {
        return {
          kind: "text" as const,
          text: session.text_of(item.id),
          styles: Array.from(session.line_styles(item.id)),
        };
      }
      if (item.kind === "table") {
        try {
          const parsed = JSON.parse(session.table_json(item.id)) as { cols?: number; cells?: { t?: string }[] };
          return { kind: "table" as const, cols: parsed.cols ?? 0, cells: parsed.cells ?? [] };
        } catch {
          return { kind: "table" as const, cols: 0, cells: [] };
        }
      }
      return { kind: "image" as const };
    });
    return blocksToMarkdown(note.title, blocks);
  }

  function transformActiveChecklist(fn: (text: string) => string, label: string) {
    if (!session) return;
    const bid = sel.blockId || session.first_text_id();
    const cur = session.text_of(bid);
    const next = fn(cur);
    if (next === cur) {
      setMessage("No checklist items to update");
      return;
    }
    session.edit(bid, 0, cur.length, next, false);
    edited();
    setMessage(label);
  }

  const selectionWords = (() => {
    if (!session || sel.end <= sel.start) return 0;
    const text = session.text_of(blockId).slice(sel.start, sel.end).trim();
    return text ? text.split(/\s+/).filter(Boolean).length : 0;
  })();

  const searchSummary = search
    ? (() => {
        let totalHits = 0;
        for (const h of search.byNote.values()) totalHits += h.total;
        return `${totalHits} ${totalHits === 1 ? "match" : "matches"}`;
      })()
    : null;

  const paletteItems: PaletteItem[] = [
    { id: "act:new", label: "New sheet", group: "Action", shortcut: "Ctrl+N", run: createNote },
    { id: "act:board", label: "Go to Board", group: "Action", shortcut: "Esc", run: toBoard },
    { id: "act:side", label: sideCollapsed ? "Show sheet list" : "Hide sheet list", group: "Action", shortcut: "Ctrl+\\", run: () => setSideCollapsed((v) => !v) },
    { id: "act:print", label: "Print / Save as PDF", group: "Action", shortcut: "Ctrl+P", run: () => window.print() },
    { id: "act:bin", label: `Open Bin (${bin.length})`, group: "Action", run: () => setBinOpen(true) },
    { id: "act:dict", label: "Custom autocorrect dictionary", group: "Action", run: openAutocorrectEditor },
    ...templates.map((tpl) => ({
      id: `tpl:${tpl.id}`,
      label: `New from "${tpl.name}"`,
      group: "Template" as const,
      run: () => createFromTemplate(tpl),
    })),
    ...SKINS.map((s) => ({
      id: `skin:${s.id}`,
      label: `Paper: ${s.name}`,
      group: "Paper" as const,
      hint: s.blurb,
      run: () => {
        setFollowSystemTheme(false);
        setSkin(s.id);
      },
    })),
    ...allVisible.map((id) => {
      const m = metaById.get(id);
      return {
        id: `note:${id}`,
        label: m?.title ?? "Untitled",
        group: "Sheet" as const,
        hint: m?.pinned ? "Pinned" : undefined,
        run: () => activate(id),
      };
    }),
  ];

  const sheetActions: SheetActions = {
    back: toBoard,
    rename: (title) => activeId && rename(activeId, title),
    undo: () => doUndo(false),
    redo: () => doUndo(true),
    find: () => (findOpen ? setFindOpen(false) : openFind()),
    date: insertDate,
    image: () => imageRef.current?.click(),
    wrap: toggleWrap,
    save: (ext) => saveNote(activeId, ext),
    copyMarkdown: () => {
      const md = currentMarkdown();
      void navigator.clipboard?.writeText(md).then(
        () => setMessage("Copied sheet as Markdown"),
        () => showAlert("Could not copy Markdown to clipboard."),
      );
    },
    exportMarkdown: () => {
      if (!note) return;
      const md = currentMarkdown();
      const name = safeName(note.title, "md");
      download(name, md, "text/markdown;charset=utf-8");
      setMessage(`Exported ${name}`);
    },
    printSheet: () => window.print(),
    saveTemplate: () => {
      if (!session || !note) return;
      const text = session.export_text();
      const tpl: NoteTemplate = { id: crypto.randomUUID(), name: note.title || "Template", text };
      setTemplates((prev) => [tpl, ...prev.filter((t) => t.name !== tpl.name)].slice(0, 12));
      setMessage(`Saved "${tpl.name}" as template`);
    },
    moveCheckedBottom: () => transformActiveChecklist(moveCheckedToBottom, "Moved checked items to bottom"),
    clearChecked: () => transformActiveChecklist(clearCheckedLines, "Cleared checked items"),
    toggleSide: () => setSideCollapsed((v) => !v),
    encoding: (id) => {
      if (!session) return;
      const result = session.set_encoding(id);
      if (result.startsWith("err:")) {
        showAlert(result.slice(4));
        return;
      }
      const label = ENCODINGS.find(([code]) => code === id)?.[1] ?? id;
      setMessage(`Encoding: ${label}`);
      edited();
    },
    eol: (mode) => {
      if (!session) return;
      session.set_eol(mode);
      setMessage(mode === "lf" ? "Line endings: Unix (LF)" : "Line endings: Windows (CRLF)");
      edited();
    },
    history: () => openHistory(activeId),
    table: insertTable,
    bullets: toggleBulletList,
    close: () => activeId && closeNote(activeId),
    deleteImage,
    deleteTable,
    pasteTable,
    list: applyList,
    zoomIn: () => setZoom((current) => clampZoom(current + 1)),
    zoomOut: () => setZoom((current) => clampZoom(current - 1)),
    look: (blockId, patch) => {
      // A focused table cell takes the block look (e.g. font) on its own table, not
      // whatever text block `sel.blockId` happens to point at (BUG-3). liveCellTarget()
      // is null when a text editor owns the caret, so text blocks are unaffected.
      const cell = liveCellTarget();
      setBlockLook(cell ? cell.tableId : blockId, patch);
    },
    align: (blockId, alignId) => {
      if (!session) return;
      const code = alignId === "center" ? 1 : alignId === "right" ? 2 : 0;
      // Table: align the drag range, else the focused cell (BUG-2). Mirrors the mark
      // actions' cell targeting; table_align records one undo step for the whole range.
      if (cellRange) {
        const r0 = Math.min(cellRange.r0, cellRange.r1);
        const r1 = Math.max(cellRange.r0, cellRange.r1);
        const c0 = Math.min(cellRange.c0, cellRange.c1);
        const c1 = Math.max(cellRange.c0, cellRange.c1);
        session.table_align(cellRange.tableId, r0, c0, r1, c1, code);
        setTick((t) => t + 1);
        return;
      }
      const cell = liveCellTarget();
      if (cell) {
        session.table_align(cell.tableId, cell.row, cell.col, cell.row, cell.col, code);
        setTick((t) => t + 1);
        return;
      }
      // Per-line align is a core paragraph property: align every line the selection
      // touches (collapsed => the caret line), then let the block re-render from core.
      const s = selRef.current;
      const start = s.blockId === blockId ? s.start : 0;
      const end = s.blockId === blockId ? s.end : 0;
      session.align_lines(blockId, start, end, code);
      setTick((t) => t + 1);
    },
    style: (blockId, styleId) => {
      if (!session) return;
      // Per-line paragraph style is a core property: style every line the selection
      // touches (collapsed => the caret line), then re-render from core.
      const s = selRef.current;
      const start = s.blockId === blockId ? s.start : 0;
      const end = s.blockId === blockId ? s.end : 0;
      session.style_lines(blockId, start, end, STYLE_CODES[styleId]);
      setTick((t) => t + 1);
    },
    font: (blockId, fontId) => {
      if (!session) return;
      // A focused table cell takes the face on its own table (block look), mirroring `look`.
      const cell = liveCellTarget();
      if (cell) {
        setBlockLook(cell.tableId, { font: fontId });
        return;
      }
      // Per-line font is a core property: set the face on every line the selection
      // touches (collapsed => the caret line); every other line keeps its own face.
      const s = selRef.current;
      const start = s.blockId === blockId ? s.start : 0;
      const end = s.blockId === blockId ? s.end : 0;
      session.font_lines(blockId, start, end, FONT_CODES[fontId]);
      setTick((t) => t + 1);
    },
  };

  const boardStamp = [
    cardTick,
    visible.join(","),
    allVisible.join(","),
    view === "focus" ? activeId : "",
    skinMeta.edge,
    sort,
    tabFilter ?? "",
    canReorder,
    now,
    notes.map((n) => `${n.title}:${n.edited}:${n.diskName ?? ""}:${n.tab ?? ""}:${n.pinned ? 1 : 0}`).join("|"),
    unsaved,
    folderPath ?? "",
  ].join("?");

  const board = (compact: boolean) => (
    <Board
      stamp={`${compact}?${boardStamp}`}
      ids={compact ? allVisible : visible}
      notes={metaById}
      info={infoFor}
      activeId={view === "focus" ? activeId : null}
      compact={compact}
      edge={skinMeta.edge}
      canReorder={canReorder}
      actions={cardActions}
      now={now}
      savePath={(meta) => {
        if (!folderPath) return null;
        const file = meta.diskName ?? uniqueFileName(
          meta.title,
          defaultSaveExt({ sourceExt: meta.sourceExt }),
          new Set(notes.filter((n) => n.id !== meta.id && n.diskName).map((n) => n.diskName!.toLowerCase())),
        );
        return joinSavePath(folderPath, file);
      }}
    />
  );

  return (
    <div
      className="desk"
      data-skin={skin}
      data-view={view}
      style={{ ["--editor-size" as string]: `${zoom}px` }}
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes("Files")) setDragOverlay(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOverlay(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOverlay(false);
        if (e.dataTransfer.files.length) void openFiles(e.dataTransfer.files);
      }}
    >
      {dragOverlay && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">Drop .papel, .txt, or image files onto the desk</div>
        </div>
      )}
      <HeaderStrip
        view={view}
        current={view === "focus" && note ? note.title : "Board"}
        currentId={view === "focus" ? activeId : null}
        items={order.map((id) => ({
          id,
          title: metaById.get(id)?.title ?? "Untitled",
          dirty: sessions.get(id)?.is_dirty() ?? false,
        }))}
        onBoard={toBoard}
        onSwitch={(id) => activate(id)}
        query={query}
        setQuery={setQuery}
        onGo={runNoteSearch}
        searchRef={searchRef}
        sort={sort}
        setSort={setSort}
        onNew={createNote}
        onOpen={() => fileRef.current?.click()}
        skin={skin}
        setSkin={(next) => {
          setFollowSystemTheme(false);
          setSkin(next);
        }}
        followSystemTheme={followSystemTheme}
        setFollowSystemTheme={setFollowSystemTheme}
        autocorrect={autocorrect}
        setAutocorrect={setAutocorrect}
        onOpenAutocorrect={openAutocorrectEditor}
        onOpenPalette={() => setPaletteOpen(true)}
        searchSummary={searchSummary}
        onClearSearch={() => {
          setQuery("");
          setNoteSearch(null);
        }}
        selectionWords={selectionWords}
        lastBackup={formatLastBackup(lastBackup)}
        onExportZip={() => {
          const archive = buildArchive(notesRef.current, orderRef.current);
          const json = JSON.stringify(archive);
          const bytes = buildZip([
            { name: archiveFileName(), data: new TextEncoder().encode(json) },
          ]);
          download(zipBackupFileName(), bytes, "application/zip");
          setLastBackup(archive.exportedAt);
          setMessage(`Exported zip with ${archive.notes.length} sheets`);
        }}
        onImportBackup={() => backupRef.current?.click()}
        folderSupported={canPickFolder()}
        folderName={folderName}
        folderPath={folderPath}
        onPickFolder={() => {
          void pickSyncFolder()
            .then((handle) => {
              if (!handle) return;
              void linkFolder(handle).then(() => setMessage(`Syncing sheets to ${folderPathOf(handle)}`));
            })
            .catch(() => showAlert("Could not open that folder."));
        }}
        session={session}
        metrics={metrics}
        total={order.length}
        unsaved={unsaved}
        binCount={bin.length}
        onOpenBin={() => setBinOpen(true)}
        versionCount={activeId ? (versions[activeId]?.length ?? 0) : 0}
        onOpenHistory={() => openHistory(activeId)}
        onChanged={() => bump()}
        onMessage={setMessage}
      />

      <main className="desk-body">
        {view === "board" ? (
          order.length === 0 ? (
            <div className="empty-sheet">
              <h2>A blank sheet.</h2>
              <p>Start a sheet, open a file, or drop one anywhere on the desk.</p>
              <button type="button" className="btn primary" onClick={createNote}>
                New sheet
              </button>
            </div>
          ) : (
            <>
              <div className="board-filters" role="toolbar" aria-label="Filter board">
                <button
                  type="button"
                  className={tabFilter === null ? "filter-chip is-on" : "filter-chip"}
                  aria-pressed={tabFilter === null}
                  onClick={() => setTabFilter(null)}
                >
                  All ({order.length})
                </button>
                <button
                  type="button"
                  className={tabFilter === "pinned" ? "filter-chip is-on" : "filter-chip"}
                  aria-pressed={tabFilter === "pinned"}
                  onClick={() => setTabFilter((v) => (v === "pinned" ? null : "pinned"))}
                >
                  Pinned
                </button>
                {TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={tabFilter === tab.id ? "filter-chip is-on" : "filter-chip"}
                    aria-pressed={tabFilter === tab.id}
                    onClick={() => setTabFilter((v) => (v === tab.id ? null : tab.id))}
                  >
                    <span className="filter-dot" style={{ background: tab.color }} aria-hidden="true" />
                    {tab.name}
                  </button>
                ))}
                {templates.length > 0 && (
                  <span className="filter-templates">
                    {templates.slice(0, 3).map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className="filter-chip"
                        onClick={() => createFromTemplate(tpl)}
                        title={`New sheet from template "${tpl.name}"`}
                      >
                        + {tpl.name}
                      </button>
                    ))}
                  </span>
                )}
              </div>
              {visible.length === 0 ? (
                <div className="empty-sheet">
                  <h2>No matching sheets</h2>
                  <p>No cards match the active filter.</p>
                  <button type="button" className="btn primary" onClick={() => setTabFilter(null)}>
                    Show all sheets
                  </button>
                </div>
              ) : (
                board(false)
              )}
            </>
          )
        ) : (
          <div className={sideCollapsed ? "focus is-side-collapsed" : "focus"}>
            {!sideCollapsed && (
              <aside className="side" aria-label="Sheets">
                {allVisible.length ? board(true) : <p className="side-empty">No sheets yet.</p>}
              </aside>
            )}
            {session && note ? (
              <Sheet
                note={note}
                session={session}
                edge={skinMeta.edge}
                pattern={skinMeta.pattern}
                tick={tick}
                focusRef={focusRef}
                autocorrect={autocorrect}
                selectedImage={selectedImage}
                setSelectedImage={setSelectedImage}
                onSelection={(b, start, end) => {
                  setCellTarget(null);
                  setCellRange(null);
                  setSel((prev) =>
                    prev.blockId === b && prev.start === start && prev.end === end ? prev : { blockId: b, start, end },
                  );
                }}
                onEdited={edited}
                onCellSelect={setCellTarget}
                cellRange={cellRange}
                onCellRange={setCellRange}
                onImage={(file) => void insertImageFile(file, "paste")}
                styles={styles}
                find={find}
                findHit={
                  findOpen && sel.end > sel.start
                    ? { blockId: sel.blockId, start: sel.start, end: sel.end }
                    : null
                }
                searchHits={searchHits}
                saveExt={saveExt}
                saveExts={saveExts}
                looks={note.looks ?? {}}
                activeBlockId={sel.blockId ?? null}
                skin={skin}
                sel={sel}
                zoom={zoom}
                sideCollapsed={sideCollapsed}
                diskChanged={diskChanged}
                onReloadFromDisk={reloadActiveFromDisk}
                savePath={
                  folderPath
                    ? joinSavePath(
                        folderPath,
                        note.diskName ??
                          uniqueFileName(
                            note.title,
                            defaultSaveExt({ sourceExt: note.sourceExt }),
                            new Set(
                              notes
                                .filter((n) => n.id !== note.id && n.diskName)
                                .map((n) => n.diskName!.toLowerCase()),
                            ),
                          ),
                      )
                    : null
                }
                activeKind={activeBlock ? activeBlock.kind : null}
                cellTarget={cellTarget}
                selectAll={selectAll}
                onSelectAll={selectWholeSheet}
                onClearSelectAll={() => {
                  setSelectAll(false);
                  setMessage((current) => (current === "Whole sheet selected" ? "" : current));
                }}
                actions={sheetActions}
              />
            ) : (
              <div className="empty-sheet">
                <h2>A blank sheet.</h2>
                <button type="button" className="btn primary" onClick={createNote}>
                  New sheet
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept={FILE_ACCEPT}
        onChange={(e) => {
          if (e.target.files) void openFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={backupRef}
        type="file"
        hidden
        accept={`.${ARCHIVE_EXT},application/json`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importBackup(file);
          e.target.value = "";
        }}
      />
      <input
        ref={imageRef}
        type="file"
        hidden
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void insertImageFile(file);
          e.target.value = "";
        }}
      />


      {paletteOpen && <CommandPalette items={paletteItems} onClose={() => setPaletteOpen(false)} />}

      {autocorrectOpen && (
        <Modal labelledBy="dict-title" className="history-modal" onClose={() => setAutocorrectOpen(false)}>
          <h2 id="dict-title">Custom autocorrect dictionary</h2>
          <p className="history-lede">
            Add words to ignore (comma-separated) or custom replacements (one per line, e.g. <code>btw = by the way</code>).
          </p>
          <label className="field">
            <span>Ignored words</span>
            <input
              type="text"
              className="dict-input"
              placeholder="e.g. teste, vida, kwin"
              value={ignoredWordsText}
              onChange={(e) => setIgnoredWordsText(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Custom replacements (typo = replacement)</span>
            <textarea
              className="dict-area"
              rows={5}
              placeholder={"btw = by the way\nomw = on my way"}
              value={customFixesText}
              onChange={(e) => setCustomFixesText(e.target.value)}
            />
          </label>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setAutocorrectOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn primary" onClick={saveAutocorrectEditor}>
              Save dictionary
            </button>
          </div>
        </Modal>
      )}

      {binOpen && (
        <Modal labelledBy="bin-title" className="history-modal" onClose={() => setBinOpen(false)}>
          <h2 id="bin-title">Bin</h2>
          <p className="history-lede">
            Deleted sheets wait here. Restoring puts the sheet back on the board; deleting it
            from the bin removes it and its file for good.
          </p>
          {bin.length === 0 ? (
            <p className="history-empty">The bin is empty.</p>
          ) : (
            <ul className="history-list">
              {bin.map((entry) => {
                const firstText = entry.note.blocks.find((b) => b.kind === "text");
                const snippet =
                  firstText && firstText.kind === "text"
                    ? firstText.text.replace(/\s+/g, " ").trim().slice(0, 80)
                    : "";
                return (
                  <li key={entry.deletedAt} className="history-row">
                    <div className="history-main">
                      <strong>{entry.note.title || "Untitled"}</strong>
                      {snippet && <span className="history-snippet">{snippet}</span>}
                      <span className="history-meta">
                        Deleted {new Date(entry.deletedAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="history-actions">
                      <button type="button" className="btn" onClick={() => restoreFromBin(entry.deletedAt)}>
                        Restore
                      </button>
                      <button
                        type="button"
                        className="btn danger"
                        onClick={() => {
                          setBinOpen(false);
                          purgeFromBin(entry.deletedAt);
                        }}
                      >
                        Delete for good
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="modal-actions">
            {bin.length > 0 && (
              <button type="button" className="btn danger" onClick={emptyBin}>
                Empty bin…
              </button>
            )}
            <button type="button" className="btn" onClick={() => setBinOpen(false)}>
              Close
            </button>
          </div>
        </Modal>
      )}

      {historyId && (
        <Modal labelledBy="version-history-title" className="history-modal" onClose={() => setHistoryId(null)}>
          <h2 id="version-history-title">Version history</h2>
          <p className="history-lede">
            Versions of {historyNote?.title ?? "this sheet"}, newest first. Papel keeps one on
            every save and at most one every two minutes while you type.
          </p>
          {(versions[historyId] ?? []).length === 0 ? (
            <p className="history-empty">
              No saved versions yet. Save the sheet, or keep editing for a couple of minutes.
            </p>
          ) : (
            <ul className="history-list">
              {[...(versions[historyId] ?? [])].reverse().map((entry) => {
                const preview = versionPreview(entry.papel);
                return (
                  <li key={entry.at} className="history-row">
                    <div className="history-main">
                      <strong>{new Date(entry.at).toLocaleString()}</strong>
                      <span className="history-snippet">{preview.snippet}</span>
                      <span className="history-meta">
                        {preview.words} {preview.words === 1 ? "word" : "words"}
                      </span>
                    </div>
                    <div className="history-actions">
                      <button type="button" className="btn" onClick={() => restoreVersion(entry.at)}>
                        Restore
                      </button>
                      <button type="button" className="btn" onClick={() => deleteVersion(entry.at)}>
                        Delete version
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setHistoryId(null)}>
              Close
            </button>
          </div>
        </Modal>
      )}

      {(alert || message) && (
        <div className={alert ? "toast is-alert" : "toast"} role={alert ? "alert" : "status"}>
          <span>{alert || message}</span>
          {!alert && lastBinnedAt !== null && message.startsWith("Moved ") && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                restoreFromBin(lastBinnedAt);
                setLastBinnedAt(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      {folderGate && canPickFolder() && (
        <Modal labelledBy="folder-gate-title">
          <h2 id="folder-gate-title">Choose a folder for your sheets</h2>
          <p>
            Papel saves every note as a file on your computer. Pick a folder once — new sheets
            (like Untitled 2.papel) appear there automatically, and the app remembers this folder
            next time.
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="btn primary"
              autoFocus
              onClick={() => {
                void (async () => {
                  try {
                    if (folderRef.current && (await verifyFolderPermission(folderRef.current, true))) {
                      await linkFolder(folderRef.current);
                      setMessage(`Syncing sheets to ${folderPathOf(folderRef.current)}`);
                      return;
                    }
                    const handle = await pickSyncFolder();
                    if (handle) {
                      await linkFolder(handle);
                      setMessage(`Syncing sheets to ${folderPathOf(handle)}`);
                    }
                  } catch {
                    showAlert("Could not open that folder.");
                  }
                })();
              }}
            >
              Choose folder…
            </button>
          </div>
        </Modal>
      )}

      {ask && (
        <Modal labelledBy="ask-title" onClose={() => setAsk(null)}>
          <h2 id="ask-title">{ask.title}</h2>
          <p>{ask.body}</p>
          {ask.hardConfirm && (
            <label className="modal-ack">
              <input
                type="checkbox"
                checked={ackDelete}
                autoFocus
                onChange={(e) => setAckDelete(e.target.checked)}
              />
              <span>{ask.ackLabel ?? "Yes, permanently delete this sheet and its file"}</span>
            </label>
          )}
          <div className="modal-actions">
            <button type="button" className={ask.hardConfirm ? "btn" : "btn primary"} autoFocus={ask.hardConfirm ? undefined : true} onClick={() => setAsk(null)}>
              Keep editing
            </button>
            <button
              type="button"
              className={ask.tone === "danger" ? "btn danger" : "btn"}
              disabled={ask.hardConfirm && !ackDelete}
              onClick={() => {
                const run = ask.run;
                setAsk(null);
                run();
              }}
            >
              {ask.confirm}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}


