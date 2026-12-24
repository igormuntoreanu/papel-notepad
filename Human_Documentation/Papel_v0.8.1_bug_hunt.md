# Papel 0.8.1 — bug hunt after 0.8.0

This note records a pass over the 0.8.0 release, including the human changelog in `Human_Documentation/Papel_UX_and_Features_Changelog.docx`. Four problems in that release are fixed in 0.8.1.

## What was checked

The 0.8.0 changelog describes 20 interface changes and 20 features. The pass opened the app in the browser with a desktop folder bridge and exercised the new pieces: board cards and checklist counts, version-history previews, the command palette, print, always-on-top, and the reload-from-disk banner.

Checklist counts, version previews, and the Saved pill behaved as described. The failures below did not.

## Bugs found in 0.8.0

### Reload from disk destroyed the sheet

The banner said the file had changed outside Papel. Reload from disk then put the raw `.papel` JSON into the sheet, for example:

`{"format":"papel","version":3,...,"blocks":[{"type":"text","text":"Original sheet text"}]}`

The sheet was marked unsaved, so the next autosave could write that JSON back as the note.

0.8.1 loads the file the same way Open does. After reload, the sheet shows the text from disk, the title follows the first line again, and the banner clears.

### Typing erased the warning and the outside edit

After the banner appeared, typing one character cleared it. Folder autosave then wrote Papel's older copy over the file. If the first line had changed, Papel also renamed the file and deleted the outside copy.

0.8.1 keeps the banner while you type, and it does not write that sheet until you reload or press Ctrl+S. Ctrl+S is the explicit choice to keep the copy on screen.

### Board shortcuts did nothing

The header and the 0.8.0 notes advertise Ctrl+K for the palette, Ctrl+P for print, and Ctrl+Shift+T to keep the window on top. On the board, those keys did nothing. They worked only after a sheet was open.

0.8.1 runs those shortcuts on the board too. Ctrl+P prints.

### The palette dropped commands on a large board

The palette showed at most 24 rows, and sheets came first. With 24 or more sheets, New sheet, Print, and the paper choices were missing from the list.

0.8.1 shows the full list and scrolls it. Commands, templates, and papers are listed before sheets, so New sheet stays at the top.

## How 0.8.1 was checked

- `npm test`: 40 script tests and 101 unit tests passed.
- `tsc --noEmit` passed.
- `node scripts/qa-081.mjs` passed D1, D2, K1, K2, K3, and P1 against the running app.
- `node scripts/qa-snap.mjs` passed SN1–SN7.
- Browser checks confirmed reload shows `External edit`, the side list title updates, and the palette opens with New sheet first.

Some older guards in `AI_Documentation/FIXED-BUGS.md` still look for the pre-0.8 interface. `scripts/verify-bugs.mjs` waits for `textarea.editor`, which the contenteditable sheet no longer uses. `qa-layout-path.mjs` LP3 expects the full path on a card, while 0.8.0 shows the filename. `qa-table-skins.mjs` looks for the old skin cards. `qa-editor-ce.mjs` still confirms a bin checkbox that 0.8.0 removed. Those scripts fail on 0.8.0 as well as on 0.8.1. The editor checks that still match the current sheet passed, including marks, paste, tables, images, and Page Down.

## Models, skills, and artifacts

- Model: Composer, the model running this session. No other model was called.
- Skills: the Adapter workspace sign-in was declined, so no Adapter notes were read or written. The design skill is for extracting a website's visual system and was not used. The document is a new Markdown file in `Human_Documentation`, separate from the 0.8.0 `.docx`.
- Artifacts: Playwright against the Vite app at `http://127.0.0.1:8080`, with a mock desktop folder; screenshots of the broken JSON reload, the repaired reload, and the palette; `npm test`; `tsc --noEmit`; `scripts/qa-081.mjs`; `scripts/qa-snap.mjs`.
