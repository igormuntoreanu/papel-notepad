# Visual QA 0.7.5

Table rules and the Insert table picker now follow each skin's ink.

- Dark papers use a light rule: `table-chalkboard.png`, `table-terminal.png`, `table-blueprint.png`, and the matching `picker-*.png` files.
- Light papers keep a dark hairline drawn from that skin's ink: `table-sulphite.png`, `table-paper.png`, `table-ink.png`, `table-carbon.png`, `table-legal-pad.png`, `table-manila.png`, `table-newsprint.png`, `table-washi.png`, `table-index-card.png`.
- Contrast of the rule against the sheet is checked by `scripts/qa-table-skins.mjs` (`TS1`, `TS2`, `TS3`).
