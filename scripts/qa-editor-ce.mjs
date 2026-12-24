/**
 * Content-editable editor regressions found in the 0.7.1 hunt.
 *   BASE=http://127.0.0.1:8080 node scripts/qa-editor-ce.mjs
 */
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://127.0.0.1:8080";
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} :: ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ args: ["--disable-gpu", "--no-sandbox"] });
const page = await (
  await browser.newContext({
    viewport: { width: 1280, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  })
).newPage();
page.setDefaultTimeout(12000);
await page.addInitScript(() => {
  const dir = { id: "d", name: "d" };
  const files = new Map();
  window.__PAPEL_DESKTOP__ = {
    version: 2,
    async appVersion() {
      return "0.7.1";
    },
    async minimize() {},
    async toggleMaximize() {
      return false;
    },
    async isMaximized() {
      return false;
    },
    async close() {},
    async pickDirectory() {
      return dir;
    },
    async resolveDirectory() {
      return dir;
    },
    async readFile(_i, n) {
      return files.get(n) ?? null;
    },
    async writeFile(_i, n, b) {
      files.set(n, b);
    },
    async removeFile(_i, n) {
      files.delete(n);
    },
    async listFiles() {
      return [...files.keys()];
    },
    async saveFile() {
      return true;
    },
  };
  window.__opened = [];
  window.open = (url) => {
    window.__opened.push(String(url));
    return null;
  };
});
await page.goto(`${BASE}/favicon.svg`);
await page.evaluate(async () => {
  const handle = { __papelDesktopDir: { id: "d", name: "d" } };
  await new Promise((res, rej) => {
    const rq = indexedDB.open("papel", 1);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => {
      const db = rq.result;
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(handle, "folderHandle");
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    };
  });
});
await page.goto(`${BASE}/`);
await page.waitForTimeout(900);

async function newSheet() {
  await page.getByRole("button", { name: "New sheet" }).first().click();
  await page.waitForTimeout(280);
  await page.locator(".page .ce-root").last().click();
}
async function text() {
  return page.evaluate(() =>
    [...document.querySelectorAll(".page .ce-root")].map((r) =>
      [...r.querySelectorAll(".ce-line")].map((l) => l.textContent).join("\n"),
    ),
  );
}
async function setRange(start, end) {
  await page.evaluate(
    ({ start, end }) => {
      const root = document.querySelector(".page .ce-root");
      root.focus();
      function pos(offset) {
        const lines = [...root.querySelectorAll(".ce-line")];
        let acc = 0;
        for (let i = 0; i < lines.length; i += 1) {
          const el = lines[i];
          const len = (el.textContent ?? "").length;
          const last = i === lines.length - 1;
          if (offset <= acc + len || last) {
            const col = Math.max(0, Math.min(offset - acc, len));
            const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            let n,
              count = 0,
              target = { node: el, off: 0 };
            while ((n = w.nextNode())) {
              const l = n.textContent.length;
              if (count + l >= col) {
                target = { node: n, off: col - count };
                break;
              }
              count += l;
            }
            return target;
          }
          acc += len + 1;
        }
      }
      const a = pos(start);
      const b = pos(end);
      const r = document.createRange();
      r.setStart(a.node, a.off);
      r.setEnd(b.node, b.off);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    },
    { start, end },
  );
}

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

await newSheet();
await page.keyboard.type("Hello world");
await setRange(0, 5);
await page.keyboard.press("Control+B");
await page.waitForTimeout(150);
check(
  "ctrl-b-document-mark",
  (await page.locator(".page .ce-root .sb").count()) === 1 && (await page.locator(".page .ce-root b").count()) === 0,
  { html: await page.locator(".page .ce-root").innerHTML() },
);

await setRange(6, 11);
await page.keyboard.press("Control+I");
await page.waitForTimeout(120);
check("ctrl-i-document-mark", (await page.locator(".page .ce-root .si").count()) === 1, {
  html: await page.locator(".page .ce-root").innerHTML(),
});

await newSheet();
await page.evaluate(async () => navigator.clipboard.writeText("see https://example.com/app"));
await page.keyboard.press("Control+V");
await page.waitForTimeout(150);
await page.evaluate(() => {
  const root = document.querySelector(".page .ce-root");
  root.focus();
  const t = root.querySelector(".ce-line").firstChild;
  const walk = document.createTreeWalker(root.querySelector(".ce-line"), NodeFilter.SHOW_TEXT);
  let n,
    acc = 0;
  const targetOff = 8;
  let target = { node: t, off: 0 };
  while ((n = walk.nextNode())) {
    const l = n.textContent.length;
    if (acc + l >= targetOff) {
      target = { node: n, off: targetOff - acc };
      break;
    }
    acc += l;
  }
  const r = document.createRange();
  r.setStart(target.node, target.off);
  r.collapse(true);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
});
await page.keyboard.press("Control+Enter");
await page.waitForTimeout(120);
check("ctrl-enter-opens-url", (await page.evaluate(() => window.__opened)).some((u) => u.includes("example.com")), {
  opened: await page.evaluate(() => window.__opened),
});

await newSheet();
await page.evaluate(
  async (png) => {
    const bin = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": new Blob(["Name\tQty\nApple\t2"], { type: "text/plain" }),
        "text/html": new Blob(
          ["<table><tr><td>Name</td><td>Qty</td></tr><tr><td>Apple</td><td>2</td></tr></table>"],
          { type: "text/html" },
        ),
        "image/png": new Blob([bin], { type: "image/png" }),
      }),
    ]);
  },
  PNG,
);
await page.keyboard.press("Control+Shift+V");
await page.waitForTimeout(250);
check(
  "ctrl-shift-v-plain",
  (await page.locator(".sheet-table").count()) === 0 &&
    (await page.locator(".picture").count()) === 0 &&
    ((await text())[0] ?? "").includes("Name"),
  { tables: await page.locator(".sheet-table").count(), images: await page.locator(".picture").count(), text: await text() },
);

await newSheet();
await page.keyboard.type("keep me");
await page.keyboard.press("Control+A");
await page.waitForTimeout(80);
await page.locator(".page .ce-root").click();
await page.waitForTimeout(80);
check("click-clears-select-all", (await page.locator(".ce-root.is-select-all").count()) === 0, {});
await page.keyboard.press("End");
await page.keyboard.press("Backspace");
await page.waitForTimeout(120);
check("backspace-after-select-all-click-keeps-text", ((await text())[0] ?? "").startsWith("keep m"), { text: await text() });

await newSheet();
await page.keyboard.type("cut me");
await page.keyboard.press("Control+A");
await page.keyboard.press("Control+X");
await page.waitForTimeout(200);
check("select-all-cut", ((await text())[0] ?? "") === "" && (await page.evaluate(() => navigator.clipboard.readText())).includes("cut me"), {
  text: await text(),
  clip: await page.evaluate(() => navigator.clipboard.readText()),
});

await newSheet();
await page.getByRole("button", { name: "Insert table" }).click();
await page.getByRole("button", { name: "Insert a 2 by 2 table" }).click();
await page.waitForTimeout(200);
const cell = page.locator("textarea.cell-input").first();
await cell.click();
await page.keyboard.type("hello");
await page.keyboard.press("Control+Z");
await page.waitForTimeout(200);
check("cell-undo-refreshes-dom", (await cell.inputValue()) !== "hello", { dom: await cell.inputValue() });

await cell.click();
await page.keyboard.type("abcd");
await cell.evaluate((el) => el.setSelectionRange(0, 2));
await page.keyboard.press("Control+B");
await page.waitForTimeout(150);
check("cell-ctrl-b", (await page.locator(".table-block .sb").count()) >= 1, {
  html: await page.locator(".table-block .hl").first().innerHTML(),
});

await newSheet();
await page.keyboard.type("KEEP");
await page.evaluate(async (png) => {
  const bin = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([bin], { type: "image/png" }) })]);
}, PNG);
await page.keyboard.press("Control+V");
await page.waitForTimeout(300);
await page.locator(".page .ce-root").last().click();
await page.keyboard.press("Home");
await page.keyboard.press("Backspace");
await page.waitForTimeout(200);
check("backspace-deletes-image-above", (await page.locator(".picture").count()) === 0 && ((await text())[0] ?? "").includes("KEEP"), {
  images: await page.locator(".picture").count(),
  text: await text(),
});

await newSheet();
await page.keyboard.type("AB");
await page.evaluate(async (png) => {
  const bin = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([bin], { type: "image/png" }) })]);
}, PNG);
await page.keyboard.press("Control+V");
await page.waitForTimeout(300);
await page.locator(".page .ce-root").first().click();
await page.keyboard.press("End");
await page.keyboard.press("Delete");
await page.waitForTimeout(200);
check("delete-removes-image-below", (await page.locator(".picture").count()) === 0 && ((await text())[0] ?? "").includes("AB"), {
  images: await page.locator(".picture").count(),
  text: await text(),
});

await newSheet();
await page.keyboard.type("AB");
await page.getByRole("button", { name: "Insert table" }).click();
await page.getByRole("button", { name: "Insert a 2 by 2 table" }).click();
await page.waitForTimeout(200);
await page.locator(".page .ce-root").last().click();
await page.keyboard.press("Home");
await page.keyboard.press("Backspace");
await page.waitForTimeout(200);
check("backspace-removes-empty-table-above", (await page.locator(".sheet-table").count()) === 0 && ((await text())[0] ?? "").includes("AB"), {
  tables: await page.locator(".sheet-table").count(),
  text: await text(),
});

await newSheet();
await page.keyboard.type("AB");
await page.getByRole("button", { name: "Insert table" }).click();
await page.getByRole("button", { name: "Insert a 2 by 2 table" }).click();
await page.waitForTimeout(200);
await page.locator(".page .ce-root").first().click();
await page.keyboard.press("End");
await page.keyboard.press("Delete");
await page.waitForTimeout(200);
check("delete-removes-empty-table-below", (await page.locator(".sheet-table").count()) === 0 && ((await text())[0] ?? "").includes("AB"), {
  tables: await page.locator(".sheet-table").count(),
  text: await text(),
});

await newSheet();
await page.keyboard.type("AB");
await page.getByRole("button", { name: "Insert table" }).click();
await page.getByRole("button", { name: "Insert a 2 by 2 table" }).click();
await page.waitForTimeout(200);
await page.locator("textarea.cell-input").first().click();
await page.keyboard.type("filled");
await page.locator(".page .ce-root").last().click();
await page.keyboard.press("Home");
await page.keyboard.press("Backspace");
await page.waitForTimeout(150);
check(
  "backspace-after-filled-table-enters-cell",
  (await page.locator(".sheet-table").count()) === 1 &&
    (await page.evaluate(() => {
      const cells = [...document.querySelectorAll("textarea.cell-input")];
      return document.activeElement === cells[cells.length - 1];
    })) &&
    (await page.locator("textarea.cell-input").first().inputValue()) === "filled",
  {
    tables: await page.locator(".sheet-table").count(),
    focused: await page.evaluate(() => document.activeElement?.className),
    cell: await page.locator("textarea.cell-input").first().inputValue(),
  },
);

await newSheet();
const wrapped = Array.from({ length: 40 }, (_, i) => `wrap ${i + 1} ` + "word ".repeat(40));
await page.evaluate(async (text) => navigator.clipboard.writeText(text), wrapped.join("\n"));
await page.keyboard.press("Control+V");
await page.waitForTimeout(400);
await page.evaluate(() => {
  const root = document.querySelector(".page .ce-root");
  root.focus();
  const first = root.querySelector(".ce-line");
  const r = document.createRange();
  r.setStart(first, 0);
  r.collapse(true);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
  document.querySelector(".sheet").scrollTop = 0;
});
await page.keyboard.press("PageDown");
await page.waitForTimeout(200);
const pageDown = await page.evaluate(() => {
  const sheet = document.querySelector(".sheet");
  const sel = getSelection();
  const rect = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  const box = sheet.getBoundingClientRect();
  const metric = document.body.innerText.match(/Ln\s+(\d+),\s+Col\s+(\d+)/);
  return {
    ln: Number(metric?.[1] ?? 0),
    col: Number(metric?.[2] ?? 0),
    scroll: sheet.scrollTop,
    visible: !!(rect && (rect.height || rect.width) && rect.top >= box.top && rect.bottom <= box.bottom),
    left: rect?.left ?? 0,
    sheetLeft: box.left,
  };
});
check(
  "page-down-wrap-keeps-caret-visible",
  pageDown.ln > 1 &&
    pageDown.ln < 27 &&
    pageDown.visible &&
    pageDown.scroll > 0 &&
    pageDown.left > pageDown.sheetLeft &&
    pageDown.left < pageDown.sheetLeft + 80,
  pageDown,
);
await page.keyboard.press("PageUp");
await page.waitForTimeout(200);
const pageUp = await page.evaluate(() => {
  const sheet = document.querySelector(".sheet");
  const sel = getSelection();
  const rect = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  const box = sheet.getBoundingClientRect();
  return {
    ln: Number(document.body.innerText.match(/Ln\s+(\d+)/)?.[1] ?? 0),
    scroll: sheet.scrollTop,
    visible: !!(rect && (rect.height || rect.width) && rect.top >= box.top && rect.bottom <= box.bottom),
  };
});
check("page-up-returns-to-start", pageUp.ln === 1 && pageUp.scroll === 0 && pageUp.visible, pageUp);

await newSheet();
await page.keyboard.type("before image");
await page.evaluate(async (png) => {
  const bin = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([bin], { type: "image/png" }) })]);
}, PNG);
await page.keyboard.press("Control+V");
await page.waitForTimeout(300);
await page.locator(".page .ce-root").first().click();
await page.keyboard.press("End");
const beforeBlock = await page.evaluate(() => document.activeElement?.closest(".block")?.dataset.blockId);
await page.keyboard.press("PageDown");
await page.waitForTimeout(200);
const afterBlock = await page.evaluate(() => document.activeElement?.closest(".block")?.dataset.blockId);
check("page-down-crosses-image", !!beforeBlock && !!afterBlock && beforeBlock !== afterBlock, { beforeBlock, afterBlock });

async function goBoard() {
  const back = page.getByRole("button", { name: "Back to board" });
  if (await back.count()) await back.click();
  await page.waitForTimeout(200);
}
async function nameSheet(title) {
  await newSheet();
  await page.keyboard.type(title);
  await page.waitForTimeout(120);
}
async function openCard(title) {
  await goBoard();
  await page.locator(".card", { hasText: title }).first().click();
  await page.waitForTimeout(200);
}
async function confirmBin() {
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Move to bin" }).click();
  await page.waitForTimeout(250);
}
async function deleteOpenSheet() {
  await page.getByRole("button", { name: "Save options" }).click();
  await page.getByRole("menuitem", { name: "Delete sheet…" }).click();
  await confirmBin();
}
async function clearBoard() {
  await goBoard();
  while ((await page.locator(".card").count()) > 0) {
    const title = (await page.locator(".card-title").first().innerText()).trim();
    await page.getByRole("button", { name: `Actions for ${title}`, exact: true }).click();
    await page.locator(".menu-item", { hasText: "Delete sheet" }).click();
    await confirmBin();
  }
}

await clearBoard();
await nameSheet("Alpha close");
await goBoard();
await nameSheet("Beta close");
await goBoard();
await nameSheet("Gamma close");
const boardButton = await page.locator(".sheet-board").innerText();
await openCard("Beta close");
await deleteOpenSheet();
const afterClose = await page.evaluate(() => ({
  focus: !!document.querySelector(".page .ce-root"),
  title: document.querySelector(".sheet-title")?.textContent ?? "",
  boardCards: document.querySelectorAll(".card").length,
}));
check(
  "close-open-sheet-opens-neighbour",
  afterClose.focus && afterClose.title.includes("Alpha close") && boardButton.includes("Board"),
  { ...afterClose, boardButton },
);

await page.getByRole("button", { name: "Back to board" }).click();
await page.waitForTimeout(200);
const afterBoard = await page.evaluate(() => ({
  focus: !!document.querySelector(".page"),
  cards: [...document.querySelectorAll(".card")].map((card) => card.textContent ?? ""),
}));
check(
  "sheet-board-button-returns-to-board",
  !afterBoard.focus && afterBoard.cards.some((text) => text.includes("Alpha close")) && afterBoard.cards.some((text) => text.includes("Gamma close")),
  afterBoard,
);

await openCard("Alpha close");
await deleteOpenSheet();
const afterLastNeighbour = await page.evaluate(() => ({
  focus: !!document.querySelector(".page .ce-root"),
  title: document.querySelector(".sheet-title")?.textContent ?? "",
}));
check(
  "close-last-in-order-opens-previous",
  afterLastNeighbour.focus && afterLastNeighbour.title.includes("Gamma close"),
  afterLastNeighbour,
);

await deleteOpenSheet();
const afterEmpty = await page.evaluate(() => ({
  focus: !!document.querySelector(".page"),
  cards: document.querySelectorAll(".card").length,
}));
check("close-only-sheet-goes-to-board", !afterEmpty.focus && afterEmpty.cards === 0, afterEmpty);

await nameSheet("Board stay");
await goBoard();
await nameSheet("Board other");
await goBoard();
const boardBefore = await page.locator(".card").count();
await page.getByRole("button", { name: "Actions for Board stay", exact: true }).click();
await page.locator(".menu-item", { hasText: "Delete sheet" }).click();
await confirmBin();
const afterBoardDelete = await page.evaluate(() => ({
  focus: !!document.querySelector(".page"),
  cards: [...document.querySelectorAll(".card-title")].map((el) => el.textContent ?? ""),
}));
check(
  "close-from-board-stays-on-board",
  !afterBoardDelete.focus && boardBefore === 2 && afterBoardDelete.cards.length === 1 && afterBoardDelete.cards[0]?.includes("Board other"),
  afterBoardDelete,
);

const fail = results.filter((r) => !r.ok);
console.log(`\n${results.length - fail.length} pass / ${fail.length} fail`);
await browser.close();
process.exitCode = fail.length ? 1 : 0;
