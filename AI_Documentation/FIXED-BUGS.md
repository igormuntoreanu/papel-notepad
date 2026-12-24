# Fixed bugs

Before shipping any change, re-run every guard listed in this file (`node scripts/verify-bugs.mjs`, and the unit tests named on each entry). Do not break an already-fixed issue. When a bug is fixed, add a new entry here in the same shape.

Guards live in `scripts/verify-bugs.mjs` unless a unit test is named. Build `dist-desktop/client` first (`npm run build:desktop`) before the Playwright script.

## FB-01 — Ctrl+A selects the whole sheet

- **Severity:** medium
- **Fixed in:** 0.3.2
- **Symptom:** Ctrl+A selected only the focused text block, so a table between blocks was left out.
- **Repro:** Put text, a table, and more text on one sheet. Click the first text. Press Ctrl+A.
- **Root cause:** The textarea's native select-all stopped at that block.
- **Fix:** Ctrl+A calls `onSelectAll` and paints every text block. `src/components/quire/text-block.tsx`.
- **Guards:** `ctrl-a-whole-sheet`

## FB-02 — Marks apply on the first mouse selection

- **Severity:** medium
- **Fixed in:** 0.3.2
- **Symptom:** Bold did nothing on a fresh mouse selection; it used the previous range.
- **Repro:** Drag across a word and click Bold, six times in a row, undoing between tries.
- **Root cause:** The toolbar read React selection state from the previous tick.
- **Fix:** `liveSelection()` reads the focused textarea. `src/components/quire/quire-app.tsx`.
- **Guards:** `marks-reliable`

## FB-03 — List caret after a level-3 marker

- **Severity:** medium
- **Fixed in:** 0.3.2
- **Symptom:** After Enter and Tab down to `1.1.2)`, the next character landed in the wrong place.
- **Repro:** Type `1) a`, then Enter, `b`, Tab, Enter, `c`, Tab, Enter, `X`.
- **Root cause:** Renumbering rewrote the marker after the caret had been placed.
- **Fix:** Place the caret from the new line after renumber. `src/components/quire/text-block.tsx`, `src/lib/quire/lists.ts`.
- **Guards:** `list-caret-level-3`

## FB-04 — Alt-drag keeps word wrap

- **Severity:** medium
- **Fixed in:** 0.3.3
- **Symptom:** Alt-drag column select turned word wrap off for the whole sheet. Escape left it off.
- **Repro:** Turn Word wrap on. Hold Alt and drag a rectangle across two wrapped lines. Press Escape.
- **Root cause:** Column layout was stored as the sheet's wrap flag.
- **Fix:** Column select unwraps only that block. Escape clears the rectangle and leaves wrap on. `src/components/quire/text-block.tsx`.
- **Guards:** `alt-drag-column`, `alt-drag-clears-without-wrap-off`

## FB-05 — Alignment stays available with wrap on

- **Severity:** low
- **Fixed in:** 0.3.2
- **Symptom:** Align left / centre / right disappeared while Word wrap was on.
- **Repro:** Open a sheet with Word wrap on and look at the toolbar.
- **Root cause:** The buttons were rendered only when wrap was off.
- **Fix:** Show them whenever a text block is active. `src/components/quire/sheet.tsx`.
- **Guards:** `alignment-with-wrap`

## FB-06 — Table actions live on the right-click menu

- **Severity:** low
- **Fixed in:** 0.3.2
- **Symptom:** A floating table toolbar covered the cell, or the row/column commands were missing.
- **Repro:** Focus a table cell. Right-click the table.
- **Root cause:** A separate `.table-tools` overlay duplicated the menu.
- **Fix:** Remove the overlay. The cell menu inserts and deletes rows, columns, and the table. `src/components/quire/table-block.tsx`.
- **Guards:** `table-right-click-only`

## FB-07 — Toolbar works after a table cell

- **Severity:** medium
- **Fixed in:** 0.3.3
- **Symptom:** After editing a table cell, selecting sheet text left Bold disabled.
- **Repro:** Click a table cell, then drag across a word in the sheet and click Bold.
- **Root cause:** A stale cell target still owned the style commands.
- **Fix:** A focused text editor wins over the last cell. `src/components/quire/quire-app.tsx`.
- **Guards:** `toolbar-after-table-cell`

## FB-08 — Find highlight and header search

- **Severity:** low
- **Fixed in:** 0.3.2
- **Symptom:** Find matches were not the yellow mark, or the header search field did not open.
- **Repro:** Open Find, type a word that is on the sheet. Then open Search and filters in the header.
- **Root cause:** The hit colour and the header field were not wired to the controls the test drives.
- **Fix:** `.find-hit` is `rgb(240, 212, 74)`. The header button focuses the search input. `src/styles.css`, `src/components/quire/header-strip.tsx`.
- **Guards:** `search-yellow-and-open`

## FB-09 — Excel TSV paste becomes a table

- **Severity:** high
- **Fixed in:** 0.3.2 (bitmap preference tightened in 0.3.6)
- **Symptom:** Pasting several Excel cells dumped tab-separated text, or a picture of the cells, instead of a table.
- **Repro:** Copy two or more cells. Paste into a sheet with Ctrl+V.
- **Root cause:** The clipboard's plain text and HTML table were ignored, or the bitmap was taken first.
- **Fix:** Prefer a parsed grid from `text/plain` or `text/html` over an image file. `src/components/quire/text-block.tsx`, `src/lib/quire/blocks.ts`, `src/lib/quire/html-paste.ts`.
- **Guards:** `paste-tsv-table`

## FB-10 — HTML bold and italic paste

- **Severity:** medium
- **Fixed in:** 0.3.2
- **Symptom:** Pasting from a word processor dropped bold and italic.
- **Repro:** Paste HTML `<b>BoldWord</b>` into a sheet.
- **Root cause:** Paste always inserted `text/plain` and ignored emphasis tags.
- **Fix:** `parseHtmlClipboard` records bold and italic runs and the paste handler applies them. `src/lib/quire/html-paste.ts`, `src/components/quire/text-block.tsx`.
- **Guards:** `paste-html-bold`

## FB-11 — PageDown moves the caret

- **Severity:** medium
- **Fixed in:** 0.3.2
- **Symptom:** PageDown and PageUp did not move through a long note. The textarea does not scroll; the sheet does.
- **Repro:** Open a note of 100+ lines. Press PageDown.
- **Root cause:** The key was left to the textarea, which has `overflow: hidden`.
- **Fix:** Move by a viewport of lines and scroll `.sheet`. `src/components/quire/text-block.tsx`.
- **Guards:** `page-down-moves`

## FB-12 — Ctrl+Enter opens a URL

- **Severity:** low
- **Fixed in:** 0.3.2
- **Symptom:** Ctrl+Enter on a link did nothing.
- **Repro:** Put `https://example.com/app` on a sheet, put the caret in it, press Ctrl+Enter.
- **Root cause:** No key handler called `openUrl`.
- **Fix:** `urlAt` plus Ctrl+Enter (and Ctrl+click). `src/lib/quire/urls.ts`, `src/components/quire/text-block.tsx`.
- **Guards:** `ctrl-enter-opens-url`

## FB-13 — Insert table at the caret

- **Severity:** high
- **Fixed in:** 0.3.5
- **Symptom:** Insert table always appended at the end of the block, and a long note jumped to the top.
- **Repro:** Paste a long note, click in the middle, Insert table, 2×2.
- **Root cause:** The command used the block end, and measuring the textarea height reset scroll.
- **Fix:** Split the text block at the caret. Keep `.sheet` scrollTop across the reflow. `src/components/quire/quire-app.tsx` `splitInsertTable`, `src/components/quire/text-block.tsx` `fit`.
- **Guards:** `table-insert-at-caret`

## FB-14 — Tables survive reload

- **Severity:** high
- **Fixed in:** 0.3.7
- **Symptom:** After autosave and a reload, images were still there and tables were gone.
- **Repro:** Insert a table, type in a cell, wait for autosave, reload the app, open the sheet.
- **Root cause:** `snapshot()` stored every non-image block as text. Load only restored text and images.
- **Fix:** Store `kind: "table"` with columns and cells, and call `restore_table` on load. `src/components/quire/store.ts`, `src/lib/quire/persist.ts`.
- **Guards:** `table-survives-reload`

## FB-15 — Ctrl+Shift+V ignores Excel's bitmap

- **Severity:** high
- **Fixed in:** 0.3.7
- **Symptom:** Ctrl+Shift+V on an Excel copy inserted the picture of the cells and dropped the words. Ctrl+V correctly made a table.
- **Repro:** Paste a clipboard that has TSV, an HTML table, and a PNG, using Ctrl+Shift+V.
- **Root cause:** Plain-paste skipped the table parsers, then still took the first image file.
- **Fix:** A plain-paste request inserts `text/plain` and returns before the image branch. `src/components/quire/text-block.tsx`.
- **Guards:** `ctrl-shift-v-skips-excel-bitmap`

## FB-16 — Ctrl+A enables formatting, and Escape closes Find

- **Severity:** medium
- **Fixed in:** 0.3.8
- **Symptom:** Ctrl+A painted a selection but Bold stayed disabled ("select text first"). Escape while that selection was up did not close Find, so the find bar replaced the toolbar.
- **Repro:** Press Ctrl+A. Look at Bold. Open Find. Press Escape.
- **Root cause:** Whole-sheet select never set a range, so `hasSelection` was false. The capture-phase Escape handler swallowed the key before Find could close.
- **Fix:** Whole-sheet select counts as a selection and applies the mark to every text span. Escape closes Find first and leaves the selection up. `src/components/quire/quire-app.tsx`.
- **Guards:** `ctrl-a-enables-bold`, `escape-closes-find-during-select-all`

## FB-17 — List menu keeps editor focus

- **Severity:** medium
- **Fixed in:** 0.3.8
- **Symptom:** Lists → Bullet applied the marker, then focus sat on `document.body`, so the next keys never reached the sheet.
- **Repro:** Click in the sheet. Open Lists. Click Bullet.
- **Root cause:** The menu button took focus, and `applyList` called `bump()` with no caret to put back.
- **Fix:** `preventDefault` on the menu item's mousedown, and `bump` with the new caret so the editor focuses. `src/components/quire/sheet.tsx`, `src/components/quire/quire-app.tsx`.
- **Guards:** `list-menu-keeps-editor-focus`

## FB-18 — HTML underline and strike paste

- **Severity:** low
- **Fixed in:** 0.3.8
- **Symptom:** `<b>` and `<i>` pasted as marks. `<u>UnderWord</u>` pasted as plain text.
- **Repro:** Paste HTML `<u>UnderWord</u>` into a sheet.
- **Root cause:** `StyleRun` only carried bold and italic.
- **Fix:** The parser also records underline (`u`, `ins`) and strike (`s`, `del`, `strike`), and the paste handler applies those marks. `src/lib/quire/html-paste.ts`, `src/components/quire/text-block.tsx`.
- **Guards:** `paste-html-underline`, `src/lib/quire/html-paste.test.ts` ("keeps underline and strike from u and s tags")

## FB-19 — Insert table from a cell

- **Severity:** low
- **Fixed in:** 0.3.8
- **Symptom:** Insert table while a cell was focused dropped a table at a stale text caret. Nothing was nested inside the cell.
- **Repro:** Focus a table cell that contains text. Insert table, 2×2.
- **Root cause:** A cell is `{ text, marks, fill }` (`rust/quire-core/src/document.rs`), not a list of blocks, so a table cannot live inside it. The command ignored the cell and used the last text caret.
- **Fix:** This is a document-model limit, not a missing widget. The new table is inserted directly under the current one, the cell text stays, and the status line says why. `src/components/quire/quire-app.tsx` `insertTable`.
- **Guards:** `table-insert-from-cell-places-below`

## FB-20 — Drag across two table cells

- **Severity:** low
- **Fixed in:** 0.3.8
- **Symptom:** Dragging from one cell into the next selected only the first cell. Bold could not cover both.
- **Repro:** Type in two neighbouring cells. Drag from the first into the second. Click Bold.
- **Root cause:** Each cell is its own textarea, so the browser selection cannot cross the border.
- **Fix:** A pointer drag that enters another cell selects that rectangle (`.is-range`). Bold and the other marks apply to the full text of every cell in it. `src/components/quire/table-block.tsx`, `src/components/quire/quire-app.tsx`, `src/styles.css`.
- **Guards:** `cross-cell-drag-bold`

## FB-21 — Close asks even when the sheet is clean

- **Severity:** low
- **Fixed in:** 0.3.8
- **Symptom:** Close on a clean sheet deleted it from the board with no dialog. A dirty sheet asked first. Save marks a sheet clean, so the next Close was silent.
- **Repro:** Save the sheet. Click Close.
- **Root cause:** `closeNote` called the delete path immediately when `is_dirty()` was false. Close always removes the note.
- **Fix:** Always show the confirm dialog. Keep editing leaves the sheet in place. `src/components/quire/quire-app.tsx`.
- **Guards:** `close-clean-confirms`

## FB-22 — Undo after styling a table cell ate the cell text

- **Severity:** high (data loss)
- **Fixed in:** 0.3.9
- **Symptom:** Bold/ink/highlight a selection inside a table cell, then Ctrl+Z. The style stayed painted and the cell lost one character per undo (`stack me` → `stack m` → `stack ` → …). In a normal text block the same undo correctly removed the style and kept the text.
- **Repro:** Insert a table, click a cell, type `stack me`, select `stack`, click Bold, then Wax red ink, then Yellow highlighter, then press Ctrl+Z repeatedly.
- **Root cause:** Two parts. (1) A cell's textarea is `.cell-input`, not `.editor`, so the global key handler classified it as a form `field` and bailed before the Ctrl+Z branch *without* `preventDefault()` — the browser's native textarea undo fired, reverting only the cell's DOM text (re-synced to the model) while the app's marks, living in the overlay, stayed. (2) Cell style changes were recorded as a whole-blocks `Structure` snapshot, which on undo could also revert text. `src/components/quire/quire-app.tsx` (`onKey`), `rust/quire-core/src/document.rs` (`table_style`).
- **Fix:** Route Ctrl+Z / Ctrl+Y from a focused cell to the document undo and `preventDefault` the native undo. Record a cell style change as a marks-only `CellStyle` step whose undo restores exactly the prior runs via `set_cell_marks` and never touches `cell.text`. `src/components/quire/quire-app.tsx`, `rust/quire-core/src/document.rs` (`StepKind::CellStyle`, `set_cell_marks`, `push_cell_style`, `table_style`, `table_set_marks`).
- **Guards:** `cell-style-undo-keeps-text` (verify-bugs.mjs); `V3-undo-block-vs-cell`, `R3-undo-in-cell` (qa-verify.mjs / qa-retest.mjs)

## FB-23 — Adding a list marker threw the caret to the end of the block

- **Severity:** medium
- **Fixed in:** 0.3.9
- **Symptom:** Click Bullet (or any list format) with the caret on a line other than the last and the cursor jumped to the end of the whole block, so you could not keep typing on the line you had just turned into a list item.
- **Repro:** Type three lines, put the caret on line 2, open Lists → Bullet •.
- **Root cause:** `applyListStyle` rewrites the entire block (`start:0, end:text.length`) and `applyList` set the caret to `change.insert.length` — the end of the block — instead of the end of the line the caret was on. `src/components/quire/quire-app.tsx` (`applyList`).
- **Fix:** Compute the caret's line index before the edit (line count is preserved by the rewrite) and place the caret at the end of that same line in the new text, ready to type. `src/components/quire/quire-app.tsx`.
- **Guards:** `FIX3-bullet-caret-*` (qa-fixes.mjs)

## FB-24 — Alignment was offered with Word Wrap off; wrap is now the gated default

- **Severity:** low
- **Fixed in:** 0.3.9
- **Symptom:** Align left/centre/right stayed enabled with Word Wrap off, where the textarea scrolls sideways and centring has no stable meaning. Word Wrap should default on and gate alignment.
- **Repro:** Open a sheet, toggle Word Wrap off, click Align centre.
- **Root cause:** The align buttons were gated only on `activeBlockId === null || activeKind === "table"`, never on wrap. `src/components/quire/sheet.tsx`.
- **Fix:** Word Wrap defaults pressed (a new note is `wrap: true`); the align buttons are disabled while wrap is off, with a tooltip saying to turn Word Wrap on first, and re-enable when wrap returns. `src/components/quire/sheet.tsx`, `src/lib/quire/typefaces.ts`.
- **Guards:** `FIX2-wrap-default-pressed`, `FIX2-align-disabled-when-wrap-off`, `FIX2-align-reenabled-when-wrap-back-on` (qa-fixes.mjs)

## FB-25 — Alignment was a no-op inside table cells

- **Severity:** medium
- **Fixed in:** 0.4.0
- **Symptom:** With a table cell focused, Align left/centre/right did nothing — the buttons were disabled for tables, and cells had no alignment of their own.
- **Repro:** Insert a table, click a cell, type, click Align centre.
- **Root cause:** `Cell` had no align field and the align toolbar was gated off whenever `activeKind === "table"`.
- **Fix:** `Cell` gains `align: u8`; `table_align(id, r0, c0, r1, c1, align)` aligns one cell or a whole drag rectangle in a single undoable structure step (mirrors `table_fill`); the cell renders `data-align` and CSS aligns the highlight overlay and the textarea together; the align toolbar is enabled for tables and routes through `liveCellTarget()`/`cellRange` rather than `sel.blockId` (which still points at a text block when a cell is focused). Align survives save/reload via `table_json`'s `a` field. `rust/quire-core/src/document.rs`, `rust/quire-wasm/src/lib.rs`, `src/components/quire/{table-block,sheet,quire-app}.tsx`, `src/styles.css`.
- **Guards:** `C1-cell-align-centre`, `C3-undo-reverts-cell-align`, `C4-cell-align-font-persist` (qa-cell.mjs); `table_align_sets_cells_and_undos` (`cargo +stable-x86_64-pc-windows-msvc test -p quire-core`)

## FB-26 — Font change was a no-op inside table cells

- **Severity:** medium
- **Fixed in:** 0.4.0
- **Symptom:** With a table cell focused, picking a face did nothing; cells stayed IBM Plex Mono.
- **Repro:** Insert a table, click a cell, open Font → Inter.
- **Root cause:** Three parts. (1) The font menu was disabled for tables. (2) The cell rule `.block .cell .cell-input { font-family: var(--font-mono) }` (specificity 0,3,0) outranked `.block[data-font] textarea` (0,2,1), so even a set face lost. (3) The `look` action targeted `sel.blockId` — a text block — not the focused cell's table.
- **Fix:** Each `[data-font]` now also sets `--editor-font`, which the cell rule consumes (`var(--editor-font, var(--font-mono))`); the font menu is enabled for tables; the `look` action retargets to `liveCellTarget().tableId`; the toolbar font indicator reflects the focused cell; and the table's font persists through the IndexedDB snapshot, `.papel` and the archive. `src/styles.css`, `src/components/quire/{sheet,quire-app,table-block,store}.tsx/ts`, `src/lib/quire/{persist,backup}.ts`.
- **Guards:** `C2-font-reaches-cell`, `C4-cell-align-font-persist` (qa-cell.mjs)

## FB-27 — Tab walked focus out of a list item instead of indenting it

- **Severity:** medium
- **Fixed in:** 0.5.0
- **Symptom:** In a numbered/bulleted list, pressing Tab to indent an item (`1.` → `1.1`) moved focus to the sheet switcher instead; the item never nested.
- **Repro:** Type `1. a`, press Enter (`2.` appears), press Tab.
- **Root cause:** The contenteditable renderer (default since 0.4.0) had no Tab handler, so the browser's default focus navigation ran. The legacy textarea renderer handled Tab via `indentList`.
- **Fix:** The CE renderer handles Tab/Shift+Tab through `indentList` (same path as the textarea), always `preventDefault` so focus stays in the editor; outside a list, Tab inserts a literal tab. `src/components/quire/text-block-ce.tsx`.
- **Guards:** `T1-tab-indents-list-item`, `T2-shift-tab-outdents` (qa-tab.mjs)

## FB-28 — Closing a sheet deleted it behind an easy-to-miss confirmation

- **Severity:** high (data loss)
- **Fixed in:** 0.5.0
- **Symptom:** The "Close sheet" action permanently deletes the sheet and its file on disk, but the dialog read "Close" and a single click confirmed it, so sheets were lost by accident.
- **Repro:** Click the X (Close sheet), then click the confirm button.
- **Root cause:** A destructive delete was labelled "Close" with a one-click danger confirm and no acknowledgement step.
- **Fix:** The toolbar action and dialog are relabelled "Delete sheet" / "⚠ Delete this sheet?"; the body states the deletion is permanent and cannot be undone; and a hard-confirm checkbox ("Yes, permanently delete this sheet and its file") must be ticked before the Delete button arms (it renders disabled until then). `src/components/quire/quire-app.tsx`, `src/components/quire/sheet.tsx`, `src/styles.css`.
- **Guards:** `close-clean-confirms` (verify-bugs.mjs)

## FB-29 — Font choice never reached contenteditable text; font is now per-line

- **Severity:** high
- **Fixed in:** 0.5.1
- **Symptom:** Picking a face in the Font menu did not change body text in the default (contenteditable) renderer — it stayed IBM Plex Mono. Font was also block-level, so one line could not keep a different face from its neighbours.
- **Repro:** Open a sheet (CE renderer is default), select a line, Font → Inter; the text stays mono.
- **Root cause:** `.ce-root { font-family: var(--font-mono) }` never consumed `--editor-font`; the `[data-font]` rules only targeted the legacy `pre`/`textarea`. Font lived on the block (`look.font`), not per line.
- **Fix:** `.ce-root`/`.ce-line` now use `var(--editor-font, var(--font-mono))`, and font became a per-line core property (`fonts: Vec<u8>` on `Block::Text`; code 0 = inherit the block face) mirroring per-line align/style — `font_lines`/`line_fonts`/`restore_fonts`, a `Font` undo step, CE `data-font` per line, and persistence through the IndexedDB snapshot and `.papel`. Picking a font now changes only the selected lines (or the caret line); every other line keeps its previous face, and a new line inherits its parent's face. `rust/quire-core/src/document.rs`, `rust/quire-wasm/src/lib.rs`, `src/components/quire/{text-block-ce,sheet,quire-app,store}.tsx/ts`, `src/lib/quire/{typefaces,persist}.ts`, `src/styles.css`.
- **Guards:** `F1-caret-line-only`, `F2-every-touched-line`, `F3-undo-reverts-font-keeps-text`, `F4-fonts-persist-across-reload` (qa-font.mjs); `font_lines_targets_touched_lines_and_undos`, `enter_inherits_font_like_style` (`cargo +stable-x86_64-pc-windows-msvc test -p quire-core`)

## FB-30 — Enter on an empty nested list item ended the list instead of outdenting

- **Severity:** medium
- **Fixed in:** 0.5.1
- **Symptom:** In a nested numbered list, pressing Enter on an empty deep item (e.g. `1.1.3.`) deleted the marker and dropped out of the list, instead of stepping the item out to the parent level (`1.2`, then `2.`).
- **Repro:** Type `1. a`, Enter, Tab (`1.1.`), Enter (`1.1.1.`), then Enter on the empty `1.1.1.`.
- **Root cause:** `continueList` treated every empty item alike — replacing the marker with `""` (ending the list) — with no notion of outdenting one level. Both renderers also computed the caret line assuming Enter always adds a line.
- **Fix:** `continueList` now outdents an empty item by one level when it is nested (level > 1), so the caller renumbers it into the next sibling at the parent level; a top-level empty item still ends the list. Both renderers derive the caret line from whether the change actually inserted a newline. `src/lib/quire/lists.ts`, `src/components/quire/{text-block-ce,text-block}.tsx`.
- **Guards:** `outdents an empty nested item on Enter` (`npm run test`); `P4-list-continue` (qa-ce-parity.mjs)

## FB-31 — Terminal/Matrix status strip was unreadable

- **Severity:** medium
- **Fixed in:** 0.5.1
- **Symptom:** On the Terminal and Matrix skins the header status strip (brand, sheet title, Ln/Col, chars…) showed dark text on the dark strip; the brand name and title were near-invisible.
- **Repro:** Switch skin to Terminal or Matrix and look at the top status strip.
- **Root cause:** The strip paper follows `--status-paper` (dark on these skins), but `.brand-name`/`.brand-ver`/`.variant` used hardcoded light-skin colours; only the blueprint skin overrode them.
- **Fix:** Terminal and Matrix retint the strip from the skin vars (as blueprint does): `.strip-paper` follows `--status-paper`, `.brand-name` → `--muted`, `.brand-ver` → `--ink-soft`, `.variant`/`.variant-label` → `--ink`, with light borders. `src/styles.css`.
- **Guards:** manual (visual); the override selectors are present in the built CSS.

## FB-32 — Insert-table picker capped at 5×5

- **Severity:** low (enhancement)
- **Fixed in:** 0.5.1
- **Symptom:** The insert-table grid only offered up to 5 rows × 5 columns.
- **Fix:** The picker grid is now 8×8 (64 cells). `src/components/quire/sheet.tsx`, `src/styles.css`.
- **Guards:** manual; the picker grid CSS is `repeat(8, 1fr)`.

## FB-33 — Toolbar jumped/reflowed when the font or style name changed

- **Severity:** medium
- **Fixed in:** 0.5.2 (two-row header) + 0.5.3 (fixed-width menus)
- **Symptom:** Changing the font (or paragraph style) made the sheet toolbar "break" — buttons jumped to a different line and the editor shifted, because a menu label resizing ("Body" → "JetBrains Mono") moved the row's wrap point.
- **Repro:** Open a sheet, pick a face with a long name; the toolbar reflows.
- **Root cause:** The sheet title and the entire toolbar shared one flex row with `flex-wrap` (`.sheet-title-row`). The variable-width Font/Style labels changed the row's total width, so the wrap point — and every control after it — moved.
- **Fix:** Two parts. (0.5.2) Split the header into two rows: `.sheet-title-row` (back + title + dirty) and a new `.sheet-tools-row` (toolbar + save + save-as + delete) that gets the full window width, so the title row's box no longer changes when a label grows. (0.5.3) The Font and Style labels now sit in a fixed-width slot (`min-width` in `ch`, sized for the longest name), so the button never resizes and the toolbar row cannot re-wrap when the selection changes. `src/components/quire/sheet.tsx`, `src/styles.css`.
- **Guards:** `TB1-two-row-structure`, `TB2-title-row-stable-on-font-change`, `TB3-font-menu-width-stable` (qa-toolbar.mjs)

## FB-34 — Undoing a pasted spreadsheet grid took one press per cell

- **Severity:** medium
- **Fixed in:** 0.5.4
- **Symptom:** Pasting columns and rows copied from Excel/Sheets created the table correctly, but clearing it with Ctrl+Z took many presses — one per non-empty cell, then one more for the table itself. A 3×3 paste needed ten presses. When the table finally went, the caret landed at the top of the sheet instead of where the paste had started.
- **Repro:** Copy a 3×3 block from a spreadsheet, paste it onto a sheet that already has some text, then press Ctrl+Z once. The table stays; only the last cell empties.
- **Root cause:** Two defects, one action. (1) `pasteTable` is built from core primitives: `splitInsertTable` (one structural step) and then one `table_set_text` per non-empty cell, each of which records its own `StepKind::Cell`. Nothing grouped them, so the undo stack held `cells + 1` steps for one visible action — the count in the repro (`2 cells → 3 presses`, `4 → 5`, `9 → 10`) is exactly that shape. (2) The caret a step restores is the caret *of the range it edited*, not the user's caret (`edit` reports its own `start`, and `insert_table` has no caret to report and falls back to the first block at offset 0). A paste therefore undid to column 1.
- **Fix:** The core gained an undo group — `Document::begin_group`/`end_group`, exposed to the app as `Session::begin_group`/`end_group`. `end_group` folds every step recorded since into a single `StepKind::Structure` (the mechanism `delete_table` already used), collapsing the revision bumps into one. Groups nest, an empty group records nothing, and any history reset or undo cancels an open group rather than folding a stale snapshot. `begin_group` takes the caret the action started at, so the folded step restores the user's caret rather than a primitive's edit range. `pasteTable` wraps its split + cell writes in one group, passing the paste offset; `clearWholeSheet` does the same with the current selection, since it had the identical per-block defect. `rust/quire-core/src/document.rs`, `rust/quire-wasm/src/lib.rs`, `src/lib/quire/pkg/*` (rebuilt WASM), `src/components/quire/quire-app.tsx`.
- **Guards:** `UP1-paste-clears-in-one-undo`, `UP2-redo-restores-grid`, `UP3-step-before-the-paste-is-next`, `UP4-clear-sheet-is-one-undo`, `UP5-undo-restores-caret-after-text`, `UP6-undo-restores-caret-mid-text`, `UP7-undo-restores-caret-on-a-later-line` (qa-undo-paste.mjs); `a_pasted_grid_undoes_in_one_press`, `a_group_without_edits_records_nothing`, `groups_nest_to_one_step`, `a_group_survives_an_undo_currently_in_flight` (`cargo test -p quire-core`)

> **Note on guards for FB-35 … FB-41.** `scripts/verify-bugs.mjs`, `qa-toolbar.mjs`,
> `narrow-shot.mjs` and `qa-stress.mjs` still drive the pre-contenteditable DOM: they wait
> for `.page textarea.editor`, but no `.page` container is rendered anywhere and
> `textarea.editor` survives only as a dead rule at `src/styles.css:3095`. All four fail
> with the same selector timeouts at `8a334c4` (verified by stashing the change and
> re-running), so they are stale rather than broken by these fixes, and they cannot yet
> guard them. The entries below therefore cite the live in-browser assertions that were
> actually run. Repairing the suite is separate work.

## FB-35 — Opening Find removed every formatting control

- **Severity:** high
- **Fixed in:** 0.6.3
- **Symptom:** The moment Find was open, the whole sheet toolbar disappeared — Format, font, paragraph style, ink colour, highlighter, alignment, wrap, zoom, Save and Delete. A user who found the text they were looking for had to close Find (losing the match list and the query) before they could format it.
- **Repro:** Open a sheet, click Find (or press Ctrl+F), then look for the Format menu. It is gone; only the find row remains.
- **Root cause:** `.sheet-tools-row` rendered *either* the toolbar *or* the find bar: `{find.open ? <FindBar/> : <div className="sheet-tools">…}`. Find replaced the toolbar instead of joining it. The defect also hid from any "is the toolbar there?" probe, because `FindBar`'s own root carries the same class (`class="findbar sheet-tools"`), so a query for `.sheet-tools` answered true off the find bar alone — 7 buttons instead of 23.
- **Fix:** The toolbar is now unconditional and Find adds a second row beneath it (`.sheet-find-row`), while the save/delete cluster moved into `.sheet-actions` — still a descendant of `.sheet-tools-row`, so the TB1 structure expectation (Save and Delete inside the tools row) still holds. `src/components/quire/sheet.tsx`, `src/styles.css`.
- **Guards:** live browser assertions — with Find open, `.sheet-tools-row > .sheet-tools` holds 23 controls and Format is reachable; after Close find, `.sheet-find-row` is gone and the toolbar is still mounted. Row count is unchanged at every breakpoint tested (1440/1280 stay one row; 1024/768/375 wrapped before this change too).

## FB-36 — The menu's selection tick was read aloud as part of the item name

- **Severity:** medium
- **Fixed in:** 0.6.3
- **Symptom:** A screen reader announced "Word wrap check", "Align centre check", "JetBrains Mono check". Sighted users saw the tick drift to a different horizontal position on every row, since it was appended to variable-length label text.
- **Repro:** Open Format with an alignment and word wrap active; inspect the rows' accessible names.
- **Root cause:** Six rows rendered the mark as literal text inside their children — `{on ? " ✓" : ""}` — so the glyph joined the accessible name computed from content, and its x-position followed the label's width.
- **Fix:** A `Tick` component renders the mark as a trailing `aria-hidden` flex child (`.menu-tick`, `margin-left: auto`), which parks it in the row's gutter. State is carried by the existing `aria-checked`. Rows that had no role at all (`Clear styles`, zoom, the three list rows, Save-as, Version history, Delete sheet) gained `role="menuitem"`, and the zoom cluster and highlighter swatch row became named groups, so the menu now exposes a complete role set. `src/components/quire/sheet.tsx`, `src/styles.css`.
- **Guards:** live AX-tree read — computed names are `'Align centre'`/`'Word wrap'`/`'Local format (with time)'` with zero names containing `✓`, `aria-checked` present on all four stateful rows, 4 `.menu-tick` nodes all `aria-hidden` and all last children, and 0 role-less `.menu-item` buttons in the popover.

## FB-37 — The date menu promised a date and inserted a timestamp

- **Severity:** low
- **Fixed in:** 0.6.3
- **Symptom:** Choosing "European (DD/MM/YYYY)" or "ISO (YYYY-MM-DD)" wrote `11/12/2026 14:32` — a time the label never mentioned. Users expecting a bare date got one anyway, with no way to tell from the menu.
- **Repro:** Open Format → Insert date → ISO (YYYY-MM-DD) and compare the inserted text with the label.
- **Root cause:** `fileStamp` (`src/lib/quire/text.ts:238`) requests `hour`/`minute` in the `eu` branch and appends `HH:MM` in the `iso` branch; the labels described only the date part.
- **Fix:** The labels now say what is written — "Local format (with time)", "European (DD/MM/YYYY) + time", "ISO (YYYY-MM-DD) + time". Each keeps its former wording as a prefix so the substring name matchers in the QA scripts still resolve. `src/components/quire/sheet.tsx`.
- **Guards:** live AX-tree read of the three `menuitem` names; `qa-stress.mjs`'s `name: "ISO (YYYY-MM-DD)"` remains a prefix of the new label.

## FB-38 — The drop menus could not be used from the keyboard

- **Severity:** high
- **Fixed in:** 0.6.3
- **Symptom:** Tab reached the Format trigger but arrow keys did nothing once the menu was open; there was no visible focus inside it, and Escape left focus wherever it happened to be. The menu was mouse-only.
- **Repro:** Focus the Format button, press Enter, then press ArrowDown — nothing moves.
- **Root cause:** `DropMenu` positioned a portal and rendered rows but implemented no focus management: no roving tabindex, no arrow handling, no focus restoration, and no focus ring styled for rows inside `.popover`.
- **Fix:** `DropMenu` keeps one tab stop (the active row) and roves it with ArrowUp/ArrowDown/Home/End, restores focus to the trigger on Escape, and confines Tab to the open menu. Focus enters the menu only when it was opened from the keyboard: a mouse click leaves focus on `.ce-root`, because moving it would drop the editor selection and silently turn formatting into a no-op. `.popover :focus-visible` draws a 2px `--accent` ring, which clears 3:1 against `--paper` on all twelve skins (measured 3.14:1 minimum on Blueprint, 11.33:1 maximum on Terminal). `src/components/quire/drop-menu.tsx`, `src/styles.css`.
- **Guards:** live keyboard assertions — ArrowDown on the trigger opens the menu and moves `activeElement` into it, two more presses rove to the next rows with exactly 1 `[tabindex="0"]` row in the popover, End/Home reach the last/first row, Escape closes with `activeElement` back on Format; and on the mouse path `activeElement` stays `.ce-root` with the 71-char selection intact and an alignment click still applying.

## FB-39 — Toolbar targets sat on the WCAG floor with 2px gaps

- **Severity:** medium
- **Fixed in:** 0.6.3
- **Symptom:** 28px targets separated by 2px read as one grey smear, and adjacent hits were easy to miss — the strip held 23 controls across 1106px.
- **Repro:** Measure `.sheet-tools .tool` at any width: 28×28 with a 2px gap.
- **Root cause:** `min-height`/`min-width: 28px` and `gap: 2px 2px` clear the WCAG 2.5.8 minimum (24px) but leave no separation between targets.
- **Fix:** Targets to 32px with `0 6px` padding and a 6px column gap / 4px row gap — about 31% more hit area per control. Measured across breakpoints, this adds no extra wrap: 1440 and 1280 keep one row, and 1024/768/375 already wrapped before the change. `src/styles.css`.
- **Guards:** live measurement sweep — tool height 32px at every width tested, toolbar row count unchanged versus the 28px/2px baseline at 1440/1280/1024/768/375.

## FB-40 — The popover's hairline border vanished on the dark skins

- **Severity:** low
- **Fixed in:** 0.6.3
- **Symptom:** On Terminal, Ink, Carbon and Chalkboard the open menu had no visible edge — it merged into the paper behind it, so its bounds could only be guessed from the shadow.
- **Repro:** Switch to the Terminal skin and open Format.
- **Root cause:** `.popover` hardcoded `border: 1px solid rgb(60 36 12 / 0.18)`, a warm brown tuned for the light papers. Against Terminal's `#161b1a` it blends to roughly `rgb(29,29,24)` — about 1.02:1, i.e. invisible.
- **Fix:** `border-color: color-mix(in srgb, var(--ink) 40%, transparent)` derives the edge from the active skin's own ink, keeping the literal as a fallback for engines without `color-mix()`. Measured about 2.4:1 on the light papers and about 3.3:1 on Terminal. `src/styles.css`.
- **Guards:** live computed-style and contrast check per skin; 40% was chosen over the first attempt at 26%, which measured only 1.68–1.70:1.

## FB-41 — The Format trigger hid its label, leaving an app-unique icon

- **Severity:** medium
- **Fixed in:** 0.6.3
- **Symptom:** At narrow widths the Format button showed only a `SlidersHorizontal` glyph — the single entry point for every command not on the strip, and an icon no user could guess the meaning of.
- **Repro:** Narrow the window until `.format-label` is hidden by the media query.
- **Root cause:** `.format-label { display: none }` in the narrow breakpoint. Labelled icons are recognised about 88% of the time versus roughly 34% for app-unique ones, and the review's own shortcut-discovery data puts menus at 2%.
- **Fix:** The label is kept and shrunk instead (`font-size: 12px`, `letter-spacing: 0.01em`), so the word survives the breakpoint. `src/styles.css`.
- **Guards:** live computed-style read at the narrow breakpoint — `.format-label` is displayed at 12px rather than `display: none`.

## FB-42 — The Format menu was a 569px single column that had to scroll

- **Severity:** high
- **Fixed in:** 0.7.0
- **Symptom:** Opening Format produced a 262px-wide, 569px-tall list that overflowed its own `max-height`, so the Sheet section at the bottom was unreachable without scrolling — and the four date rows started 10px left of every other label, so the column of text zig-zagged down the menu.
- **Repro:** Open Format in a window shorter than about 620px and try to reach Word wrap.
- **Root cause:** five sections stacked in one column, each row indenting by its own markup rather than a shared grid, with the leading icon taking no fixed measure.
- **Fix:** `.format-cols` splits the menu into two columns (character + highlighter + paragraph | insert date), the Sheet settings sit full-width beneath a divider, the icon column is a fixed measure and the tick gutter is constant, so every label in a column shares one left edge. Zoom became a stepper labelled in pixels (`16 px · 100%`) instead of two unlabelled rows. `src/components/quire/sheet.tsx`, `src/styles.css`.
- **Guards:** measured geometry at a 641x525 viewport — 496x345, `scrollHeight == clientHeight` (not scrollable), fully on screen, columns 228/242 wide and both 257 tall; label left edges via `Range.getBoundingClientRect()` = 49 in column one, 289 in column two (2px worst case, was 10px); computed accessible names from the AX tree still exclude the tick glyph; alignment confirmed on the real node (`DIV.ce-line align=center`).

## FB-43 — Five bare colour dots, 23 controls, five groups

- **Severity:** medium
- **Fixed in:** 0.7.0
- **Symptom:** The strip carried 23 controls in five groups including a row of five identically-sized dots; which colour was active was only guessable from a ring, and the ink row kept its own group so the strip wrapped to four rows at phone width.
- **Repro:** Open a sheet at 768px and count the toolbar rows.
- **Root cause:** the colour choices were rendered as raw `.swatch-btn` buttons with no text, and group boundaries followed implementation order rather than task order.
- **Fix:** three groups — compose (Text), emphasise (Colour and insert), document (Document) — with `.tool-divider`s inside them. The dots became two chip pickers whose chip shows the current value (`Ink colour: Wax red`, `Highlighter colour: None`) and whose popover is the swatch grid; both chips disable when there is no selection. The now-unused `.swatch-btn` rules were deleted (0 references repo-wide).
- **Guards:** live DOM read — 15 buttons, 3 groups (`Text=6`, `Colour and insert=5`, `Document=4`), 3 dividers, 0 `.swatch-btn`; wrap sweep at 1440/1280/1024/768/375 gives 32/32/68/68/104 versus 0.6.5's 32/32/68/104/136 (one row saved at 768 and 375, none added); keyboard battery from a closed state — ArrowDown lands on `Black ink`, one tabbable row of ten, End/Home rove, Escape restores to the trigger; picking Gold updates the chip to `Ink colour: Gold` and returns focus to the editor with the selection intact.

## FB-44 — lightningcss invented a full-strength `color-mix` fallback

- **Severity:** medium
- **Fixed in:** 0.7.0
- **Symptom:** The shipped stylesheet contained `border-color: var(--ink)` for `.popover` — a declaration nobody wrote — so on any engine without `color-mix()` the popover edge rendered at full ink strength instead of the intended 40% hairline.
- **Repro:** `grep -o 'border-color:var(--ink)' <built css>` on any build before 0.7.0; `grep -rn 'border-color: var(--ink)' src/` returns nothing.
- **Root cause:** when lowering an in-rule `color-mix()` declaration, lightningcss emits the pair as `@supports` plus a fallback and substitutes the custom property already present in the same declaration (`var(--ink)`) for the literal it would otherwise have to carry — inventing a fallback with different visual weight.
- **Fix:** the fallback is a real declaration and the `color-mix()` version lives only inside an explicit `@supports (color: color-mix(in srgb, red, red))` block, so the cascade states its own intent instead of relying on the minifier's guess. `src/styles.css`.
- **Guards:** built CSS grep — `border-color:var(--ink)` occurs **0** times (was 1) and the `@supports` hairline rule is present. Note the minifier rewrites the probe expression itself to `in lab`; the shipped fragment is what is asserted.

## FB-45 — Every zoom stepper click closed the menu

- **Severity:** medium
- **Fixed in:** 0.7.0
- **Symptom:** Setting text size from 16px to 20px cost five menu opens: the first click on `+` dismissed the popover.
- **Repro:** Open Format, click `+` twice.
- **Root cause:** `DropMenu` closes on any click inside the popover that is not a native form control, which is right for a one-shot command and wrong for a control pressed repeatedly. The rows were previously named `Smaller`/`Larger`, so the QA selectors for `Zoom in`/`Zoom out` never fired and the behaviour went unseen.
- **Fix:** rows may opt out with `data-keep-open`, handled generically in `DropMenu` rather than by special-casing a specific row class; the stepper buttons also gained the exact accessible names `Zoom in`/`Zoom out`, which is what makes the long-dead assertions in `scripts/narrow-shot.mjs` and `scripts/qa-stress.mjs` live again.
- **Guards:** with genuine CDP input the menu stays open across three increments and the value walks 17 -> 20px (`125%`), `.ce-root` follows to `font-size: 20px`, then back to 18px on decrement.

## FB-47 — A restored cargo cache made the release packager abort (or mislabel)

- **Severity:** high
- **Fixed in:** 0.7.0 (packaging scripts; the app binaries are unaffected)
- **Symptom:** The v0.7.0 tag failed its Ubuntu job with `expected one .deb, found 2: .../Papel_0.6.5_amd64.deb, .../Papel_0.7.0_amd64.deb`, so the `.deb` and AppImage never reached the release.
- **Repro:** Keep `shells/tauri/src-tauri/target` in `actions/cache` with `restore-keys` (as `build-ubuntu.yml` does), then run `npm run package:ubuntu` on a release tag whose version differs from the last cached build.
- **Root cause:** the packager assumed a pristine `target/` tree and treated "the only .deb" as "the .deb I just built". The bumping release changes `Cargo.lock`, so the cache key misses and `restore-keys` pulls the previous release's bundle directory. `scripts/package-macos.mjs` had the same assumption but was worse: it names its output from the *current* version, so a stale dmg would have been published under the new file name.
- **Fix:** one shared `selectVersionArtifacts()` in `scripts/package-linux.mjs` filters bundle files by the version in their Tauri-generated name and reports what it ignored; both packagers use it, and a build that is genuinely missing still fails loudly instead of picking the wrong file.
- **Guards:** three new tests, including the exact v0.7.0 file list (`node --test scripts/package-ubuntu.test.mjs scripts/package-macos.test.mjs scripts/package-linux.test.mjs scripts/desktop-release.test.mjs` -> 16/16 pass). The tag job was re-run after deleting the three stale `ubuntu-2204-*` caches so v0.7.0's own assets came from a clean build tree.

## FB-46 — The selected-swatch tick was invisible on pale highlighters

- **Severity:** low
- **Fixed in:** 0.7.0
- **Symptom:** On the Paper skin the white `✓` measured 1.5:1 against the pink highlighter and 13:1 against the dark red ink, so the same glyph was unreadable on half the palette.
- **Repro:** Select Pink on Paper and look at the swatch.
- **Root cause:** a single glyph colour cannot survive both a near-black and a pastel fill; no `color`/`text-shadow` combination covers the whole set.
- **Fix:** the tick is a badge rather than a glyph — a `--ink` disc, a `--paper` glyph, and a `--paper` halo that separates it from whatever sits underneath. Badge-vs-fill contrast is then guaranteed by construction on every skin.
- **Guards:** zoomed 3x screenshot crop of the ink row on the hardest case (the swatch whose fill *is* `--ink`) confirms the ring and check read; computed styles confirm the badge resolves to the skin tokens (`rgb(42,33,24)` / `rgb(241,229,204)` on Paper).

## FB-48 — Ctrl+B/I/U painted native tags instead of document marks

- **Severity:** high
- **Fixed in:** 0.7.1
- **Symptom:** Ctrl+B made the selection look bold, but Find or a repaint dropped it. The document never stored a bold mark.
- **Repro:** Type `Hello world`, select `Hello`, press Ctrl+B.
- **Root cause:** The window shortcut only treated `textarea.editor` as the editor. The contenteditable path let the browser insert `<b>`/`<i>`/`<u>`.
- **Fix:** Treat `.ce-root` as the editor and read the live CE range in `liveSelection()`. `src/components/quire/quire-app.tsx`, `src/lib/quire/ce-selection.ts`.
- **Guards:** `ctrl-b-document-mark`, `ctrl-i-document-mark` in `scripts/qa-editor-ce.mjs`.

## FB-49 — Ctrl+Enter did not open a URL in the contenteditable editor

- **Severity:** low
- **Fixed in:** 0.7.1
- **Symptom:** Ctrl+click opened a link; Ctrl+Enter did nothing.
- **Repro:** Paste `https://example.com/app`, put the caret in the URL, press Ctrl+Enter.
- **Root cause:** The contenteditable key handler never called `openUrl`. FB-12 only covered the retired textarea.
- **Fix:** Ctrl+Enter on a URL calls `openUrl`. `src/components/quire/text-block-ce.tsx`.
- **Guards:** `ctrl-enter-opens-url` in `scripts/qa-editor-ce.mjs`.

## FB-50 — Ctrl+Shift+V pasted Excel as a table again

- **Severity:** high
- **Fixed in:** 0.7.1
- **Symptom:** Ctrl+Shift+V on a clipboard that held TSV, an HTML table and a PNG inserted a table (or the picture) instead of plain text. FB-15 had fixed this on the textarea renderer.
- **Repro:** Put TSV + HTML table + PNG on the clipboard and press Ctrl+Shift+V.
- **Root cause:** The contenteditable paste path never received the plain-paste flag.
- **Fix:** Ctrl+Shift+V inserts `text/plain` and returns before the table and image branches. `src/components/quire/text-block-ce.tsx`.
- **Guards:** `ctrl-shift-v-plain` in `scripts/qa-editor-ce.mjs`.

## FB-51 — Ctrl+A stayed selected, so the next Backspace wiped the sheet

- **Severity:** high
- **Fixed in:** 0.7.1
- **Symptom:** After Ctrl+A, a click, arrow or typed character left the whole-sheet selection up. The next Backspace cleared every block.
- **Repro:** Type `keep me`, press Ctrl+A, click the text, press Backspace.
- **Root cause:** `onClearSelectAll` was passed into the contenteditable block and never called.
- **Fix:** Click, input, paste and caret-moving keys clear the mode. `src/components/quire/text-block-ce.tsx`.
- **Guards:** `click-clears-select-all`, `backspace-after-select-all-click-keeps-text` in `scripts/qa-editor-ce.mjs`.

## FB-52 — Ctrl+A then Ctrl+X did not cut the sheet

- **Severity:** medium
- **Fixed in:** 0.7.1
- **Symptom:** Whole-sheet Ctrl+C copied; Ctrl+X did nothing.
- **Repro:** Type `cut me`, press Ctrl+A, then Ctrl+X.
- **Root cause:** The select-all capture handler copied on Ctrl+C and ignored Ctrl+X.
- **Fix:** Ctrl+X copies `export_text()` and clears the sheet. `src/components/quire/quire-app.tsx`.
- **Guards:** `select-all-cut` in `scripts/qa-editor-ce.mjs`.

## FB-53 — Undo in a table cell left the old letters on screen

- **Severity:** high
- **Fixed in:** 0.7.1
- **Symptom:** Ctrl+Z in a cell undid the core, but the textarea still showed the typed text. The next keystroke wrote that stale string back.
- **Repro:** Type `hello` in a cell, press Ctrl+Z, look at the cell.
- **Root cause:** The layout sync skipped the focused textarea.
- **Fix:** Always copy `cell.t` into the textarea when they differ, and restore a clamped caret. `src/components/quire/table-block.tsx`.
- **Guards:** `cell-undo-refreshes-dom` in `scripts/qa-editor-ce.mjs`.

## FB-54 — Ctrl+B did nothing in a table cell

- **Severity:** medium
- **Fixed in:** 0.7.1
- **Symptom:** Toolbar Bold styled a cell selection; Ctrl+B did not.
- **Repro:** Type `abcd` in a cell, select `ab`, press Ctrl+B.
- **Root cause:** Cell textareas are `field`s, so the editor mark shortcuts never ran.
- **Fix:** Ctrl+B/I/U and Ctrl+Shift+X in a focused cell call `toggleFlag`. `src/components/quire/quire-app.tsx`.
- **Guards:** `cell-ctrl-b` in `scripts/qa-editor-ce.mjs`.

## FB-55 — Backspace and Delete could not remove a neighbouring image or empty table

- **Severity:** medium
- **Fixed in:** 0.7.1
- **Symptom:** Backspace at the start of the text under an image left the image. Delete at the end of the text above it did the same. The same keys did nothing beside an empty table.
- **Repro:** Paste an image after `KEEP`, click the text below, press Home, then Backspace. Or insert a 2×2 table after `AB` and Backspace from the empty block under it.
- **Root cause:** Each text block is its own contenteditable, so the key never reached the neighbouring block. The window handler only knew `textarea.editor`.
- **Fix:** Backspace at offset 0 and Delete at the end of a text block remove a neighbouring image or empty table. A table that still holds text takes the caret instead of disappearing. `src/components/quire/quire-app.tsx`.
- **Guards:** `backspace-deletes-image-above`, `delete-removes-image-below`, `backspace-removes-empty-table-above`, `delete-removes-empty-table-below`, `backspace-after-filled-table-enters-cell` in `scripts/qa-editor-ce.mjs`.

## FB-56 — PageDown jumped by logical lines and left the caret off the page

- **Severity:** high
- **Fixed in:** 0.7.2
- **Symptom:** With word wrap on (the default), PageDown moved about 26 logical lines. A wrapped line is several rows tall, so the caret landed below the visible sheet. PageDown also stopped at the end of the current text block and did not cross an image.
- **Repro:** Paste 40 long wrapped lines, put the caret at the start, press PageDown. The header reads about Ln 27 and the caret is no longer on screen.
- **Root cause:** The contenteditable handler counted logical lines and multiplied by one line-height, then clamped the move to the focused block.
- **Fix:** PageUp and PageDown move by one visible page of `.sheet` and place the caret on the text or cell under that point. The caret is restored from that point so a wrap boundary keeps its column, then scrolled fully onto the sheet. `src/lib/quire/page-move.ts`, `src/components/quire/quire-app.tsx`.
- **Guards:** `page-down-wrap-keeps-caret-visible`, `page-up-returns-to-start`, `page-down-crosses-image` in `scripts/qa-editor-ce.mjs`.

## FB-57 — Closing a sheet always returned to the board

- **Severity:** medium
- **Fixed in:** 0.7.3
- **Symptom:** Deleting the open sheet left the editor and showed the board, even when other sheets remained. The only way back to the board from a sheet was a small unlabeled arrow, while the labeled Board control sat in the window strip.
- **Repro:** Open one of three sheets, delete it, and look at the view. The board appears instead of the next sheet.
- **Root cause:** `closeNote` always called `toBoard()` for the active sheet, and the sheet header used an icon-only back button.
- **Fix:** Deleting the open sheet opens the next sheet in board order, or the previous one if it was last. The board appears only when no sheets remain, or when Board, Back, or Escape is used. The sheet header now has a labeled Board button. `src/components/quire/quire-app.tsx`, `src/components/quire/sheet.tsx`, `src/lib/quire/board-order.ts`.
- **Guards:** `close-open-sheet-opens-neighbour`, `sheet-board-button-returns-to-board`, `close-last-in-order-opens-previous`, `close-only-sheet-goes-to-board` in `scripts/qa-editor-ce.mjs`; `neighbourAfterClose` in `src/lib/quire/board-order.test.ts`.

## FB-58 — Hover on Maximize did not open snap layouts on Linux, and macOS had no Maximize button

- **Severity:** high
- **Fixed in:** 0.7.4
- **Symptom:** Right-click or hover on Maximize should show snap layouts. On Linux, hover showed only the button tooltip and the flyout never opened. macOS never drew the Maximize button, so neither gesture could open the layouts.
- **Repro:** On the Linux desktop app, rest the pointer on Maximize for half a second. On macOS, look for the same button.
- **Root cause:** WebKitGTK did not deliver the button's mouseenter, and the native title tooltip covered the control. The window controls, including Maximize, were omitted when the platform was macOS.
- **Fix:** The flyout opens after the pointer stays on Maximize, using window pointer tracking and the button's hover state. macOS keeps its traffic lights and also shows Maximize, so hover and right-click open the same layouts. Snap placement falls back to the primary monitor and retries the size after a restore. `src/components/quire/header-strip.tsx`, `shells/tauri/src-tauri/src/window.rs`.
- **Guards:** `SN5`, `SN6` in `scripts/qa-snap.mjs`.

## FB-59 — Narrowing the window hid the sheet list

- **Severity:** medium
- **Fixed in:** 0.7.4
- **Symptom:** Resizing the window below 760px removed the sheets on the left, leaving only the open sheet.
- **Repro:** Open a sheet, then drag the window narrower than 760px.
- **Root cause:** The phone layout set `.side { display: none }` and collapsed `.focus` to one column.
- **Fix:** The focus view keeps two columns at every width, and the sheet list stays visible. `src/styles.css`.
- **Guards:** `LP1` in `scripts/qa-layout-path.mjs`.

## FB-60 — Notes did not show where they are saved

- **Severity:** medium
- **Fixed in:** 0.7.4
- **Symptom:** The app only said it was syncing to a folder name. The sheet and the board did not show the file path.
- **Repro:** Link a folder, open a sheet, and look for the file location.
- **Root cause:** The desktop folder id is the full path, but the UI stored only the last path segment.
- **Fix:** Each sheet and each board card shows the file path. Settings shows the folder path. `src/lib/quire/save-path.ts`, `src/components/quire/{quire-app,sheet,board,header-strip}.tsx`.
- **Guards:** `LP2`, `LP3` in `scripts/qa-layout-path.mjs`; `joinSavePath` in `src/lib/quire/save-path.test.ts`.

## FB-61 — Table lines disappeared on the dark papers

- **Severity:** medium
- **Fixed in:** 0.7.5
- **Symptom:** A new table, and the size picker used to draw one, drew dark brown rules. On Chalkboard, Terminal, and Blueprint those lines were nearly the same colour as the sheet, so the grid was hard to see.
- **Repro:** Switch to Chalkboard, open Insert table, and insert a table.
- **Root cause:** Cell borders and picker cells used a fixed warm brown (`rgb(60 36 12 / …)`). Blueprint was the only skin that overrode the table border.
- **Fix:** Table rules and picker cells use a translucent mix of the skin's own ink, so light papers keep a dark hairline and dark papers get a chalk, phosphor, or pale-blue line. `src/styles.css`.
- **Guards:** `TS1`, `TS2`, `TS3` in `scripts/qa-table-skins.mjs`.

## FB-62 — Frameless window could not be dragged on Linux (and child strip elements blocked drags)

- **Severity:** high
- **Fixed in:** 0.7.6
- **Symptom:** Dragging the top header strip did not move the Papel window on Linux (CachyOS / KDE Plasma 6 Wayland).
- **Repro:** Launch the Tauri desktop app on Linux and try dragging the title bar or brand/status text.
- **Root cause:** `shells/tauri/src-tauri/capabilities/default.json` only granted `core:default` (missing `core:window:allow-start-dragging`, `core:window:allow-start-resize-dragging`, and `core:window:allow-internal-toggle-maximize`). Child elements inside the header (`.brand-name`, `.strip-status`, etc.) do not inherit `data-tauri-drag-region`, and WebKitGTK ignores `-webkit-app-region: drag`.
- **Fix:** Added the required `core:window:` permissions, exposed `desktop_start_dragging`, routed frameless edge resizing through Tauri's `startResizeDragging` API (`core:window:allow-start-resize-dragging`), handled primary-button drag + double-click toggle-maximize across non-interactive header space (without double-calling `data-tauri-drag-region`), and added thin Linux frameless edge resize handles. `shells/tauri/src-tauri/capabilities/default.json`, `shells/tauri/src-tauri/src/{window,main}.rs`, `shells/tauri/src-tauri/src/bridge.js`, `src/lib/desktop/bridge.ts`, `src/components/quire/header-strip.tsx`, `src/styles.css`.

## FB-63 — Snap layouts resized without moving on Wayland and blocked the UI thread

- **Severity:** high
- **Fixed in:** 0.7.6
- **Symptom:** Clicking a snap zone on Wayland shrank the window to the zone's dimensions but left it in the wrong position, and hovering/resizing could reopen the flyout immediately.
- **Repro:** On KDE Plasma 6 Wayland, hover or right-click Maximize and pick a zone such as bottom-right.
- **Root cause:** Wayland's `xdg-shell` forbids clients from calling `set_position`, so `desktop_snap` silently no-op'd on position while still applying `set_size`. `desktop_snap` also ran `std::thread::sleep` synchronously on the main UI thread.
- **Fix:** Detect Wayland (`is_wayland_from_env`, respecting `GDK_BACKEND` overrides), expose `__PAPEL_DISPLAY__` / `desktop_can_snap`, hide the snap flyout on Wayland (returning an error if called directly), add a short reopen cooldown after snapping, sync `maximized` state on debounced window resizes, and move `desktop_snap`'s wait/retry loop into `tauri::async_runtime::spawn_blocking`. `shells/tauri/src-tauri/src/{window,main}.rs`, `shells/tauri/src-tauri/src/bridge.js`, `src/lib/desktop/bridge.ts`, `src/components/quire/header-strip.tsx`.
- **Guards:** `SN7` in `scripts/qa-snap.mjs`; `detects_wayland_and_respects_gdk_backend_override` in `shells/tauri/src-tauri/src/window.rs`.

## FB-64 — External links and Arch file associations on Linux

- **Severity:** medium
- **Fixed in:** 0.7.6
- **Symptom:** `window.open` is not reliable in WebKitGTK/Tauri 2 for opening external links in the default browser, and Arch's `papel.desktop` omitted `%F` and `MimeType=application/x-papel;`.
- **Repro:** Ctrl+click a link on Linux desktop, or double-click a `.papel` file on Arch Linux.
- **Root cause:** `src/lib/quire/urls.ts` called `window.open` directly, and `packaging/linux/papel.desktop` diverged from `packaging/linux/papel.desktop.hbs`.
- **Fix:** Added `desktop_open_url` (`xdg-open` on Linux, `open` on macOS, `rundll32.exe` on Windows, restricted to clean `http(s)` URLs and reaped off-thread) and wired `urls.ts` through the bridge with browser fallback. Updated `packaging/linux/papel.desktop` with `Exec=papel %F` and `MimeType=application/x-papel;`.
- **Guards:** `only_clean_http_urls_are_allowed` in `shells/tauri/src-tauri/src/window.rs`.

## FB-65 — Reload from disk pasted the `.papel` JSON into the sheet

- **Severity:** high
- **Fixed in:** 0.8.1
- **Symptom:** After the "changed on disk" banner, Reload from disk replaced the sheet with the raw JSON of the file. The next autosave could then write that JSON back as the note text.
- **Repro:** Open a saved sheet, change the `.papel` file outside Papel, wait for the banner, and click Reload from disk.
- **Root cause:** The reload handler read the file as text and edited only the first text block, instead of loading the document the same way Open does.
- **Fix:** Reload parses `.papel` / `.quire` with `fromPapel` (and plain files with `open_bytes`), restores looks, marks the sheet clean, and records the file mtime. `src/components/quire/quire-app.tsx`.
- **Guards:** `D1` in `scripts/qa-081.mjs`.

## FB-66 — An external file change was overwritten as soon as you typed

- **Severity:** high
- **Fixed in:** 0.8.1
- **Symptom:** The disk-change banner disappeared on the next keystroke, and folder autosave wrote Papel's in-memory copy over the external edit. If the first line changed, the file was also renamed and the external copy was deleted.
- **Repro:** Open a saved sheet, replace the file on disk, focus the window so the banner appears, then type one character and wait for autosave.
- **Root cause:** The mtime watcher depended on `notes`, so every edit reset the baseline and cleared the banner. Autosave did not check whether the file had changed underneath it.
- **Fix:** The watcher follows the open file only. While the banner is up, folder writes for that sheet wait for Reload or an explicit save. A write that sees a newer mtime raises the banner instead of overwriting. `src/components/quire/quire-app.tsx`.
- **Guards:** `D2` in `scripts/qa-081.mjs`.

## FB-67 — Board shortcuts never ran until a sheet was open

- **Severity:** medium
- **Fixed in:** 0.8.1
- **Symptom:** On the board, Ctrl+K did not open the command palette, Ctrl+P did not print, and Ctrl+Shift+T did not pin the window, even though the header advertised those shortcuts.
- **Repro:** Stay on the board and press Ctrl+K.
- **Root cause:** The key handler returned as soon as the view was not the open sheet, before the palette, print, and always-on-top shortcuts.
- **Fix:** Those shortcuts run on the board as well as in a sheet. Ctrl+P prints. `src/components/quire/quire-app.tsx`.
- **Guards:** `K1`, `K2`, `K3` in `scripts/qa-081.mjs`.

## FB-68 — Command palette hid every action once the board had 24 sheets

- **Severity:** medium
- **Fixed in:** 0.8.1
- **Symptom:** With 24 or more sheets, the palette listed only sheets. New sheet, Print, and the paper skins were not in the list, even with an empty search.
- **Repro:** Create 25 sheets, open the command palette, and look for New sheet.
- **Root cause:** The palette rendered only the first 24 items, and sheets were listed before actions.
- **Fix:** The palette lists every match and scrolls. Actions, templates, and papers come before sheets so commands stay reachable. `src/components/quire/command-palette.tsx`, `src/components/quire/quire-app.tsx`.
- **Guards:** `P1` in `scripts/qa-081.mjs`.

## FB-69 — Creating a checklist and clicking Board aborted `WebKitWebProcess` on Linux (`SIGABRT`)

- **Severity:** critical
- **Fixed in:** 0.8.2
- **Symptom:** On Linux/WebKitGTK (e.g. CachyOS/KDE Plasma with AT-SPI active), creating a checklist, adding items ending in an empty `[ ] ` line, and clicking **Board** froze the window permanently with no controls responding.
- **Repro:** Open a sheet in the Linux desktop build with AT-SPI active, insert a checklist via Lists → Checklist, type several items plus a trailing empty `[ ] ` line, then click **Board**.
- **Root cause:** Two interacting issues confirmed via `coredumpctl` and `libwebkit2gtk-4.1.so.0` (`2.54.5-1`) disassembly: (1) WebKitGTK's AT-SPI `AccessibilityObjectTextAtspi` (`TextCaretMoved`/`TextSelectionChanged`) hits a `RELEASE_ASSERT` (`offset >= vector.size()`, `SIGABRT`) inside `RenderingUpdateRunLoopObserver` when a `contenteditable` editor with checklist pseudo-elements/trailing spaces updates or unmounts while holding focus and an active DOM Selection; (2) `toBoard()`, `activate()`, `closeNote()`, and `TextBlockCE.renderLines()` unmounted or replaced `.ce-root` DOM nodes without first releasing the active Selection and blurring `.ce-root`.
- **Fix:** (1) In `shells/tauri/src-tauri/src/main.rs` on Linux, isolate WebKit's WebProcess from the AT-SPI bus (`WEBKIT_A11Y_BUS_ADDRESS`, `AT_SPI_BUS_ADDRESS`, `NO_AT_BRIDGE`) unless `PAPEL_ENABLE_A11Y=1` or an explicit `WEBKIT_A11Y_BUS_ADDRESS` is set; (2) in `src/components/quire/quire-app.tsx` and `src/components/quire/text-block-ce.tsx`, release any `.ce-root` Selection and blur the editor before view switches (`toBoard`, `activate`, `closeNote`), before `root.innerHTML` rewrites, and on `TextBlockCE` unmount, clamping selection offsets to `[0, text.length]`.
- **Guards:** `BS1`, `BS2`, `BS16` in `scripts/qa-board-stress.mjs`.

## FB-70 — Long card filenames overflowed out of Board cards and wrapped the timestamp

- **Severity:** high
- **Fixed in:** 0.8.2
- **Symptom:** On Board cards with long headings/filenames (e.g. `Lorem ipsum dolor sit amet, consectetur adipiscing elit.papel`), the relative timestamp wrapped onto two lines (`"2 min\nago"`) and the filename overflowed 54–60 px past the right edge of the card.
- **Repro:** Create a note with a 60+ character title in a linked folder and view the Board at 1280 px or 640 px.
- **Root cause:** `<span className="card-path">` inside `<p className="card-sub">` had `display: inline`, so `overflow: hidden; text-overflow: ellipsis; white-space: nowrap;` had no effect, and `.card-sub` was not a flex row.
- **Fix:** Made `.card-sub` a single-line flex row (`display: flex; align-items: center; gap: 4px; min-width: 0; white-space: nowrap; overflow: hidden;`), gave `.card-edited` and `.card-sub-sep` `flex: none`, made `.card-path` `display: block; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis;`, added `overflow: hidden` on `.card-titles`, `min-width: 0; max-width: 100%;` on `.card-wrap`, and `flex-wrap: wrap` on `.card-foot`. `src/components/quire/board.tsx`, `src/styles.css`.
- **Guards:** `BS3`, `BS5`, `BS12`, `BS13` in `scripts/qa-board-stress.mjs`.

## FB-71 — Board card Tab colour and Pin indicator did not render immediately

- **Severity:** high
- **Fixed in:** 0.8.2
- **Symptom:** Setting a card's coloured tab or pinning a card that was already at the top did not visually appear until another unrelated change forced a re-render.
- **Repro:** Open a card's `⋯` menu on the Board, click **Pin to top** or a tab swatch, and inspect the card immediately.
- **Root cause:** `boardStamp` in `quire-app.tsx` hashed `title`, `edited`, and `diskName` while omitting `tab`, `pinned`, `sort`, and `tabFilter`, so `memo(BoardView)` skipped re-rendering whenever card order did not change.
- **Fix:** Included `tab`, `pinned`, `sort`, and `tabFilter` in `boardStamp`. `src/components/quire/quire-app.tsx`.
- **Guards:** `BS6` in `scripts/qa-board-stress.mjs`.

## FB-72 — Board preferences (`tab`/`manual` sort, collapsed sidebar, templates, full zoom range) were lost on reload

- **Severity:** high
- **Fixed in:** 0.8.2
- **Symptom:** Selecting `Tab colour` or `Manual (drag)` board order, collapsing the Focus sheet list, enabling Follow system light/dark, or saving templates reset to defaults after reloading.
- **Repro:** Set Board order to `Manual (drag)`, collapse the Focus sidebar, save a template, wait for autosave, and reload.
- **Root cause:** `ensureLoaded()` in `src/components/quire/store.ts` hardcoded `SORTS = ["recent", "title"]`, clamped `zoom` to `12..28` instead of `10..40`, and omitted `sideCollapsed`, `followSystemTheme`, and `templates`.
- **Fix:** Updated `SORTS` to include all four sort modes, matched zoom clamping to `10..40`, and restored `sideCollapsed`, `followSystemTheme`, and validated `templates` in `ensureLoaded()`. `src/components/quire/store.ts`.
- **Guards:** `BS15` in `scripts/qa-board-stress.mjs`.

## FB-73 — Card checklist badges and rapid edits went stale on the Board

- **Severity:** medium
- **Fixed in:** 0.8.2
- **Symptom:** Toggling checkboxes below line 8 or clicking **Board** immediately after editing could show stale checklist counts or preview text on the card.
- **Repro:** Tick a checkbox past line 8 and click **Board** immediately.
- **Root cause:** `NoteCard`'s custom `memo` comparator omitted `info.text` (so checklist toggles below the 8-line preview looked identical), `touch()` throttled `edited` updates for 15 s without invalidating `cardCache`, and `cardTick` lagged by 500 ms on immediate view switches.
- **Fix:** Added `x.text === y.text` to `NoteCard`'s memo comparator, called `forgetCard(id)` in `touch()`, and flushed `cardTick` + `forgetCard(activeId)` in `toBoard()` and `activate()`. `src/components/quire/board.tsx`, `src/components/quire/quire-app.tsx`.
- **Guards:** `BS1`, `BS2` in `scripts/qa-board-stress.mjs`.

## FB-74 — Toggling a list/checklist off failed inside multi-paragraph notes

- **Severity:** medium
- **Fixed in:** 0.8.2
- **Symptom:** Selecting checklist or bullet lines in a note that also contained regular prose and clicking **Lists → Checklist [ ]** failed to remove the checklist markers.
- **Repro:** Create a note with a heading paragraph followed by `[ ] one`, place the caret on `[ ] one`, and click **Lists → Checklist [ ]**.
- **Root cause:** `applyListStyle()` in `src/lib/quire/lists.ts` checked `parsed.every(...)` across all lines of the block (where unselected lines are `null`) instead of only `parsed.slice(firstLine, lastLine + 1)`.
- **Fix:** Scoped `allSame` to the selected line slice. `src/lib/quire/lists.ts`, `src/lib/quire/lists.test.ts`.
- **Guards:** `applies, continues and removes a checklist` (`npm test`); `BS4` in `scripts/qa-board-stress.mjs`.

## FB-75 — Filtered Focus sidebar hid newly created sheets, manual Move skipped hidden entries, and Board drag/ResizeObserver lacked hardening

- **Severity:** medium
- **Fixed in:** 0.8.2
- **Symptom:** Creating a new sheet while a Board tab filter was active hid the new sheet from the Focus sidebar; manual `Move earlier`/`Move later` could swap with a hidden/pinned entry instead of the visible neighbour; `BoardView`'s `ResizeObserver` updated column state synchronously; and drag listeners lacked `pointercancel`/`blur` cleanup and non-Element target guards.
- **Fix:** Clear `tabFilter` on new/template/opened sheets and render `allVisible` in the compact Focus sidebar; move relative to the visible same-pinned partition in `moveNote()`; schedule `ResizeObserver` measurements via `requestAnimationFrame` with functional state equality; clean up drag listeners on `pointercancel` and `blur`; and guard `.closest()` against non-Element targets in `board.tsx`, `header-strip.tsx`, `drop-menu.tsx`, and `text-block-ce.tsx`.
- **Guards:** `BS7`, `BS8`, `BS12`, `BS17` in `scripts/qa-board-stress.mjs`.


