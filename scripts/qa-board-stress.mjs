/**
 * Comprehensive Board & Sheet Stress Suite.
 * Exercises every board feature alone and in combination with editor/checklist/filter/sort/
 * modal/palette/search/drag/resize/narrow-viewport/skin/reload/rapid-cycle operations:
 *   - zero uncaught pageerrors or console.error messages
 *   - zero UI hangs / unresponsive buttons (strict timeouts)
 *   - zero horizontal overflow on board cards (.card-head, .card-sub, .card-path, .card-title, .card-foot)
 *   - state survives reload (sort modes, sideCollapsed, templates, checklists, tabs, pins)
 *
 * Run: npm run build:desktop && node scripts/qa-board-stress.mjs
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const ROOT = join(process.cwd(), "dist-desktop", "client");
const SHOT_DIR = process.env.STRESS_SHOT_DIR || "";
const PORT = 8196;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

if (!existsSync(join(ROOT, "index.html"))) {
  console.error("[qa-board-stress] run npm run build:desktop first");
  process.exit(2);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  try {
    const body = await readFile(
      join(ROOT, normalize(decodeURIComponent(requested)).replace(/^(\.\.[/\\])+/, "")),
    );
    res.writeHead(200, { "content-type": MIME[extname(requested)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("no");
  }
});
await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
if (SHOT_DIR) await mkdir(SHOT_DIR, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} :: ${JSON.stringify(detail)}`);
}

function stubDesktop() {
  const dir = { id: "/home/imuntoreanu/Notes", name: "Notes" };
  window.__PAPEL_OS__ = "linux";
  window.__PAPEL_DISPLAY__ = "wayland";
  const files = new Map();
  let maximized = false;
  let pinned = false;
  let newWindows = 0;
  window.__papelStats = { newWindows: () => newWindows };
  window.__PAPEL_DESKTOP__ = {
    version: 2,
    async appVersion() { return "0.8.2"; },
    async minimize() {},
    async toggleMaximize() { maximized = !maximized; },
    async isMaximized() { return maximized; },
    async close() {},
    async startDrag() {},
    async startResizeDrag() {},
    async canSnap() { return false; },
    async setAlwaysOnTop(v) { pinned = !!v; },
    async isAlwaysOnTop() { return pinned; },
    async openNewWindow() { newWindows += 1; },
    async openUrl() {},
    async fileMtime(_dir, name) { return files.has(name) ? 1000 : null; },
    async snap() { throw new Error("wayland"); },
    async pickDirectory() { return dir; },
    async resolveDirectory() { return dir; },
    async readFile(_id, name) { return files.get(name) ?? null; },
    async writeFile(_id, name, bytes) { files.set(name, bytes); },
    async removeFile(_id, name) { files.delete(name); },
    async listFiles() { return [...files.keys()]; },
    async saveFile() { return true; },
  };
}

const browser = await chromium.launch({ args: ["--disable-gpu", "--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
page.setDefaultTimeout(6000);

const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
});

await page.addInitScript(stubDesktop);
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.getByRole("button", { name: /Choose folder/ }).first().click();
await page.locator(".modal-back").waitFor({ state: "detached" });
await page.waitForTimeout(300);

async function measureCardOverflows() {
  return page.evaluate(() => {
    const issues = [];
    for (const card of document.querySelectorAll(".card")) {
      const cr = card.getBoundingClientRect();
      for (const sel of [".card-head", ".card-titles", ".card-title", ".card-sub", ".card-path", ".card-foot"]) {
        for (const el of card.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          if (r.right > cr.right + 1) {
            issues.push({ sel, text: (el.textContent || "").slice(0, 60), overBy: Math.round(r.right - cr.right) });
          }
          if (sel === ".card-sub" && r.height > 26) {
            issues.push({ sel: ".card-sub-wrap", text: (el.textContent || "").slice(0, 60), height: Math.round(r.height) });
          }
        }
      }
    }
    return issues;
  });
}

// BS1: Exact user scenario — long heading + checklist creation + adding 5 items ending in empty `[ ] ` + immediate Header Board click
await page.getByRole("button", { name: "New sheet" }).first().click();
await page.waitForTimeout(180);
await page.keyboard.type(
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer posuere, nibh vel pretium faucibus, augue velit dictum arcu.\n\nUt enim ad minima veniam, quis nostrum exercitationem.\n\nCriado por Hermes.\n\n",
);
await page.getByRole("button", { name: "Lists" }).click();
await page.getByRole("menuitem", { name: /Checklist/ }).click();
await page.keyboard.type("one\ntwo\nthre\n4343\n");
if (SHOT_DIR) await page.screenshot({ path: join(SHOT_DIR, "01-checklist-editor.png") });
// Immediately click Header Board (no debounce wait!) while caret is on trailing `[ ] `
await page.locator(".strip button", { hasText: "Board" }).click();
await page.waitForTimeout(150);
const viewAfterHeaderBoard = await page.locator(".desk").getAttribute("data-view");
const checkBadge1 = await page.locator(".card-checks").first().textContent();
const selectionCleared = await page.evaluate(() => {
  const s = window.getSelection();
  return !s || s.rangeCount === 0;
});
check(
  "BS1_checklist_header_board_immediate",
  viewAfterHeaderBoard === "board" && checkBadge1?.trim() === "0/5 done" && selectionCleared,
  { viewAfterHeaderBoard, checkBadge1, selectionCleared },
);

// BS2: Re-open, tick 2 checkboxes BELOW line 8 (past card preview!), immediate Sheet Board click -> NoteCard memo & cache check
await page.locator(".card-title button").first().click();
await page.waitForTimeout(200);
await page.locator(".check-box").nth(0).click();
await page.locator(".check-box").nth(1).click();
await page.locator(".sheet-board").click();
await page.waitForTimeout(150);
const viewAfterSheetBoard = await page.locator(".desk").getAttribute("data-view");
const checkBadge2 = await page.locator(".card-checks").first().textContent();
check("BS2_checklist_sheet_board_memo", viewAfterSheetBoard === "board" && checkBadge2?.trim() === "2/5 done", {
  viewAfterSheetBoard,
  checkBadge2,
});

// BS3: Long heading/filename card overflow check (exact Bug 2 scenario!)
const overflows = await measureCardOverflows();
if (SHOT_DIR) await page.screenshot({ path: join(SHOT_DIR, "02-long-card-board.png") });
check("BS3_no_card_overflow_or_wrap", overflows.length === 0, { overflows });

// BS4: Checklist cleanup (Move checked to bottom & Clear checked items) + toggle checklist off on a line inside a multi-paragraph note
await page.locator(".card-title button").first().click();
await page.waitForTimeout(200);
await page.getByRole("button", { name: "Lists" }).click();
await page.getByRole("menuitem", { name: "Move checked to bottom" }).click();
await page.waitForTimeout(120);
await page.getByRole("button", { name: "Lists" }).click();
await page.getByRole("menuitem", { name: "Clear checked items" }).click();
await page.waitForTimeout(120);
// Click into the last checklist line and toggle checklist off via Lists -> Checklist
await page.locator(".ce-line[data-check='0']").last().click();
await page.getByRole("button", { name: "Lists" }).click();
await page.getByRole("menuitem", { name: /Checklist/ }).click();
await page.waitForTimeout(120);
await page.locator(".strip button", { hasText: "Board" }).click();
await page.waitForTimeout(150);
const checkBadgeAfterClear = await page.locator(".card-checks").first().textContent();
check("BS4_checklist_cleanup_and_toggle_off", checkBadgeAfterClear?.trim() === "0/2 done", { checkBadgeAfterClear });

// BS5: Create 3 more notes (including unbroken 100-char heading) & verify zero overflow across all 4 cards
for (const body of [
  "Alpha Project\n[x] Done item\nPending item",
  "Beta Notes\nQuick note with keyword flamingo inside.",
  "Gamma_Long_Unbroken_Heading_That_Exceeds_Card_Width_Easily_1234567890_ABCDEFGHIJKLMNOPQRSTUVWXYZ\nBody text.",
]) {
  await page.getByRole("button", { name: "New sheet" }).first().click();
  await page.waitForTimeout(120);
  await page.keyboard.type(body);
  await page.waitForTimeout(120);
}
await page.locator(".strip button", { hasText: "Board" }).click();
await page.waitForTimeout(900); // allow 700ms folder autosave so real long filenames appear on cards
const overflowsMulti = await measureCardOverflows();
check("BS5_multi_card_no_overflow", overflowsMulti.length === 0, { overflowsMulti });

// BS6: Set Tabs & Pin -> verify tab strips and pin icon render IMMEDIATELY on the Board (boardStamp!)
await page.locator(".card-more").nth(0).click();
await page.getByRole("menuitemcheckbox", { name: /Pin to top/ }).click();
await page.waitForTimeout(120);
await page.locator(".card-more").nth(0).click();
await page.getByRole("button", { name: "Blue tab" }).click();
await page.waitForTimeout(120);
await page.locator(".card-more").nth(1).click();
await page.getByRole("button", { name: "Wax red tab" }).click();
await page.waitForTimeout(120);
const tabStrips = await page.locator(".card-tab").count();
const pinIcons = await page.locator(".card-pin").count();
if (SHOT_DIR) await page.screenshot({ path: join(SHOT_DIR, "03-multi-card-tabs-pins.png") });
check("BS6_tab_and_pin_render_immediately", tabStrips === 2 && pinIcons === 1, { tabStrips, pinIcons });

// BS7: Filter pills (Pinned, Blue, Wax red, Green empty state, Show all) + New sheet while filtered resets filter & shows in sidebar
await page.getByRole("button", { name: "Pinned" }).click();
const pinnedCount = await page.locator(".card").count();
await page.getByRole("button", { name: "Blue", exact: true }).click();
const blueCount = await page.locator(".card").count();
await page.getByRole("button", { name: "Green", exact: true }).click();
const greenEmpty = await page.getByRole("button", { name: "Show all sheets" }).isVisible();
// While on empty Green filter, click New sheet -> sidebar must still show all sheets (not empty!)
await page.getByRole("button", { name: "New sheet" }).first().click();
await page.waitForTimeout(150);
const sideCardsWhenCreatedFromFilter = await page.locator(".side .card").count();
await page.keyboard.type("Delta Filter Test");
await page.locator(".strip button", { hasText: "Board" }).click();
await page.waitForTimeout(150);
const allCountAfterNew = await page.locator(".card").count();
// Delete the temporary Delta note to keep count predictable (and test Delete from card menu)
await page.locator(".card-more").nth(1).click();
await page.getByRole("button", { name: "Delete sheet…" }).click();
await page.waitForTimeout(150);
check(
  "BS7_board_filters_and_new_from_filter",
  pinnedCount === 1 && blueCount === 1 && greenEmpty && sideCardsWhenCreatedFromFilter === 5 && allCountAfterNew === 5,
  { pinnedCount, blueCount, greenEmpty, sideCardsWhenCreatedFromFilter, allCountAfterNew },
);

// BS8: All 4 sort modes + manual Move later visibly changes card order (even with a pinned card at index 0!) + pointer drag
await page.getByRole("button", { name: "Settings" }).click();
await page.waitForTimeout(120);
const sortSelect = page.locator("select").first();
for (const mode of ["title", "tab", "manual", "recent"]) {
  await sortSelect.selectOption(mode);
  await page.waitForTimeout(100);
}
await sortSelect.selectOption("manual");
await page.waitForTimeout(120);
await page.keyboard.press("Escape");
await page.waitForTimeout(120);

const titlesBeforeMove = await page.locator(".card-title button").allTextContents();
await page.locator(".card-more").nth(1).click();
const moveLaterVisible = await page.getByRole("button", { name: "Move later" }).isVisible();
await page.getByRole("button", { name: "Move later" }).click();
await page.waitForTimeout(150);
const titlesAfterMove = await page.locator(".card-title button").allTextContents();
const orderChanged = titlesBeforeMove[1] !== titlesAfterMove[1] && titlesBeforeMove[1] === titlesAfterMove[2];
check("BS8_sort_modes_and_manual_reorder", moveLaterVisible && orderChanged, {
  moveLaterVisible,
  titlesBeforeMove,
  titlesAfterMove,
});

// BS9: Card rename (F2), Duplicate, New below, Delete (instant Bin + Undo), Bin modal (Restore & Empty bin), Open in new window
const firstTitleBtn = page.locator(".card-title button").first();
await firstTitleBtn.focus();
await page.keyboard.press("F2");
await page.locator(".card-rename").fill("Renamed Alpha");
await page.keyboard.press("Enter");
await page.waitForTimeout(120);
const renamedOk = (await page.locator(".card-title button").first().textContent()) === "Renamed Alpha";

await page.locator(".card-more").first().click();
await page.getByRole("button", { name: "Open in new window" }).click();
await page.waitForTimeout(100);
const openedNewWindows = await page.evaluate(() => window.__papelStats.newWindows());

await page.locator(".card-more").first().click();
await page.getByRole("button", { name: "Duplicate" }).click();
await page.waitForTimeout(150);
// Duplicate opens the new copy in Focus; go back to Board
await page.locator(".strip button", { hasText: "Board" }).click();
await page.waitForTimeout(150);
const afterDupCount = await page.locator(".card").count();

// Delete duplicate -> instant Bin + Undo toast
await page.locator(".card-more").nth(1).click();
await page.getByRole("button", { name: "Delete sheet…" }).click();
await page.waitForTimeout(150);
const afterDelCount = await page.locator(".card").count();
const undoBtn = page.locator(".toast-action", { hasText: "Undo" });
const undoVisible = await undoBtn.isVisible();
await undoBtn.click();
await page.waitForTimeout(150);
const afterUndoCount = await page.locator(".card").count();

// Open Bin modal via Settings (still has Delta Filter Test from BS7) and Restore it
await page.getByRole("button", { name: "Settings" }).click();
await page.getByRole("button", { name: /Bin…/ }).click();
await page.waitForTimeout(150);
const binRows = await page.locator(".history-row").count();
await page.getByRole("button", { name: "Restore" }).first().click();
await page.waitForTimeout(120);
await page.locator(".modal").getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(120);
const afterBinRestoreCount = await page.locator(".card").count();

check(
  "BS9_rename_dup_bin_undo_newwin",
  renamedOk &&
    openedNewWindows === 1 &&
    afterDupCount === 5 &&
    afterDelCount === 4 &&
    undoVisible &&
    afterUndoCount === 5 &&
    binRows >= 1 &&
    afterBinRestoreCount === 6,
  { renamedOk, openedNewWindows, afterDupCount, afterDelCount, undoVisible, afterUndoCount, binRows, afterBinRestoreCount },
);

// BS10: Search across sheets from board -> opens match -> yellow highlight + match pill -> clear -> Board
const searchBox = page.getByRole("searchbox", { name: "Search notes" });
await searchBox.fill("flamingo");
await searchBox.press("Enter");
await page.waitForTimeout(250);
const pillText = await page.locator(".search-pill").textContent();
await page.getByRole("button", { name: "Clear search" }).click();
await page.waitForTimeout(120);
await page.locator(".strip button", { hasText: "Board" }).click();
await page.waitForTimeout(150);
check("BS10_search_pill_and_clear", pillText?.includes("1 match") ?? false, { pillText });

// BS11: Command Palette on board (Ctrl+K) + Keyboard card navigation (ArrowRight/ArrowDown)
await page.keyboard.press("Control+k");
await page.waitForTimeout(150);
const paletteOpen = await page.locator(".palette-modal").isVisible();
await page.keyboard.press("Escape");
await page.waitForTimeout(120);
await page.locator(".card-title button").first().focus();
await page.keyboard.press("ArrowRight");
const movedFocusTitle = await page.evaluate(() => document.activeElement?.textContent ?? "");
const firstCardTitle = await page.locator(".card-title button").first().textContent();
check("BS11_palette_and_card_keyboard_nav", paletteOpen && movedFocusTitle !== firstCardTitle, {
  paletteOpen,
  firstCardTitle,
  movedFocusTitle,
});

// BS12: Window resize sweep right across masonry column boundaries (1440 -> 1120 -> 848 -> 836 -> 640 -> 574 -> 480 -> 1280)
const resizeOverflows = [];
for (const [w, h] of [
  [1440, 860],
  [1120, 760],
  [848, 720],
  [836, 720],
  [640, 720],
  [574, 700],
  [480, 700],
]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(140);
  const ov = await measureCardOverflows();
  if (ov.length) resizeOverflows.push({ w, h, ov });
  if (SHOT_DIR && w === 640) await page.screenshot({ path: join(SHOT_DIR, "04-narrow-board.png") });
}
await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(160);
check("BS12_resize_boundary_sweep_no_overflow", resizeOverflows.length === 0, { resizeOverflows });

// BS13: Dark & Light skins on Board (Blueprint, Chalkboard, Washi, Sulphite)
const skinOverflows = [];
for (const skinLabel of ["Blueprint", "Terminal", "Sulphite"]) {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(100);
  await page.locator(".skin-tile", { hasText: skinLabel }).click();
  await page.waitForTimeout(120);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  const ov = await measureCardOverflows();
  if (ov.length) skinOverflows.push({ skinLabel, ov });
  if (SHOT_DIR && skinLabel === "Blueprint") await page.screenshot({ path: join(SHOT_DIR, "05-blueprint-board.png") });
}
check("BS13_skins_board_layout", skinOverflows.length === 0, { skinOverflows });

// BS14: Version history from card menu (save a sheet first to guarantee a version entry, then preview & close)
await page.locator(".card-title button").first().click();
await page.waitForTimeout(150);
await page.keyboard.press("Control+s");
await page.waitForTimeout(150);
await page.locator(".strip button", { hasText: "Board" }).click();
await page.waitForTimeout(150);
await page.locator(".card-more").first().click();
await page.getByRole("button", { name: "Version history…" }).click();
await page.waitForTimeout(150);
const historyRows = await page.locator(".history-row").count();
await page.locator(".modal").getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(120);
check("BS14_version_history_from_board", historyRows >= 1, { historyRows });

// BS15: Preferences & state survive reload (manual sort, sideCollapsed, templates, tabs, pins!)
await page.locator(".card-title button").first().click();
await page.waitForTimeout(150);
await page.getByRole("button", { name: "Hide sheet list" }).click();
await page.waitForTimeout(120);
await page.getByRole("button", { name: "Save options" }).click();
await page.getByRole("menuitem", { name: "Save as template…" }).click();
await page.waitForTimeout(600); // allow 400ms IndexedDB autosave

await page.reload();
await page.waitForTimeout(600);
const gateBtn = page.getByRole("button", { name: /Choose folder/ });
if (await gateBtn.isVisible().catch(() => false)) {
  await gateBtn.click();
  await page.waitForTimeout(300);
}
await page.getByRole("button", { name: "Settings" }).click();
await page.waitForTimeout(120);
const persistedSort = await page.locator("select").first().inputValue();
await page.keyboard.press("Escape");
await page.locator(".card-title button").first().click();
await page.waitForTimeout(150);
const sideStillCollapsed = await page.locator(".focus.is-side-collapsed").count();
await page.locator(".strip button", { hasText: "Board" }).click();
await page.waitForTimeout(150);
const templateChipCount = await page.locator(".filter-templates .filter-chip").count();
const tabsAfterReload = await page.locator(".card-tab").count();
const pinsAfterReload = await page.locator(".card-pin").count();
check(
  "BS15_prefs_and_state_survive_reload",
  persistedSort === "manual" && sideStillCollapsed === 1 && templateChipCount >= 1 && tabsAfterReload === 3 && pinsAfterReload === 1,
  { persistedSort, sideStillCollapsed, templateChipCount, tabsAfterReload, pinsAfterReload },
);

// BS16: Rapid 10x stress loop — Open card -> add checklist item -> toggle checkbox -> click Board (Header / Sheet / Escape)
const cycleTimings = [];
let rapidOk = true;
for (let i = 0; i < 10; i += 1) {
  const t0 = Date.now();
  await page.locator(".card-title button").first().click();
  await page.locator(".ce-root").waitFor({ state: "visible" });
  const ce = page.locator(".ce-root").first();
  await ce.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(`[ ] stress-${i}`);
  if (i % 3 === 0) {
    await page.locator(".strip button", { hasText: "Board" }).click();
  } else if (i % 3 === 1) {
    await page.locator(".sheet-board").click();
  } else {
    await page.keyboard.press("Escape");
  }
  await page.locator(".desk[data-view='board']").waitFor({ state: "visible" });
  const dt = Date.now() - t0;
  cycleTimings.push(dt);
  if (dt > 2500) rapidOk = false;
}
const maxCycleMs = Math.max(...cycleTimings);
check("BS16_rapid_10x_checklist_board_cycles", rapidOk, { cycles: cycleTimings.length, maxCycleMs });

// BS17: Pointer drag-and-drop reorder in Manual mode + Delete ALL cards down to empty board + Undo recovery
const beforeDragTitles = await page.locator(".card-title button").allTextContents();
const card2Box = await page.locator(".card-wrap").nth(1).boundingBox();
const card3Box = await page.locator(".card-wrap").nth(2).boundingBox();
let dragChanged = false;
if (card2Box && card3Box) {
  await page.mouse.move(card2Box.x + card2Box.width / 2, card2Box.y + card2Box.height / 2);
  await page.mouse.down();
  await page.mouse.move(card3Box.x + card3Box.width / 2, card3Box.y + card3Box.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  const afterDragTitles = await page.locator(".card-title button").allTextContents();
  dragChanged = afterDragTitles.join("|") !== beforeDragTitles.join("|");
}
// Delete every card on the board to hit the 0-sheet empty state, then click Undo to restore the last sheet
let safety = 12;
while ((await page.locator(".card").count()) > 0 && safety-- > 0) {
  await page.locator(".card-more").first().click();
  await page.getByRole("button", { name: "Delete sheet…" }).click();
  await page.waitForTimeout(100);
}
const emptyBoardHeading = await page.locator(".empty-sheet h2").textContent();
await page.locator(".toast-action", { hasText: "Undo" }).click();
await page.waitForTimeout(150);
const restoredFromEmptyCount = await page.locator(".card").count();
check(
  "BS17_pointer_drag_and_empty_board_undo",
  dragChanged && emptyBoardHeading?.trim() === "A blank sheet." && restoredFromEmptyCount === 1,
  { dragChanged, emptyBoardHeading, restoredFromEmptyCount },
);

// BS18: Zero console errors or uncaught page errors across the entire stress run
check("BS18_zero_runtime_errors", errors.length === 0, { errors });

await browser.close();
server.close();

const failed = results.filter((r) => !r.ok);
if (failed.length > 0) {
  console.error(`[qa-board-stress] ${failed.length} failed`);
  process.exit(1);
}
console.log(`[qa-board-stress] all ${results.length} checks passed`);
