# Visual QA 0.7.2

Captured against the Vite dev server (`BASE=http://127.0.0.1:8080`) in Chromium, with the desktop bridge and a stored folder handle so the sheet can open.

## Fixes verified

### PageDown moves one visible page and keeps the caret on the sheet

Word wrap is on. Forty long lines are pasted, the caret starts at Ln 1, and PageDown lands on Ln 10. The caret stays inside the sheet. The old handler jumped to about Ln 27 and left the caret below the visible page.

![Wrapped note at the start](./01-wrap-start.png)

![PageDown lands on the next visible page](./02-wrap-pagedown.png)

### PageUp returns to the start

From that PageDown position, PageUp returns to Ln 1 and scroll 0, with the caret still on the sheet.

![PageUp returns to the start of the wrapped note](./03-wrap-pageup.png)

### PageDown continues past an image

The caret starts at the end of the text above a pasted image. PageDown moves into the text under the image.

![Caret above the image](./04-before-pagedown-image.png)

![PageDown moves to the text under the image](./05-pagedown-crosses-image.png)

## Guards

`BASE=http://127.0.0.1:8080 node scripts/qa-editor-ce.mjs` → 17/17 pass. The 0.7.1 guards still pass, plus:

| Guard | Asserts |
| --- | --- |
| `page-down-wrap-keeps-caret-visible` | PageDown on a wrapped note advances less than the old 26-line jump, scrolls the sheet, and leaves the caret fully inside it near the left edge |
| `page-up-returns-to-start` | PageUp returns to Ln 1 and scroll 0 with the caret on the sheet |
| `page-down-crosses-image` | PageDown from the text above an image focuses the text block below it |
