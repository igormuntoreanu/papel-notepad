# Papel — AI Documentation

Handover pack for people and AI agents picking up Papel.

| File | Read it for |
| --- | --- |
| [BUSINESS.md](./BUSINESS.md) | What Papel is, who it is for, scope, features, requirements, open questions. |
| [TECHNICAL.md](./TECHNICAL.md) | Architecture, stack, data flow, file formats, setup, design decisions, known issues. |
| [FIXED-BUGS.md](./FIXED-BUGS.md) | Bugs already fixed, and the test that must still pass for each one. |

## Quick facts

- **Product**: Papel, a light notepad that looks like paper. English UI.
- **Platform today**: web browser, the Windows desktop build (Tauri 2 / WebView2, folder-portable zip), the Linux desktop build (Tauri 2 / WebKitGTK 4.1: portable tarball, Arch package, Ubuntu/Debian `.deb`, and AppImage), and the macOS desktop build (Tauri 2 / WKWebView, universal `.dmg`).
- **Former name**: Quire. Code identifiers (`QuireApp`, `quire-core`, `quire-wasm`, `src/lib/quire`) still use the old name. `.quire` files still open.
- **Repository**: `github.com/igormuntoreanu/papel-notepad` (public).
- **State as of 0.7.3**: Closing the open sheet stays in the editor on the neighbouring sheet. The sheet header has a labeled Board button. The board appears when no sheets remain, or when Board or Escape is used. **State as of 0.7.2**: PageUp and PageDown move by one visible page of the sheet, including wrapped lines, and keep the caret on screen. They also continue past an image or table into the next text. The 0.7.1 editor fixes underneath stay. **State as of 0.7.1**: fixes contenteditable editor regressions left after the textarea renderer was retired — Ctrl+B/I/U write document marks, Ctrl+Enter opens a URL, Ctrl+Shift+V stays plain, Ctrl+A no longer sticks (so the next Backspace cannot wipe the sheet), Ctrl+X cuts a whole-sheet selection, table-cell undo and Ctrl+B work, and Backspace/Delete at a block edge remove a neighbouring image or empty table. The 0.7.0 toolbar underneath it is unchanged. **State as of 0.7.0**: reworks the sheet toolbar into three task groups (Text, Colour and insert, Document) with 15 controls instead of 23, replaces the five bare colour dots with two chip pickers that name their current colour, and turns Format into a two-column popover that no longer scrolls at desktop widths, with the zoom control as a stepper labelled in pixels. The 0.6.5 platform release underneath it is unchanged — the macOS universal app and the Ubuntu/Debian `.deb` plus AppImage, on top of the 0.6.4 Linux desktop build (portable tarball and an Arch package; see the README). The 0.6.3 editor release stays: the sheet toolbar stays available while Find is open (Find adds a row instead of replacing it), the Format and Save menus are keyboard-operable — arrow keys, Home/End, Escape back to the trigger — with selection ticks kept out of the accessible names, toolbar targets are 32px with 6px gaps, the popover edge is derived from the active skin's ink, the Format label survives the narrow breakpoint, and the date menu says it inserts a time. Twelve paper skins, a quieter toolbar with Format and Save menus, tickable checklists, first-line titles, card tabs/pins, a Bin, and per-sheet version history.

## Rules for an AI continuing this work

1. Treat [TECHNICAL.md](./TECHNICAL.md) as the map; verify against code before changing anything.
2. Visual changes live in `src/styles.css` and `src/components/quire/*`. The Rust core and the `.papel` format should only change with a version bump and a migration path.
3. There is no auth/database scaffolding left. `scripts/` holds build, packaging and manual QA harnesses.
4. Keep typing fast. Measure per-keystroke frame time in a production build after any change to the sheet, cards, or textures (see TECHNICAL.md §8).
5. Do not reintroduce night mode unless asked; it was removed on purpose.
6. Items in the "Gaps" sections are not decisions. Ask the owner.
7. Before shipping, re-run every guard in [FIXED-BUGS.md](./FIXED-BUGS.md). Add an entry when a bug is fixed.
