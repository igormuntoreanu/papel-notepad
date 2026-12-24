import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  LayoutGrid,
  Bold,
  Eraser,
  ImagePlus,
  Italic,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  Redo2,
  Save,
  Search,
  SlidersHorizontal,
  Strikethrough,
  Table2,
  Trash2,
  ChevronDown,
  CalendarDays,
  Underline,
  Undo2,
  WrapText,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useState, type KeyboardEvent, type MutableRefObject, type ReactNode, type RefObject } from "react";
import type { Session } from "@/lib/quire/engine";
import { HIGHLIGHTERS, INKS, type FlagName } from "@/lib/quire/marks";
import type { ListKind } from "@/lib/quire/lists";
import {
  ALIGNMENTS,
  CODE_FONTS,
  CODE_STYLES,
  DEFAULT_FONT,
  DEFAULT_STYLE,
  STYLE_SIZES,
  FONTS,
  TEXT_STYLES,
  fontName,
  styleName,
  type AlignId,
  type BlockLook,
  type FontId,
  type StyleId,
} from "@/lib/quire/typefaces";
import { ENCODINGS, type DateStampStyle, type SkinId } from "@/lib/quire/text";
import { tornClip } from "@/lib/quire/torn";
import { TextBlockCE } from "./text-block-ce";
import { TableBlock, type CellRange, type CellTarget } from "./table-block";
import { DropMenu } from "./drop-menu";
import { imageUrl, outlineOf, type NoteMeta, type Place } from "./store";

const SHEET_CLIP = tornClip("papel-sheet", 6, undefined, 40);
const SHEET_UNDER = tornClip("papel-sheet-under", 8, undefined, 40);

/** 8 × 8 grid of rows/cols, built once: the picker only mounts while open. */
const PICKER_CELLS = Array.from({ length: 64 }, (_, i) => ({
  rows: Math.floor(i / 8) + 1,
  cols: (i % 8) + 1,
}));

function TablePicker({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [size, setSize] = useState({ rows: 3, cols: 3 });
  return (
    <div className="table-picker">
      <p className="table-picker-size">
        {size.rows} × {size.cols}
      </p>
      <div className="table-picker-grid" onMouseLeave={() => setSize({ rows: 3, cols: 3 })}>
        {PICKER_CELLS.map(({ rows, cols }) => {
          const on = rows <= size.rows && cols <= size.cols;
          return (
            <button
              key={`${rows}-${cols}`}
              type="button"
              className={on ? "pick-cell is-on" : "pick-cell"}
              aria-label={`Insert a ${rows} by ${cols} table`}
              onMouseEnter={() => setSize({ rows, cols })}
              onFocus={() => setSize({ rows, cols })}
              onClick={() => onPick(rows, cols)}
            />
          );
        })}
      </div>
      <p className="table-picker-hint">Insert table</p>
    </div>
  );
}

export type FindState = {
  open: boolean;
  query: string;
  setQuery: (v: string) => void;
  repl: string;
  setRepl: (v: string) => void;
  matchCase: boolean;
  setMatchCase: (v: boolean) => void;
  line: string;
  setLine: (v: string) => void;
  status: string;
  inputRef: RefObject<HTMLInputElement | null>;
  move: (back: boolean) => void;
  replaceOne: () => void;
  replaceAll: () => void;
  jump: () => void;
  close: () => void;
};

export type StyleState = {
  hasSelection: boolean;
  active: Record<FlagName, boolean>;
  ink: number;
  hl: number;
  toggle: (flag: FlagName) => void;
  setInk: (ink: number) => void;
  setHl: (hl: number) => void;
  clear: () => void;
};

export type SheetActions = {
  back: () => void;
  rename: (title: string) => void;
  undo: () => void;
  redo: () => void;
  find: () => void;
  date: (style?: DateStampStyle) => void;
  image: () => void;
  wrap: () => void;
  /** Larger / smaller text, clamped by the app (Ctrl+wheel does the same). */
  zoomIn: () => void;
  zoomOut: () => void;
  save: (ext?: string) => void;
  /** Changes the open sheet's file encoding (UTF-8, Windows-1252, …). */
  encoding: (id: string) => void;
  /** Changes the open sheet's line endings. */
  eol: (mode: "lf" | "crlf") => void;
  /** Opens the sheet's version history. */
  history: () => void;
  close: () => void;
  deleteImage: (id: number) => void;
  /** Removes a table block; one undo brings it back. */
  deleteTable: (id: number) => void;
  /** Turns grid-shaped clipboard text into a table after the given block. */
  pasteTable: (blockId: number, rows: string[][]) => void;
  /** Applies or toggles a list style on the selected lines. */
  list: (kind: ListKind) => void;
  table: (rows: number, cols: number) => void;
  bullets: () => void;
  /** Sets the face and/or paragraph style of one text block. */
  look: (blockId: number, patch: BlockLook) => void;
  /** Aligns the selected lines (or the caret line) - per line via the core, or per block. */
  align: (blockId: number, align: AlignId) => void;
  /** Styles the selected lines (or the caret line) - per line via the core, or per block. */
  style: (blockId: number, style: StyleId) => void;
  /** Sets the font of the selected lines (or the caret line) - per line via the core, or per block. */
  font: (blockId: number, font: FontId) => void;
  /** Markdown export / copy, print, templates, checklist cleanup, side toggle. */
  copyMarkdown: () => void;
  exportMarkdown: () => void;
  printSheet: () => void;
  saveTemplate: () => void;
  moveCheckedBottom: () => void;
  clearChecked: () => void;
  toggleSide: () => void;
};

/**
 * Selection mark for a menu row (FB-36).
 *
 * These used to be written as `{on ? " ✓" : ""}` straight into the row's children,
 * which put the glyph inside the accessible name — so a screen reader announced
 * "Word wrap check" and the mark drifted with label length. Rendered as a trailing,
 * `aria-hidden` flex child instead: the name stays the label, and CSS parks it in
 * the row's flex gutter. State is already carried by `aria-checked` wherever the
 * row is a real menuitemradio/menuitemcheckbox.
 */
function Tick({ on }: { on: boolean }) {
  return (
    <span className="menu-tick" aria-hidden="true">
      {on ? "✓" : ""}
    </span>
  );
}

/** Toolbar buttons that must not steal focus (and the selection) from the editor. */
function Keep({
  label,
  onPress,
  pressed,
  disabled,
  children,
  className,
  title,
}: {
  label: string;
  onPress: () => void;
  pressed?: boolean;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      className={className ?? "tool"}
      aria-label={label}
      title={title ?? label}
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
    >
      {children}
    </button>
  );
}

export function Sheet({
  note,
  session,
  edge,
  pattern,
  tick,
  focusRef,
  autocorrect,
  selectedImage,
  setSelectedImage,
  onSelection,
  onEdited,
  onCellSelect,
  cellRange,
  onCellRange,
  onImage,
  styles,
  find,
  findHit,
  searchHits,
  looks,
  activeBlockId,
  activeKind,
  cellTarget,
  selectAll,
  onSelectAll,
  onClearSelectAll,
  saveExt,
  saveExts,
  actions,
  sel,
  skin,
  zoom,
  savePath,
  sideCollapsed,
  diskChanged,
  onReloadFromDisk,
}: {
  note: NoteMeta;
  session: Session;
  edge: string;
  pattern: string;
  tick: number;
  focusRef: MutableRefObject<Place | null>;
  autocorrect: boolean;
  selectedImage: number | null;
  setSelectedImage: (id: number | null) => void;
  onSelection: (blockId: number, start: number, end: number) => void;
  onEdited: () => void;
  onCellSelect: (target: CellTarget | null) => void;
  cellRange: CellRange | null;
  onCellRange: (range: CellRange | null) => void;
  onImage: (file: File) => void;
  styles: StyleState;
  find: FindState;
  /** Active Find match to keep highlighted while Find stays focused. */
  findHit: { blockId: number; start: number; end: number } | null;
  /** Strip-search matches per block id: painted yellow, never written to the sheet. */
  searchHits: Map<number, Array<{ start: number; end: number }>> | null;
  /** Face and paragraph style per text block, keyed by block id. */
  looks: Record<string, BlockLook>;
  /** The block that holds the caret: where a style or font choice applies. */
  activeBlockId: number | null;
  /** Kind of the active block: text, table or image. */
  activeKind: string | null;
  /** The focused table cell, or null when a text editor owns the caret. */
  cellTarget: CellTarget | null;
  /** Ctrl+A selected the whole sheet. */
  selectAll: boolean;
  onSelectAll: () => void;
  onClearSelectAll: () => void;
  /** Default extension for Ctrl+S, e.g. `papel` or `txt`. */
  saveExt: string;
  /** Every extension this note can be written as, default first. */
  saveExts: string[];
  /** Skin in use: the bright inks are only offered on the dark skins. */
  skin: SkinId;
  /** Editor zoom in px; the Format menu shows it as a percentage. */
  zoom: number;
  /** Current selection; the caret line drives the per-line align indicator. */
  sel: { blockId: number; start: number; end: number };
  actions: SheetActions;
  /** Where this sheet is written on disk, or null before a folder is linked. */
  savePath: string | null;
  sideCollapsed: boolean;
  diskChanged: boolean;
  onReloadFromDisk: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [imgSize, setImgSize] = useState<Record<number, "s" | "m" | "full">>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const torn = edge === "torn";
  const outline = outlineOf(session);
  const noSel = !styles.hasSelection;
  const selHint = noSel ? " (select text first)" : "";
  // Where a paragraph style or font choice applies: the block holding the caret.
  // When a table cell holds the caret, the toolbar's face/align reflect that cell's table,
  // not the text block `sel.blockId` happens to point at (cell focus does not move `sel`).
  const lookBlockId = cellTarget ? cellTarget.tableId : activeBlockId;
  const currentLook: BlockLook = lookBlockId === null ? {} : (looks[String(lookBlockId)] ?? {});
  // Per-line align indicator: reflect the caret line's core align.
  const caretAlign: AlignId = (() => {
    if (cellTarget) {
      // A table cell is focused: reflect that cell's own align (BUG-2).
      try {
        const tbl = JSON.parse(session.table_json(cellTarget.tableId)) as { cols: number; cells: { a?: number }[] };
        const cell = tbl.cells[cellTarget.row * tbl.cols + cellTarget.col];
        return ALIGNMENTS[cell?.a ?? 0]?.id ?? "left";
      } catch {
        return "left";
      }
    }
    if (activeBlockId === null) return currentLook.align ?? "left";
    const aligns = session.line_aligns(activeBlockId);
    if (!aligns.length) return "left";
    const text = session.text_of(activeBlockId);
    const start = sel.blockId === activeBlockId ? Math.min(sel.start, text.length) : 0;
    const line = text.slice(0, start).split("\n").length - 1;
    return ALIGNMENTS[aligns[line] ?? 0]?.id ?? "left";
  })();
  // Per-line paragraph-style indicator: reflect the caret line's core style.
  const caretStyle: StyleId = (() => {
    if (activeBlockId === null) return currentLook.style ?? DEFAULT_STYLE;
    const styles = session.line_styles(activeBlockId);
    if (!styles.length) return DEFAULT_STYLE;
    const text = session.text_of(activeBlockId);
    const start = sel.blockId === activeBlockId ? Math.min(sel.start, text.length) : 0;
    const line = text.slice(0, start).split("\n").length - 1;
    return CODE_STYLES[styles[line] ?? 0] ?? DEFAULT_STYLE;
  })();
  // Per-line font indicator: reflect the caret line's core font (0 => the block face).
  const caretFont: FontId = (() => {
    if (activeBlockId === null) return currentLook.font ?? DEFAULT_FONT;
    const fonts = session.line_fonts(activeBlockId);
    if (!fonts.length) return currentLook.font ?? DEFAULT_FONT;
    const text = session.text_of(activeBlockId);
    const start = sel.blockId === activeBlockId ? Math.min(sel.start, text.length) : 0;
    const line = text.slice(0, start).split("\n").length - 1;
    return CODE_FONTS[fonts[line] ?? 0] ?? currentLook.font ?? DEFAULT_FONT;
  })();
  // Bright inks fail contrast on the light skins, so they are only offered on the
  // dark ones. Stored marks keep whatever ink they already carry (see paint()).
  const darkSkin = skin === "blueprint" || skin === "terminal" || skin === "chalkboard";
  const inks = darkSkin ? INKS : INKS.filter((ink) => !ink.bright);
  /* FB-43: the strip's colour pickers are chips that display their current value,
     because a menu trigger "does not have a value so is not suitable for conveying
     the user's choice" (W3C APG). Index 0 is the default ink / "None" highlighter,
     so an already-stored bright ink on a light skin falls back to the default swatch
     exactly the way the old bare-dot row did. */
  const inkChip = INKS.find((ink) => ink.id === styles.ink) ?? INKS[0];
  const hlChip = HIGHLIGHTERS.find((hl) => hl.id === styles.hl) ?? HIGHLIGHTERS[0];

  return (
    <section className="sheet-wrap" data-edge={edge} aria-label={note.title}>
      {torn && <div className="sheet-under" style={{ clipPath: SHEET_UNDER }} aria-hidden="true" />}
      <div className="sheet-frame" data-edge={edge} style={torn ? { clipPath: SHEET_CLIP } : undefined}>
        <div className="sheet-strip">
          <div className="sheet-title-row">
            <button
              type="button"
              className="tool sheet-side-toggle"
              onClick={actions.toggleSide}
              aria-label={sideCollapsed ? "Show sheet list" : "Hide sheet list"}
              aria-pressed={!sideCollapsed}
              title={sideCollapsed ? "Show sheet list (Ctrl+\\)" : "Hide sheet list (Ctrl+\\)"}
            >
              {sideCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
            <button
              type="button"
              className="tool sheet-board"
              onClick={actions.back}
              aria-label="Back to board"
              title="Back to board (Esc)"
            >
              <LayoutGrid />
              <span className="sheet-board-label">Board</span>
            </button>
            {renaming ? (
              <input
                className="sheet-rename"
                aria-label="Sheet name"
                defaultValue={note.title}
                autoFocus
                onBlur={(e) => {
                  actions.rename(e.target.value);
                  setRenaming(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    actions.rename(e.currentTarget.value);
                    setRenaming(false);
                  }
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setRenaming(false);
                  }
                }}
              />
            ) : (
              <h2 className="sheet-title">
                <button type="button" onClick={() => setRenaming(true)} title="Rename this sheet">
                  {note.title}
                </button>
              </h2>
            )}
            <span
              className={session.is_dirty() ? "save-state is-dirty" : "save-state"}
              role="status"
              title={session.is_dirty() ? "Unsaved changes (Ctrl+S to save)" : "Saved"}
            >
              {session.is_dirty() ? "Unsaved" : "Saved"}
            </span>
          </div>
          {diskChanged && (
            <div className="disk-banner" role="status">
              <span>This file changed on disk outside Papel.</span>
              <button type="button" className="btn" onClick={onReloadFromDisk}>
                Reload from disk
              </button>
            </div>
          )}
          {savePath && (
            <p className="sheet-path" title={savePath}>
              {savePath}
            </p>
          )}
          <div className="sheet-tools-row">
            {/* FB-35: Find used to *replace* this row, so every formatting control
                disappeared while the user was searching. The toolbar is now
                unconditional and Find adds its own row below it. */}
            <div className="sheet-tools" role="toolbar" aria-label="Text and sheet tools">
              {/* FB-43: the strip used to read as five unrelated clusters (Apple's HIG
                  asks for a maximum of three). It is now compose / emphasise / document:
                  text, colour and insert, then the sheet-level tools. */}
              <div className="tool-group" role="group" aria-label="Text">
                <DropMenu
                  className="tool text-only"
                  ariaLabel={`Paragraph style: ${styleName(caretStyle)}`}
                  title="Paragraph style for the selected lines (or the caret line)"
                  label={
                    <span>
                      <span className="menu-stylename">{styleName(caretStyle)}</span> <ChevronDown size={13} aria-hidden="true" />
                    </span>
                  }
                  items={TEXT_STYLES.map((style) => {
                    const on = caretStyle === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        className="menu-item"
                        role="menuitemradio"
                        aria-checked={on}
                        disabled={activeBlockId === null}
                        onClick={() => activeBlockId !== null && actions.style(activeBlockId, style.id)}
                        // Preview at 0.6x the real size so Title reads bigger than Body
                        // without any row overflowing the menu.
                        style={{ fontSize: `${Math.round(STYLE_SIZES[style.id] * 0.6)}px` }}
                      >
                        {style.name}
                        <span className="menu-hint">{STYLE_SIZES[style.id]} px</span>
                        <Tick on={on} />
                      </button>
                    );
                  })}
                />
                <DropMenu
                  className="tool text-only"
                  ariaLabel={`Font: ${fontName(caretFont)}`}
                  title="Font for the selected lines (or the caret line)"
                  label={
                    <span>
                      <span className="menu-facename">{fontName(caretFont)}</span> <ChevronDown size={13} aria-hidden="true" />
                    </span>
                  }
                  items={FONTS.map((font) => {
                    const on = caretFont === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        className="menu-item"
                        role="menuitemradio"
                        aria-checked={on}
                        disabled={activeBlockId === null}
                        onClick={() => activeBlockId !== null && actions.font(activeBlockId, font.id)}
                      >
                        <span style={{ fontFamily: font.css }}>{font.name}</span>
                        <Tick on={on} />
                      </button>
                    );
                  })}
                />
                <span className="tool-divider" role="presentation" aria-hidden="true" />
                <Keep label={`Bold${selHint}`} title="Bold (Ctrl+B)" pressed={styles.active.bold} disabled={noSel} onPress={() => styles.toggle("bold")}>
                  <Bold />
                </Keep>
                <Keep label={`Italic${selHint}`} title="Italic (Ctrl+I)" pressed={styles.active.italic} disabled={noSel} onPress={() => styles.toggle("italic")}>
                  <Italic />
                </Keep>
                <Keep label={`Underline${selHint}`} title="Underline (Ctrl+U)" pressed={styles.active.underline} disabled={noSel} onPress={() => styles.toggle("underline")}>
                  <Underline />
                </Keep>
                <Keep label={`Strikethrough${selHint}`} title="Strikethrough (Ctrl+Shift+X)" pressed={styles.active.strike} disabled={noSel} onPress={() => styles.toggle("strike")}>
                  <Strikethrough />
                </Keep>
              </div>
              <div className="tool-group swatches" role="group" aria-label="Colour and insert">
                <DropMenu
                  className="tool chip-tool"
                  disabled={noSel}
                  ariaLabel={`Ink colour: ${inkChip.name}`}
                  title={`Ink colour${selHint}`}
                  popoverClass="popover-swatches"
                  estimate={170}
                  label={
                    <span className="tool-chip">
                      <span className="tool-chip-sw" style={{ background: inkChip.color }} />
                      <span className="chip-text">Ink</span>
                      <ChevronDown size={13} aria-hidden="true" />
                    </span>
                  }
                  items={
                    <div className="swatch-grid">
                      {inks.map((ink) => (
                        <button
                          key={ink.id}
                          type="button"
                          className="menu-swatch"
                          aria-label={`${ink.name} ink${selHint}`}
                          title={`${ink.name} ink${selHint}`}
                          aria-pressed={styles.hasSelection && styles.ink === ink.id}
                          onClick={() => styles.setInk(ink.id)}
                        >
                          <span style={{ background: ink.color }} />
                        </button>
                      ))}
                    </div>
                  }
                />
                <DropMenu
                  className="tool chip-tool"
                  disabled={noSel}
                  ariaLabel={`Highlighter colour: ${hlChip.name}`}
                  title={`Highlighter${selHint}`}
                  popoverClass="popover-swatches"
                  estimate={170}
                  label={
                    <span className="tool-chip">
                      <span className={hlChip.id === 0 ? "tool-chip-sw none" : "tool-chip-sw"} style={{ background: hlChip.color }} />
                      <span className="chip-text">Hi</span>
                      <ChevronDown size={13} aria-hidden="true" />
                    </span>
                  }
                  items={
                    <div className="swatch-grid">
                      {HIGHLIGHTERS.map((hl) => (
                        <button
                          key={hl.id}
                          type="button"
                          className={hl.id === 0 ? "menu-swatch none" : "menu-swatch"}
                          aria-label={hl.id === 0 ? `No highlight${selHint}` : `${hl.name} highlighter${selHint}`}
                          title={hl.id === 0 ? `No highlight${selHint}` : `${hl.name} highlighter${selHint}`}
                          aria-pressed={styles.hasSelection && styles.hl === hl.id}
                          onClick={() => styles.setHl(hl.id)}
                        >
                          <span style={{ background: hl.color }} />
                        </button>
                      ))}
                    </div>
                  }
                />
                <span className="tool-divider" role="presentation" aria-hidden="true" />
                <DropMenu
                  className="tool"
                  ariaLabel="Lists"
                  title="Lists: bullet, 1., 1) or a."
                  label={<List />}
                  items={
                    <>
                      {(
                        [
                          ["bullet", "Bullet •"],
                          ["dot", "Numbered 1."],
                          ["paren", "Numbered 1)"],
                          ["letter", "Lettered a."],
                          ["check", "Checklist [ ]"],
                        ] as [ListKind, string][]
                      ).map(([kind, label]) => (
                        <button
                          key={kind}
                          type="button"
                          className="menu-item"
                          role="menuitem"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => actions.list(kind)}
                        >
                          {label}
                        </button>
                      ))}
                      <div className="menu-sep" role="separator" />
                      <button
                        type="button"
                        className="menu-item"
                        role="menuitem"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={actions.moveCheckedBottom}
                      >
                        Move checked to bottom
                      </button>
                      <button
                        type="button"
                        className="menu-item"
                        role="menuitem"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={actions.clearChecked}
                      >
                        Clear checked items
                      </button>
                    </>
                  }
                />
                <DropMenu
                  className="tool"
                  align="end"
                  ariaLabel="Insert table"
                  title="Insert table"
                  label={<Table2 />}
                  items={<TablePicker onPick={actions.table} />}
                />
                <Keep label="Insert image" title="Insert image" onPress={actions.image}>
                  <ImagePlus />
                </Keep>
                {activeKind === "table" && activeBlockId !== null && (
                  <Keep
                    label="Delete table"
                    title="Delete this table (Ctrl+Z restores it)"
                    onPress={() => actions.deleteTable(activeBlockId)}
                  >
                    <Trash2 />
                  </Keep>
                )}
              </div>
              <div className="tool-group" role="group" aria-label="Document">
                <Keep label="Undo" title="Undo (Ctrl+Z)" disabled={!session.can_undo()} onPress={actions.undo}>
                  <Undo2 />
                </Keep>
                <Keep label="Redo" title="Redo (Ctrl+Y)" disabled={!session.can_redo()} onPress={actions.redo}>
                  <Redo2 />
                </Keep>
                <Keep label="Find, replace, go to line" title="Find (Ctrl+F)" pressed={find.open} onPress={actions.find}>
                  <Search />
                </Keep>
                <span className="tool-divider" role="presentation" aria-hidden="true" />
                <DropMenu
                  className="tool"
                  align="end"
                  ariaLabel="Format"
                  title="Highlight, alignment, word wrap, zoom and date"
                  label={
                    <span className="format-button-label">
                      <SlidersHorizontal size={15} aria-hidden="true" />
                      <span className="format-label">Format</span>
                      <ChevronDown size={13} aria-hidden="true" />
                    </span>
                  }
                  popoverClass="popover-format"
                  estimate={330}
                  items={
                    <div className="format-menu">
                      {/* FB-42: one column of 15 rows rendered 569 px tall, past the fold
                          on a short window, where it silently scrolled and "Insert date"
                          was unreachable. Two columns put everything above the fold. */}
                      <div className="format-cols">
                        <div className="format-col" role="presentation">
                          <p className="menu-heading" role="presentation">Character</p>
                          <div className="menu-swatch-row" role="group" aria-label="Ink colour">
                            {inks.map((ink) => (
                              <button
                                key={ink.id}
                                type="button"
                                className="menu-swatch"
                                aria-label={`${ink.name} ink${selHint}`}
                                title={`${ink.name} ink${selHint}`}
                                aria-pressed={styles.hasSelection && styles.ink === ink.id}
                                disabled={noSel}
                                onClick={() => styles.setInk(ink.id)}
                              >
                                <span style={{ background: ink.color }} />
                              </button>
                            ))}
                          </div>
                          <p className="menu-heading" role="presentation">Highlighter</p>
                          <div className="menu-swatch-row" role="group" aria-label="Highlighter colour">
                            {HIGHLIGHTERS.map((hl) => (
                              <button
                                key={hl.id}
                                type="button"
                                className={hl.id === 0 ? "menu-swatch none" : "menu-swatch"}
                                aria-label={hl.id === 0 ? `No highlight${selHint}` : `${hl.name} highlighter${selHint}`}
                                title={hl.id === 0 ? `No highlight${selHint}` : `${hl.name} highlighter${selHint}`}
                                aria-pressed={styles.hasSelection && styles.hl === hl.id}
                                disabled={noSel}
                                onClick={() => styles.setHl(hl.id)}
                              >
                                <span style={{ background: hl.color }} />
                              </button>
                            ))}
                          </div>
                          <button type="button" className="menu-item" role="menuitem" disabled={noSel} onClick={styles.clear}>
                            <Eraser size={15} aria-hidden="true" /> Clear styles
                          </button>
                        </div>
                        <div className="format-col" role="presentation">
                          <p className="menu-heading" role="presentation">Paragraph</p>
                          {ALIGNMENTS.map((align) => {
                            const Icon =
                              align.id === "left" ? AlignLeft : align.id === "center" ? AlignCenter : AlignRight;
                            const on = caretAlign === align.id;
                            const wrapOff = !note.wrap;
                            return (
                              <button
                                key={align.id}
                                type="button"
                                className="menu-item"
                                role="menuitemradio"
                                aria-checked={on}
                                disabled={activeBlockId === null || (activeKind !== "table" && wrapOff)}
                                title={wrapOff ? `${align.name} (turn Word wrap on first)` : align.name}
                                onClick={() => activeBlockId !== null && actions.align(activeBlockId, align.id)}
                              >
                                <Icon size={15} aria-hidden="true" /> {align.name}
                                <Tick on={on} />
                              </button>
                            );
                          })}
                          <p className="menu-heading" role="presentation">Insert date</p>
                          {/* FB-37 wording is kept verbatim: each label states that the time
                              is written too, and the Playwright guards match these as
                              prefixes. The icon is new so the label column stops zig-zagging. */}
                          {([
                            ["local", "Local format (with time)"],
                            ["eu", "European (DD/MM/YYYY) + time"],
                            ["iso", "ISO (YYYY-MM-DD) + time"],
                          ] as [DateStampStyle, string][]).map(([stampStyle, name]) => (
                            <button
                              key={stampStyle}
                              type="button"
                              className="menu-item"
                              role="menuitem"
                              onClick={() => actions.date(stampStyle)}
                            >
                              <CalendarDays size={15} aria-hidden="true" /> {name}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="menu-sep" role="separator" />
                      <p className="menu-heading" role="presentation">Sheet</p>
                      <div className="format-sheet-row">
                        <button
                          type="button"
                          className="menu-item"
                          role="menuitemcheckbox"
                          aria-checked={note.wrap}
                          onClick={actions.wrap}
                        >
                          <WrapText size={15} aria-hidden="true" /> Word wrap<Tick on={!!note.wrap} />
                        </button>
                        <div className="menu-zoom" role="group" aria-label="Editor zoom" data-keep-open="">
                          <span className="stepper-label">Text size</span>
                          {/* The accessible names are exactly "Zoom out" / "Zoom in" so the
                              /^Zoom in$/ selectors in narrow-shot.mjs and qa-stress.mjs match
                              for the first time — they used to read "Smaller"/"Larger". */}
                          <button
                            type="button"
                            className="menu-item"
                            role="menuitem"
                            aria-label="Zoom out"
                            title="Zoom out (Ctrl+-)"
                            onClick={actions.zoomOut}
                          >
                            <ZoomOut size={15} aria-hidden="true" />
                          </button>
                          <span className="menu-zoom-value">
                            {zoom} px · {Math.round((zoom / 16) * 100)}%
                          </span>
                          <button
                            type="button"
                            className="menu-item"
                            role="menuitem"
                            aria-label="Zoom in"
                            title="Zoom in (Ctrl++)"
                            onClick={actions.zoomIn}
                          >
                            <ZoomIn size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  }
                />
              </div>
            </div>
            <div className="sheet-actions">
            <Keep label={`Save (.${saveExt})`} title={`Save (.${saveExt}) (Ctrl+S)`} onPress={() => actions.save()}>
              <Save />
            </Keep>
            <DropMenu
              className="tool save-caret"
              align="end"
              ariaLabel="Save options"
              title="Save as, encoding, line endings and delete"
              label={<ChevronDown size={14} aria-hidden="true" />}
              items={
                <>
                  {saveExts.map((ext) => (
                    <button key={ext} type="button" className="menu-item" role="menuitem" onClick={() => actions.save(ext)}>
                      <span>Save as .{ext}</span>
                    </button>
                  ))}
                  <button type="button" className="menu-item" role="menuitem" onClick={actions.exportMarkdown}>
                    <span>Export as Markdown (.md)</span>
                  </button>
                  <button type="button" className="menu-item" role="menuitem" onClick={actions.copyMarkdown}>
                    <span>Copy as Markdown</span>
                  </button>
                  <button type="button" className="menu-item" role="menuitem" onClick={actions.printSheet}>
                    <span>Print / Save as PDF…</span>
                    <kbd className="menu-kbd">Ctrl+P</kbd>
                  </button>
                  <button type="button" className="menu-item" role="menuitem" onClick={actions.saveTemplate}>
                    <span>Save as template…</span>
                  </button>
                  <div className="menu-sep" role="separator" />
                  <p className="menu-heading" role="presentation">Encoding</p>
                  {ENCODINGS.map(([id, label]) => {
                    const on = session.encoding() === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        className="menu-item"
                        role="menuitemradio"
                        aria-checked={on}
                        onClick={() => actions.encoding(id)}
                      >
                        {label}
                        <Tick on={on} />
                      </button>
                    );
                  })}
                  <div className="menu-sep" role="separator" />
                  <p className="menu-heading" role="presentation">Line endings</p>
                  {(["lf", "crlf"] as const).map((id) => {
                    const on = session.eol() === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        className="menu-item"
                        role="menuitemradio"
                        aria-checked={on}
                        onClick={() => actions.eol(id)}
                      >
                        {id === "lf" ? "Unix (LF)" : "Windows (CRLF)"}
                        <Tick on={on} />
                      </button>
                    );
                  })}
                  <div className="menu-sep" role="separator" />
                  <button type="button" className="menu-item" role="menuitem" onClick={actions.history}>
                    Version history…
                  </button>
                  <div className="menu-sep" role="separator" />
                  <button type="button" className="menu-item danger" role="menuitem" onClick={actions.close}>
                    Delete sheet…
                  </button>
                </>
              }
            />
            </div>
            {find.open && (
              <div className="sheet-find-row">
                <FindBar find={find} />
              </div>
            )}
          </div>
        </div>

        <div className="sheet">
          <div className="page" data-pattern={pattern} data-wrap={note.wrap ? "on" : "off"}>
            {outline.map((item, index, all) =>
              item.kind === "image" ? (
                <div
                  key={item.id}
                  className={selectedImage === item.id ? "picture-box is-selected" : "picture-box"}
                  data-img-size={imgSize[item.id] ?? "full"}
                >
                  <button
                    type="button"
                    className={selectedImage === item.id ? "picture is-selected" : "picture"}
                    aria-label="Pasted image. Press Delete to remove or double-click to enlarge."
                    onClick={() => setSelectedImage(item.id)}
                    onDoubleClick={() => setLightboxUrl(imageUrl(note.id, item.id, session))}
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" || e.key === "Delete") {
                        e.preventDefault();
                        actions.deleteImage(item.id);
                      }
                    }}
                  >
                    <img src={imageUrl(note.id, item.id, session)} alt="" />
                  </button>
                  {selectedImage === item.id && (
                    <div className="picture-bar" role="toolbar" aria-label="Image size and actions">
                      {(["s", "m", "full"] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          className={(imgSize[item.id] ?? "full") === sz ? "btn is-on" : "btn"}
                          onClick={() => setImgSize((prev) => ({ ...prev, [item.id]: sz }))}
                        >
                          {sz === "s" ? "S" : sz === "m" ? "M" : "Full"}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setLightboxUrl(imageUrl(note.id, item.id, session))}
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        className="btn danger"
                        onClick={() => actions.deleteImage(item.id)}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              ) : item.kind === "table" ? (
                <TableBlock
                  key={item.id}
                  blockId={item.id}
                  session={session}
                  version={tick}
                  onEdited={onEdited}
                  onSelect={onCellSelect}
                  range={cellRange}
                  onRange={onCellRange}
                  onDelete={() => actions.deleteTable(item.id)}
                  look={looks[String(item.id)]}
                />
              ) : (
                <TextBlockCE
                  key={item.id}
                  noteId={note.id}
                  blockId={item.id}
                  session={session}
                  wrap={note.wrap}
                  grow={index === all.length - 1}
                  tick={tick}
                  focusRef={focusRef}
                  autocorrect={autocorrect}
                  findHit={
                    findHit && findHit.blockId === item.id && findHit.end > findHit.start
                      ? { start: findHit.start, end: findHit.end }
                      : null
                  }
                  searchHits={searchHits?.get(item.id) ?? null}
                  onSelection={(start, end) => {
                    setSelectedImage(null);
                    onSelection(item.id, start, end);
                  }}
                  onEdited={onEdited}
                  onImage={onImage}
                  look={looks[String(item.id)]}
                  onPasteTable={(rows) => actions.pasteTable(item.id, rows)}
                  selectedAll={selectAll}
                  onSelectAll={onSelectAll}
                  onClearSelectAll={onClearSelectAll}
                />
              ),
            )}
          </div>
        </div>
      </div>
      {lightboxUrl && (
        <div
          className="modal-back lightbox-back"
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          onClick={() => setLightboxUrl(null)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setLightboxUrl(null);
          }}
        >
          <img src={lightboxUrl} alt="Full-size pasted image" className="lightbox-img" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </section>
  );
}

function FindBar({ find }: { find: FindState }) {
  function onFindKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      // Enter = next only; Shift+Enter = previous.
      find.move(e.shiftKey);
      // Keep focus in Find so the next Enter advances; match stays painted via find-hit.
      window.setTimeout(() => find.inputRef.current?.focus(), 0);
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      find.close();
    }
  }

  return (
    <div
      className="findbar sheet-tools"
      role="search"
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <input
        ref={find.inputRef}
        aria-label="Find in sheet"
        placeholder="Find"
        value={find.query}
        onChange={(e) => find.setQuery(e.target.value)}
        onKeyDown={onFindKey}
      />
      <span className="find-count" aria-live="polite" title="Match counter">
        {find.status || "—"}
      </span>
      <input
        aria-label="Replace with"
        placeholder="Replace"
        value={find.repl}
        onChange={(e) => find.setRepl(e.target.value)}
        onKeyDown={onFindKey}
      />
      <button
        type="button"
        className="tool"
        aria-label="Match case"
        aria-pressed={find.matchCase}
        title="Match case"
        onClick={() => find.setMatchCase(!find.matchCase)}
      >
        Aa
      </button>
      <button
        type="button"
        className="tool"
        title="Previous match"
        onClick={() => {
          find.move(true);
          window.setTimeout(() => find.inputRef.current?.focus(), 0);
        }}
      >
        Prev
      </button>
      <button
        type="button"
        className="tool"
        title="Next match (Enter)"
        onClick={() => {
          find.move(false);
          window.setTimeout(() => find.inputRef.current?.focus(), 0);
        }}
      >
        Next
      </button>
      <button type="button" className="tool" title="Replace this match" onClick={find.replaceOne}>
        Replace
      </button>
      <button type="button" className="tool" title="Replace all matches" onClick={find.replaceAll}>
        All
      </button>
      <form
        className="goto"
        onSubmit={(e) => {
          e.preventDefault();
          find.jump();
        }}
      >
        <input aria-label="Go to line" inputMode="numeric" placeholder="Line" value={find.line} onChange={(e) => find.setLine(e.target.value)} />
        <button type="submit" className="tool" title="Go to line">
          Go
        </button>
      </form>
      <button type="button" className="tool" aria-label="Close find" title="Close find" onClick={find.close}>
        <X />
      </button>
    </div>
  );
}

