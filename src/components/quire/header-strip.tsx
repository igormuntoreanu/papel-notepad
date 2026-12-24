import {
  ChevronDown,
  Command,
  FilePlus,
  FolderOpen,
  FolderSync,
  LayoutGrid,
  Minus,
  Pin,
  Search,
  Settings2,
  X,
} from "lucide-react";

/** Windows title-bar glyphs: a hollow square, or two overlapping squares when restored. */
function WinMaximizeIcon() {
  return (
    <svg className="win-glyph" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
      <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function WinRestoreIcon() {
  return (
    <svg className="win-glyph" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
      <path
        d="M3 1.5h5.5v5.5H7.2V2.8H3V1.5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
      />
      <rect x="1.5" y="3" width="5.5" height="5.5" fill="none" stroke="currentColor" strokeWidth="1.15" />
    </svg>
  );
}
import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  desktopBridge,
  desktopDisplay,
  desktopPlatform,
  type ResizeDirection,
} from "@/lib/desktop/bridge";
import { SNAP_LAYOUTS, type SnapRect } from "@/lib/desktop/snap-layouts";
import type { Session } from "@/lib/quire/engine";
import { tornClip } from "@/lib/quire/torn";
import { ENCODINGS, SKINS, type SkinId } from "@/lib/quire/text";
import type { SortMode } from "@/lib/quire/persist";
import { APP_VERSION } from "@/lib/version";
import { DropMenu } from "./drop-menu";

const HEADER_CLIP = tornClip("papel-header", 5, { bottom: true }, 40);
const RESIZE_EDGES: ResizeDirection[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
const NO_DRAG_SELECTOR =
  ".strip-no-drag, button, input, select, textarea, a, label, [role='menu'], [role='menuitem']";
const CORE_SKIN_IDS = new Set<SkinId>(["sulphite", "paper", "ink", "carbon", "blueprint", "terminal"]);

export type SwitchItem = { id: string; title: string; dirty: boolean };

export function HeaderStrip({
  view,
  current,
  currentId,
  items,
  onBoard,
  onSwitch,
  query,
  setQuery,
  onGo,
  searchRef,
  sort,
  setSort,
  onNew,
  onOpen,
  skin,
  setSkin,
  followSystemTheme,
  setFollowSystemTheme,
  autocorrect,
  setAutocorrect,
  onOpenAutocorrect,
  onOpenPalette,
  searchSummary,
  onClearSearch,
  selectionWords,
  lastBackup,
  onExportZip,
  onImportBackup,
  folderSupported,
  folderName,
  folderPath,
  onPickFolder,
  session,
  metrics,
  total,
  unsaved,
  binCount,
  onOpenBin,
  versionCount,
  onOpenHistory,
  onChanged,
  onMessage,
}: {
  view: "board" | "focus";
  current: string;
  currentId: string | null;
  items: SwitchItem[];
  onBoard: () => void;
  onSwitch: (id: string) => void;
  query: string;
  setQuery: (v: string) => void;
  onGo: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
  sort: SortMode;
  setSort: (v: SortMode) => void;
  onNew: () => void;
  onOpen: () => void;
  skin: SkinId;
  setSkin: (v: SkinId) => void;
  followSystemTheme: boolean;
  setFollowSystemTheme: (v: boolean) => void;
  autocorrect: boolean;
  setAutocorrect: (v: boolean) => void;
  onOpenAutocorrect: () => void;
  onOpenPalette: () => void;
  searchSummary: string | null;
  onClearSearch: () => void;
  selectionWords: number;
  lastBackup: string | null;
  onExportZip: () => void;
  onImportBackup: () => void;
  folderSupported: boolean;
  folderName: string | null;
  folderPath: string | null;
  onPickFolder: () => void;
  session: Session | null;
  metrics: ArrayLike<number>;
  total: number;
  unsaved: number;
  binCount: number;
  onOpenBin: () => void;
  versionCount: number;
  onOpenHistory: () => void;
  onChanged: () => void;
  onMessage: (m: string) => void;
}) {
  const bridge = desktopBridge();
  const isDesktop = bridge !== null;
  const platform = desktopPlatform();
  const display = desktopDisplay();

  const [appVersion, setAppVersion] = useState(APP_VERSION);
  const [maximized, setMaximized] = useState(false);
  const [pinnedOnTop, setPinnedOnTop] = useState(false);
  const [moreSkins, setMoreSkins] = useState(!CORE_SKIN_IDS.has(skin));
  const [snapAllowed, setSnapAllowed] = useState(display !== "wayland");
  const [snapOpen, setSnapOpen] = useState(false);
  const [snapBox, setSnapBox] = useState({ top: 0, right: 8 });
  const maxBtnRef = useRef<HTMLButtonElement>(null);
  const snapPanelRef = useRef<HTMLDivElement>(null);
  const snapOpenTimer = useRef<number | null>(null);
  const snapCloseTimer = useRef<number | null>(null);
  const snapCooldownUntil = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const canSnap = typeof bridge?.snap === "function" && snapAllowed;
  const useNativeDragAttr = isDesktop && typeof bridge?.startDrag !== "function";
  const canResizeEdges =
    isDesktop && platform === "linux" && !maximized && typeof bridge?.startResizeDrag === "function";

  function clearSnapTimers() {
    if (snapOpenTimer.current !== null) window.clearTimeout(snapOpenTimer.current);
    if (snapCloseTimer.current !== null) window.clearTimeout(snapCloseTimer.current);
    snapOpenTimer.current = null;
    snapCloseTimer.current = null;
  }

  function placeSnap() {
    const rect = maxBtnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const panelWidth = Math.min(566, window.innerWidth - 16);
    const besideButton = Math.max(8, window.innerWidth - rect.right);
    const onScreen = Math.max(8, window.innerWidth - panelWidth - 8);
    setSnapBox({
      top: rect.bottom + 4,
      right: Math.min(besideButton, onScreen),
    });
    setSnapOpen(true);
  }

  function pointerOnMax(x: number, y: number) {
    const rect = maxBtnRef.current?.getBoundingClientRect();
    if (!rect) return false;
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function armSnapOpen() {
    if (!canSnap) return;
    if (Date.now() < snapCooldownUntil.current) return;
    if (snapCloseTimer.current !== null) window.clearTimeout(snapCloseTimer.current);
    snapCloseTimer.current = null;
    if (snapOpen) return;
    // A second move must not restart the wait, or a resting pointer never opens the flyout.
    if (snapOpenTimer.current !== null) return;
    snapOpenTimer.current = window.setTimeout(() => {
      snapOpenTimer.current = null;
      if (maxBtnRef.current?.matches(":hover") || pointerOnMax(pointerRef.current.x, pointerRef.current.y)) {
        placeSnap();
      }
    }, 400);
  }

  function armSnapClose() {
    if (snapOpenTimer.current !== null) {
      window.clearTimeout(snapOpenTimer.current);
      snapOpenTimer.current = null;
    }
    if (snapCloseTimer.current !== null) window.clearTimeout(snapCloseTimer.current);
    snapCloseTimer.current = window.setTimeout(() => {
      snapCloseTimer.current = null;
      setSnapOpen(false);
    }, 280);
  }

  useEffect(() => {
    if (!snapOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSnapOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (maxBtnRef.current?.contains(target) || snapPanelRef.current?.contains(target)) return;
      setSnapOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [snapOpen]);

  useEffect(() => () => clearSnapTimers(), []);

  // WebKitGTK does not deliver mouseenter on the frameless title bar, and a
  // native title tooltip covers the button. Track the pointer on the window
  // and open the layouts once it has stayed on Maximize.
  useEffect(() => {
    if (!canSnap) return;
    const onMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
      if (pointerOnMax(event.clientX, event.clientY)) {
        armSnapOpen();
        return;
      }
      if (snapOpenTimer.current !== null) {
        window.clearTimeout(snapOpenTimer.current);
        snapOpenTimer.current = null;
      }
      const panel = snapPanelRef.current?.getBoundingClientRect();
      const onPanel =
        !!panel &&
        event.clientX >= panel.left &&
        event.clientX <= panel.right &&
        event.clientY >= panel.top &&
        event.clientY <= panel.bottom;
      if (snapOpen && !onPanel) armSnapClose();
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      window.removeEventListener("pointermove", onMove);
    };
  }, [canSnap, snapOpen]);

  async function applySnap(rect: SnapRect) {
    if (!bridge?.snap) return;
    clearSnapTimers();
    // Avoid immediately reopening the flyout if the resized window moves Maximize under the cursor.
    snapCooldownUntil.current = Date.now() + 700;
    setSnapOpen(false);
    try {
      await bridge.snap(rect);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : "Could not snap window.");
    }
    setMaximized(await bridge.isMaximized());
  }

  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    void bridge.appVersion().then((v) => {
      if (!cancelled && v) setAppVersion(v);
    });
    void bridge.isMaximized().then((v) => {
      if (!cancelled) setMaximized(v);
    });
    if (typeof bridge.isAlwaysOnTop === "function") {
      void bridge
        .isAlwaysOnTop()
        .then((v) => {
          if (!cancelled) setPinnedOnTop(Boolean(v));
        })
        .catch(() => undefined);
    }
    if (typeof bridge.canSnap === "function") {
      void bridge
        .canSnap()
        .then((allowed) => {
          if (cancelled) return;
          const ok = Boolean(allowed);
          setSnapAllowed(ok);
          if (!ok) {
            clearSnapTimers();
            setSnapOpen(false);
          }
        })
        .catch(() => undefined);
    }
    let resizeTimer: number | null = null;
    const onResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        void bridge
          .isMaximized()
          .then((v) => {
            if (!cancelled) setMaximized(v);
          })
          .catch(() => undefined);
      }, 100);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelled = true;
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
    };
  }, [bridge]);

  /**
   * The note search: one small field in the status row, its loupe doubling as the submit
   * button. Enter and the loupe do the same thing — search every sheet and paint the
   * matches (see `runNoteSearch` in the app).
   */
  const searchField = (
    <form
      className="strip-search strip-no-drag"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onGo();
      }}
    >
      <span className="field-box">
        <input
          ref={searchRef}
          type="search"
          value={query}
          placeholder="Search notes"
          aria-label="Search notes"
          title="Search every sheet (Enter)"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.stopPropagation();
              setQuery("");
            }
          }}
        />
        <button type="submit" className="strip-search-go" aria-label="Search notes" title="Search every sheet (Enter)">
          <Search aria-hidden="true" />
        </button>
      </span>
      {searchSummary && (
        <span className="search-pill" role="status">
          <span>{searchSummary}</span>
          <button
            type="button"
            className="search-pill-clear"
            aria-label="Clear search"
            title="Clear search (Escape)"
            onClick={onClearSearch}
          >
            <X aria-hidden="true" />
          </button>
        </span>
      )}
    </form>
  );

  const coreSkins = SKINS.filter((item) => CORE_SKIN_IDS.has(item.id));
  const extraSkins = SKINS.filter((item) => !CORE_SKIN_IDS.has(item.id));

  return (
    <header
      className="strip"
      data-view={view}
      data-desktop={isDesktop ? "on" : "off"}
      data-os={platform ?? undefined}
      data-tauri-drag-region={useNativeDragAttr ? true : undefined}
      onMouseDown={(event) => {
        if (!isDesktop || !bridge || event.button !== 0) return;
        const target =
          event.target instanceof Element ? event.target : (event.target as Node | null)?.parentElement ?? null;
        if (!target || target.closest(NO_DRAG_SELECTOR)) return;
        if (event.detail === 2) {
          event.preventDefault();
          void bridge.toggleMaximize().then(async () => {
            setMaximized(await bridge.isMaximized());
          });
          return;
        }
        if (typeof bridge.startDrag === "function") {
          event.preventDefault();
          void bridge.startDrag().catch(() => undefined);
        }
      }}
    >
      <div className="strip-paper" data-tauri-drag-region={useNativeDragAttr ? true : undefined}>
        <div className="strip-bg" style={{ clipPath: HEADER_CLIP }} aria-hidden="true" />
        <div className="strip-top" data-tauri-drag-region={useNativeDragAttr ? true : undefined}>
          <span className="brand-name">
            Papel <span className="brand-ver">(v{appVersion})</span>
          </span>
          <DropMenu
            className="variant strip-no-drag"
            ariaLabel="Switch sheet"
            title="Switch sheet"
            label={
              <>
                <span className="variant-label">{current}</span>
                <ChevronDown aria-hidden="true" />
              </>
            }
            items={
              <>
                {items.length === 0 && <p className="menu-note">No sheets yet.</p>}
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={view === "focus" && item.id === currentId ? "menu-item is-on" : "menu-item"}
                    onClick={() => onSwitch(item.id)}
                  >
                    <span className="menu-title">{item.title}</span>
                    {item.dirty && <span className="dirty" aria-label="Unsaved" />}
                  </button>
                ))}
              </>
            }
          />
          <div className="strip-status" aria-live="polite">
            {view === "focus" && session ? (
              <>
                <span title="Current line and column">
                  Ln {metrics[0]}, Col {metrics[1]}
                </span>
                <span title="Character count in this sheet">{metrics[3]} chars</span>
                {selectionWords > 0 && (
                  <span className="strip-sel-count" title="Words in current selection">
                    {selectionWords} {selectionWords === 1 ? "word" : "words"} selected
                  </span>
                )}
                <span className="strip-sep" aria-hidden="true">
                  |
                </span>
                {searchField}
              </>
            ) : (
              <>
                <span title="Sheets on the board">
                  {total} {total === 1 ? "sheet" : "sheets"}
                </span>
                {unsaved > 0 && (
                  <span title="Sheets not yet saved to a downloaded file">{unsaved} unsaved</span>
                )}
                <span className="strip-sep" aria-hidden="true">
                  |
                </span>
                {searchField}
              </>
            )}
          </div>
          <button
            type="button"
            className="tool strip-no-drag"
            onClick={onOpenPalette}
            aria-label="Command palette"
            title="Command palette (Ctrl+K)"
          >
            <Command />
          </button>
          <button
            type="button"
            className={`tool strip-no-drag${view === "board" ? " is-on" : ""}`}
            onClick={onBoard}
            aria-label="Board"
            title="Board"
            aria-pressed={view === "board"}
          >
            <LayoutGrid />
            <span className="tool-label">Board</span>
          </button>
          <button
            type="button"
            className="tool strip-no-drag"
            onClick={onNew}
            aria-label="New sheet"
            title="New sheet (Ctrl+N)"
          >
            <FilePlus />
            <span className="tool-label">New</span>
          </button>
          <button
            type="button"
            className="tool strip-no-drag"
            onClick={onOpen}
            aria-label="Open file"
            title="Open file (Ctrl+O)"
          >
            <FolderOpen />
          </button>
          <DropMenu
            className="tool strip-no-drag"
            ariaLabel="Settings"
            title="Paper, typing, folder and backup"
            label={<Settings2 />}
            align="end"
            items={
              <div className="settings">
                <p className="menu-heading">Paper</p>
                <div className="skin-grid" role="group" aria-label="Core paper skins">
                  {coreSkins.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={item.id === skin ? "skin-tile is-on" : "skin-tile"}
                      title={`${item.name} — ${item.blurb}`}
                      aria-pressed={item.id === skin}
                      onClick={() => setSkin(item.id)}
                    >
                      <span className="swatch" data-skin={item.id} aria-hidden="true" />
                      <span>{item.name}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="menu-item menu-disclosure"
                  data-keep-open="true"
                  aria-expanded={moreSkins}
                  onClick={() => setMoreSkins((v) => !v)}
                >
                  <span>{moreSkins ? "Hide extra papers" : "More papers (6)"}</span>
                  <ChevronDown className={moreSkins ? "is-open" : undefined} aria-hidden="true" />
                </button>
                {moreSkins && (
                  <div className="skin-grid" role="group" aria-label="Paper shop skins">
                    {extraSkins.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={item.id === skin ? "skin-tile is-on" : "skin-tile"}
                        title={`${item.name} — ${item.blurb}`}
                        aria-pressed={item.id === skin}
                        onClick={() => setSkin(item.id)}
                      >
                        <span className="swatch" data-skin={item.id} aria-hidden="true" />
                        <span>{item.name}</span>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={followSystemTheme}
                  className={followSystemTheme ? "menu-item is-on" : "menu-item"}
                  onClick={() => setFollowSystemTheme(!followSystemTheme)}
                >
                  <span className="check" aria-hidden="true">{followSystemTheme ? "✓" : ""}</span>
                  Follow system light / dark
                </button>
                <div className="menu-sep" role="separator" />
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={autocorrect}
                  className={autocorrect ? "menu-item is-on" : "menu-item"}
                  onClick={() => setAutocorrect(!autocorrect)}
                >
                  <span className="check" aria-hidden="true">{autocorrect ? "✓" : ""}</span>
                  Autocorrect English typos
                </button>
                <button type="button" className="menu-item" onClick={onOpenAutocorrect}>
                  Custom autocorrect dictionary…
                </button>
                <label className="menu-field">
                  <span>Board order</span>
                  <span className="field-box select-box">
                    <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)}>
                      <option value="recent">Last edited</option>
                      <option value="title">Title</option>
                      <option value="tab">Tab colour</option>
                      <option value="manual">Manual (drag)</option>
                    </select>
                    <ChevronDown aria-hidden="true" />
                  </span>
                </label>
                {session && (
                  <details className="menu-details">
                    <summary>Advanced file options</summary>
                    <label className="menu-field">
                      <span>Encoding</span>
                      <span className="field-box select-box">
                        <select
                          value={session.encoding()}
                          onChange={(e) => {
                            const id = e.target.value;
                            const result = session.set_encoding(id);
                            const label = e.target.selectedOptions[0]?.textContent ?? id;
                            onMessage(result.startsWith("err:") ? result.slice(4) : `Encoding: ${label}`);
                            onChanged();
                          }}
                        >
                          {ENCODINGS.map(([id, label]) => (
                            <option key={id} value={id}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown aria-hidden="true" />
                      </span>
                    </label>
                    <label className="menu-field">
                      <span>Line endings</span>
                      <span className="field-box select-box">
                        <select
                          value={session.eol()}
                          onChange={(e) => {
                            session.set_eol(e.target.value);
                            onChanged();
                          }}
                        >
                          <option value="lf">Unix (LF)</option>
                          <option value="crlf">Windows (CRLF)</option>
                        </select>
                        <ChevronDown aria-hidden="true" />
                      </span>
                    </label>
                  </details>
                )}
                <div className="menu-sep" role="separator" />
                <p className="menu-heading">History</p>
                <button type="button" className="menu-item" onClick={onOpenBin}>
                  <span>Bin… ({binCount})</span>
                </button>
                {session && (
                  <button type="button" className="menu-item" onClick={onOpenHistory}>
                    <span>Version history… ({versionCount})</span>
                  </button>
                )}
                <div className="menu-sep" role="separator" />
                <p className="menu-heading">Folder & backup</p>
                {folderSupported ? (
                  folderName ? (
                    <>
                      <p className="menu-note">
                        <FolderSync aria-hidden="true" className="menu-inline-icon" /> Syncing to {folderPath ?? folderName}
                      </p>
                      <button type="button" className="menu-item" onClick={onPickFolder}>
                        Change folder…
                      </button>
                    </>
                  ) : (
                    <button type="button" className="menu-item" onClick={onPickFolder}>
                      Choose folder…
                    </button>
                  )
                ) : (
                  <p className="menu-note">Folder sync needs Chrome or Edge. Use Export zip on this browser.</p>
                )}
                <button type="button" className="menu-item" onClick={onExportZip}>
                  Export zip…
                </button>
                <button type="button" className="menu-item" onClick={onImportBackup}>
                  Import backup…
                </button>
                {lastBackup && <p className="menu-note">Last backup: {lastBackup}</p>}
              </div>
            }
          />
          {isDesktop && bridge && (
            <div className="win-controls strip-no-drag" role="group" aria-label="Window">
              {typeof bridge.setAlwaysOnTop === "function" && (
                <button
                  type="button"
                  className={pinnedOnTop ? "win-btn is-on" : "win-btn"}
                  aria-label={pinnedOnTop ? "Unpin window from top" : "Keep window on top"}
                  aria-pressed={pinnedOnTop}
                  title={pinnedOnTop ? "Pinned on top (Ctrl+Shift+T)" : "Keep window on top (Ctrl+Shift+T)"}
                  onClick={() => {
                    const next = !pinnedOnTop;
                    setPinnedOnTop(next);
                    void bridge.setAlwaysOnTop?.(next).catch(() => setPinnedOnTop(!next));
                  }}
                >
                  <Pin />
                </button>
              )}
              {platform !== "macos" && <span className="win-sep" aria-hidden="true" />}
              {platform !== "macos" && (
                <button
                  type="button"
                  className="win-btn"
                  aria-label="Minimize"
                  title="Minimize"
                  onClick={() => void bridge.minimize()}
                >
                  <Minus />
                </button>
              )}
              <button
                ref={maxBtnRef}
                type="button"
                className="win-btn"
                aria-label={maximized ? "Restore" : "Maximize"}
                aria-haspopup={canSnap ? "menu" : undefined}
                aria-expanded={canSnap ? snapOpen : undefined}
                title={canSnap ? undefined : maximized ? "Restore" : "Maximize"}
                onClick={() => {
                  setSnapOpen(false);
                  void bridge.toggleMaximize().then(async () => {
                    setMaximized(await bridge.isMaximized());
                  });
                }}
                onContextMenu={(event) => {
                  if (!canSnap) return;
                  event.preventDefault();
                  event.stopPropagation();
                  clearSnapTimers();
                  placeSnap();
                }}
                onPointerEnter={armSnapOpen}
                onPointerLeave={() => {
                  if (maxBtnRef.current?.matches(":hover")) return;
                  armSnapClose();
                }}
              >
                {maximized ? <WinRestoreIcon /> : <WinMaximizeIcon />}
              </button>
              {snapOpen &&
                canSnap &&
                createPortal(
                  <div
                    ref={snapPanelRef}
                    className="snap-flyout strip-no-drag"
                    role="menu"
                    aria-label="Snap layouts"
                    style={{ top: snapBox.top, right: snapBox.right }}
                    onPointerEnter={() => {
                      if (snapCloseTimer.current !== null) window.clearTimeout(snapCloseTimer.current);
                      snapCloseTimer.current = null;
                    }}
                    onPointerLeave={armSnapClose}
                  >
                    {SNAP_LAYOUTS.map((layout) => (
                      <div key={layout.id} className="snap-layout" role="group" aria-label={layout.label}>
                        {layout.zones.map((zone) => (
                          <button
                            key={zone.id}
                            type="button"
                            className="snap-zone"
                            role="menuitem"
                            title={zone.label}
                            aria-label={zone.label}
                            style={{
                              left: `${zone.rect.x * 100}%`,
                              top: `${zone.rect.y * 100}%`,
                              width: `${zone.rect.w * 100}%`,
                              height: `${zone.rect.h * 100}%`,
                            }}
                            onClick={() => void applySnap(zone.rect)}
                          />
                        ))}
                      </div>
                    ))}
                  </div>,
                  maxBtnRef.current?.closest(".desk") ?? document.body,
                )}
              {platform !== "macos" && (
                <button
                  type="button"
                  className="win-btn win-close"
                  aria-label="Close"
                  title="Close"
                  onClick={() => void bridge.close()}
                >
                  <X />
                </button>
              )}
            </div>
          )}
        </div>

      </div>
      {canResizeEdges &&
        bridge?.startResizeDrag &&
        createPortal(
          <>
            {RESIZE_EDGES.map((dir) => (
              <div
                key={dir}
                className={`win-resize-edge win-resize-${dir}`}
                aria-hidden="true"
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  event.stopPropagation();
                  void bridge.startResizeDrag?.(dir).catch(() => undefined);
                }}
              />
            ))}
          </>,
          document.body,
        )}
    </header>
  );
}
