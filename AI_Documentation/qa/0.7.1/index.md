# Visual QA 0.7.1

Captured against the Vite dev server (`BASE=http://127.0.0.1:8080`) in Chromium, with the desktop bridge and a stored folder handle so the sheet can open.

## Fixes verified

### Ctrl+B writes a document mark

Select `Hello` and press Ctrl+B. The word is wrapped in `.sb`, the same mark the toolbar Bold button writes. The browser's native `<b>` is not used, so Find and a later repaint keep the bold.

![Ctrl+B paints a document bold mark](./01-ctrl-b-mark.png)

### Table-cell undo refreshes the cell

Type `hello` in a cell and press Ctrl+Z. The cell shows `hell` (one character undone), matching the core. Before the fix the textarea kept `hello` and the next keystroke wrote it back.

![Cell undo refreshes the textarea](./02-cell-undo.png)

### Ctrl+A is a mode that a click leaves

Ctrl+A paints every text block. A click clears that paint, so the next Backspace edits one character instead of wiping the sheet.

![Whole sheet selected](./03-select-all.png)

![Click clears whole-sheet select](./04-select-all-cleared.png)

### Backspace and Delete at a block edge

Each text block is its own contenteditable, so Backspace at the start of the block under an image (or an empty table) used to do nothing. Those keys now remove the neighbouring image or empty table. A table that still holds text takes the caret instead of vanishing.

![Backspace under an image removes the image](./05-backspace-image.png)

![Backspace under an empty table removes the table](./06-backspace-empty-table.png)

![Backspace under a filled table moves into the last cell](./07-filled-table-caret.png)

## Guards

`BASE=http://127.0.0.1:8080 node scripts/qa-editor-ce.mjs` → 14/14 pass:

| Guard | Asserts |
| --- | --- |
| `ctrl-b-document-mark` | Ctrl+B writes `.sb` and no native `<b>` |
| `ctrl-i-document-mark` | Ctrl+I writes `.si` |
| `ctrl-enter-opens-url` | Ctrl+Enter calls `window.open` with the URL |
| `ctrl-shift-v-plain` | Ctrl+Shift+V inserts TSV text; no table and no image |
| `click-clears-select-all` | a click drops `.is-select-all` |
| `backspace-after-select-all-click-keeps-text` | Backspace after that click deletes one character |
| `select-all-cut` | Ctrl+A then Ctrl+X copies the sheet and clears it |
| `cell-undo-refreshes-dom` | Ctrl+Z in a cell updates the textarea |
| `cell-ctrl-b` | Ctrl+B in a cell writes `.sb` |
| `backspace-deletes-image-above` | Backspace at the start of the block under an image removes it |
| `delete-removes-image-below` | Delete at the end of the block above an image removes it |
| `backspace-removes-empty-table-above` | Backspace under an empty table removes it |
| `delete-removes-empty-table-below` | Delete above an empty table removes it |
| `backspace-after-filled-table-enters-cell` | Backspace under a filled table focuses the last cell and keeps the text |
