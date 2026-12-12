# Papel

A light notepad on paper. Notes are torn-paper cards on a kraft desk; open one and it becomes the big sheet, with the other cards in a column beside it. Twelve paper skins: Sulphite (default), Paper, Ink, Carbon, Blueprint, Terminal, Legal Pad, Manila, Newsprint, Washi, Index Card and Chalkboard. Every sheet is plain text: no code languages, no syntax colouring.

- **Board**: every sheet is a card with a preview, word and line counts, last edit, and a dot when it is not saved to a file. Cards are ordered by *Last edited* or *Title*; pin a card to float it to the top and give it a coloured tab from the card's `…` menu. A new sheet takes its title from its first line until you rename it.
- **Bin and version history**: deleting a sheet moves it to the Bin (Settings → Bin) instead of destroying it; restore it or delete it for good there. Each sheet also keeps up to 20 *saved versions* — one on every save and at most one every two minutes while typing — which you can restore from the Save menu, Settings, or a card's `…` menu.
- **Search**: the field in the status strip searches every sheet. Enter or the loupe finds the text and paints the matches yellow so you can see where they are, opening the first sheet that has one; nothing is written to the sheet and clearing the field takes the yellow away. Board order (Title or Last edited) lives under Settings.
- **Styles**: select text, then use the strip on the sheet for bold, italic, underline, strikethrough and ink colors (Ctrl+B / Ctrl+I / Ctrl+U / Ctrl+Shift+X); highlighters live in the Format menu. A block also carries a face (four: Plex Sans, Inter, Plex Mono, Fira Code), a paragraph style (Title to Body) and, with Word Wrap off, left/centre/right alignment. Ink colors are Black, Wax red, Blue, Green and Pencil on light paper; the five brighter inks are offered on the dark Blueprint and Terminal skins only.
- **Lists and checklists**: bullet, `1.`, `1)` and `a.` lists, nesting three levels deep with automatic numbering (`1.`, `1.1.`, `1.1.1.`); Enter continues the list, Tab and Shift+Tab nest and lift. Choose **Checklist [ ]** in the Lists menu, then click a box to tick it: checked lines get a pencil strike-through. Checklists are plain `[ ]` / `[x]` text, so they survive `.txt` saves.
- **Box selection**: hold Alt and drag to select a rectangle of columns across lines; Ctrl+C copies just those columns and Delete removes them.
- **Word Wrap and zoom**: wrap long lines or scroll them sideways; tables keep their own horizontal scroller. Zoom from the Format menu or with Ctrl and the mouse wheel, 10-40 px.
- **Autocorrect**: fixes common English typos as you type on prose sheets (`teh` → `the`, `dont` → `don't`). Ctrl+Z undoes a fix. Turn it off under Settings.
- **Links**: pasted http(s) URLs come in as Blue underlined links. Hold Ctrl (Cmd on macOS) and the pointer turns into a hand with the URL as a tooltip; Ctrl+click (or Ctrl+Enter on the plain-text renderer) opens it in your browser.
- **Images**: paste screenshots straight onto the sheet.
- **Find**: Ctrl+F on an open sheet opens find, replace, and go to line.

Plain text saves as `.txt`. A sheet with pasted images, tables, styles or a block look saves as `.papel` (JSON; version 1 and `.quire` files still open). Pasting grid-shaped text from Excel, Sheets or a CSV creates a table.

Fixed editor bugs and the checks that guard them: [AI_Documentation/FIXED-BUGS.md](AI_Documentation/FIXED-BUGS.md).

## Desktop (Windows)

The Desktop build is **v1**: a Tauri 2 shell that wraps the web app in WebView2 and owns the
filesystem through a small bridge, shipped as a folder-portable zip. Build it with:

```bash
npm run build:desktop     # static bundle the shell embeds
npm run tauri:build       # the shell itself
npm run package:v1        # dist-portable/papel-<version>-portable-v1.zip
```

The Electron and Rust/egui experiments are retired for now and are not part of the build path;
their sources are not tracked in this repository.

## Desktop (Linux and Arch Linux)

The Linux build is the same Tauri 2 shell, using WebKitGTK 4.1 instead of WebView2. A `v*` tag
publishes two files next to the Windows zip:

- `papel-<version>-linux-x64.tar.gz` — unpack and run `./papel`. Notes stay in `data/` beside the binary.
- `papel-notepad-<version>-1-x86_64.pkg.tar.zst` — Arch package. The command is `papel`, and notes stay in `$XDG_DATA_HOME/papel` (usually `~/.local/share/papel`).

Install the Arch package with:

```bash
sudo pacman -U papel-notepad-<version>-1-x86_64.pkg.tar.zst
```

That pulls in `webkit2gtk-4.1`, `gtk3` and `zenity` (the folder and save dialogs). When an XDG desktop portal is installed, Papel uses it first and falls back to zenity.

`PAPEL_DATA_DIR` overrides the data directory on every platform.

### Build on Arch

From a git checkout, with the Tauri prerequisites installed:

```bash
sudo pacman -S --needed webkit2gtk-4.1 gtk3 base-devel curl wget file openssl pkgconf nodejs npm rust zenity librsvg
cd packaging/arch
makepkg -si
```

`pkgver` in `packaging/arch/PKGBUILD` matches `shells/tauri/src-tauri/tauri.conf.json`.

### Build the Linux artifacts on any distro

WebKitGTK 4.1 development files, GTK 3, a C compiler, pkg-config, Node and Rust are required. Then:

```bash
npm ci
npm run tauri:build
npm run package:linux
```

`package:linux` writes both the tarball and the `.pkg.tar.zst` under `dist-portable/`. The GitHub workflow builds those inside `archlinux:base-devel`, so the files on a release are linked against Arch's WebKitGTK.

## Desktop (Ubuntu, Debian, and AppImage)

A `v*` tag also publishes two files built on Ubuntu 22.04, so the binary's glibc runs on Ubuntu 22.04 and later, Debian 12, and Linux Mint:

- `papel-notepad_<version>_amd64.deb` — Debian package. The command is `papel`. Notes stay in `$XDG_DATA_HOME/papel` (usually `~/.local/share/papel`), the same place as the Arch package.
- `papel-<version>-linux-x64.AppImage` — one file. Notes stay in `$XDG_DATA_HOME/papel` as well.

Install the deb with:

```bash
sudo apt install ./papel-notepad_<version>_amd64.deb
```

That pulls in `libwebkit2gtk-4.1-0`, `libgtk-3-0`, and `zenity` (the folder and save dialogs). The package registers a desktop entry, the bound-notepad icon, and the `.papel` and `.quire` types, so a file manager can open them with Papel.

Run the AppImage with:

```bash
chmod +x papel-<version>-linux-x64.AppImage
./papel-<version>-linux-x64.AppImage
```

Opening an AppImage needs FUSE: `libfuse2` on Ubuntu 22.04, `libfuse2t64` on Ubuntu 24.04. The image is built against WebKitGTK 4.1. If it reports a missing library, install `libwebkit2gtk-4.1-0` and `libgtk-3-0`.

`PAPEL_DATA_DIR` overrides the data directory here too.

## Desktop (macOS)

A `v*` tag publishes a universal build (Apple Silicon and Intel in one app):

- `papel-<version>-macos-universal.dmg` — open the disk image and drag Papel to Applications.
- `papel-<version>-macos-universal.app.tar.gz` — the same `.app`, packed for systems that do not mount a dmg.

The app is ad-hoc signed and not notarized, so Gatekeeper blocks the first launch after download. Right-click Papel, choose Open, and confirm. If macOS says the app is damaged, clear the quarantine flag:

```bash
xattr -dr com.apple.quarantine /Applications/Papel.app
```

A `.app` keeps its notes in `~/Library/Application Support/papel`. WKWebView cannot be pointed at an arbitrary folder, so the web view profile lives in Apple's WebKit store for this app; `folders.json` and the folder allowlist stay in Application Support. `PAPEL_DATA_DIR` still overrides the data directory. Double-clicking a `.papel` or `.quire` file opens it in Papel.

The window uses the macOS traffic lights. Cmd+C, Cmd+V, Cmd+Z, Cmd+A, Cmd+Q, and Cmd+H go through the menu bar, which is what WKWebView requires for those shortcuts.

## Run

```bash
npm install
npm run dev
```

The editor core is Rust (`rust/quire-core`), compiled to WebAssembly for the browser. Rebuild it with:

```bash
cd rust
cargo build -p quire-wasm --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir ../src/lib/quire/pkg target/wasm32-unknown-unknown/release/quire_wasm.wasm
```

`wasm-bindgen` must match the pinned crate version (0.2.129). Run the core tests with `cargo test -p quire-core`.
