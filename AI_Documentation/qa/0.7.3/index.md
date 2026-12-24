# Visual QA 0.7.3

Captured against the Vite dev server (`BASE=http://127.0.0.1:8080`) in Chromium, with the desktop bridge and a stored folder handle so the sheet can open.

## Fixes verified

### The sheet header has a labeled Board button

The open sheet shows a Board button with the grid icon and the word Board, next to the sheet title. The old control was an unlabeled back arrow.

![Open sheet with the labeled Board button](./01-sheet-board-button.png)

### Closing the open sheet keeps the editor on the next sheet

Travel plan, Shopping list, and Morning notes are on the board, newest first. Deleting Travel plan leaves Shopping list open in the editor.

![After deleting Travel plan, Shopping list stays open](./02-close-opens-neighbour.png)

### The Board button returns to the board

From that neighbouring sheet, Board shows the remaining cards.

![Board after the labeled Board button](./03-board-after-button.png)

### The Board label stays visible on a narrow window

At 420px the sheet Board button still shows the word Board. The window-strip Board control is icon-only at that width.

![Narrow window with the sheet Board button](./04-narrow-board-button.png)

## Guards

`BASE=http://127.0.0.1:8080 node scripts/qa-editor-ce.mjs` → 22/22 pass. The 0.7.2 guards still pass, plus:

| Guard | Asserts |
| --- | --- |
| `close-open-sheet-opens-neighbour` | Deleting the open sheet leaves the editor on the next sheet in board order |
| `sheet-board-button-returns-to-board` | The sheet Board button shows the remaining cards |
| `close-last-in-order-opens-previous` | Deleting the last sheet in board order opens the previous one |
| `close-only-sheet-goes-to-board` | Deleting the only remaining sheet shows the empty board |
| `close-from-board-stays-on-board` | Deleting a card from the board stays on the board |
