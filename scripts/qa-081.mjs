/**
 * 0.8.1 guards for the 0.8.0 disk-reload, board shortcut, and palette bugs.
 *   D1 Reload from disk restores a .papel sheet instead of pasting its JSON
 *   D2 Typing after an external change keeps the banner and leaves the file alone
 *   K1 Ctrl+K opens the palette on the board
 *   K2 Ctrl+P prints from the board
 *   K3 Ctrl+Shift+T toggles always-on-top from the board
 *   P1 A board with many sheets still lists New sheet in the palette
 *
 *   PAPEL_URL=http://127.0.0.1:8080 node scripts/qa-081.mjs
 *   or: npm run build:desktop && node scripts/qa-081.mjs
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const ROOT = join(process.cwd(), "dist-desktop", "client");
const PORT = 8111;
const BASE = process.env.PAPEL_URL ?? `http://127.0.0.1:${PORT}`;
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

let server;
if (!process.env.PAPEL_URL) {
  if (!existsSync(join(ROOT, "index.html"))) {
    console.error("[qa-081] run npm run build:desktop first, or set PAPEL_URL");
    process.exit(2);
  }
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
    const requested = url.pathname === "/" ? "/index.html" : url.pathname;
    try {
      const body = await readFile(join(ROOT, normalize(decodeURIComponent(requested)).replace(/^(\.\.[/\\])+/, "")));
      res.writeHead(200, { "content-type": MIME[extname(requested)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("missing");
    }
  });
  await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
}

const failed = [];
function check(id, ok, detail) {
  console.log(`${ok ? "PASS" : "FAIL"} ${id}${detail ? " :: " + detail : ""}`);
  if (!ok) failed.push(id);
}

const browser = await chromium.launch({ args: ["--disable-gpu", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.addInitScript(() => {
  const dir = { id: "/home/qa/notes", name: "notes" };
  const files = new Map();
  const mtimes = new Map();
  window.__qaFiles = files;
  window.__qaMtimes = mtimes;
  window.__printed = 0;
  window.__top = false;
  window.print = () => {
    window.__printed += 1;
  };
  window.__PAPEL_OS__ = "linux";
  window.__PAPEL_DESKTOP__ = {
    version: 2,
    async appVersion() {
      return "0.8.1";
    },
    async minimize() {},
    async toggleMaximize() {},
    async isMaximized() {
      return false;
    },
    async close() {},
    async snap() {},
    async canSnap() {
      return true;
    },
    async pickDirectory() {
      return dir;
    },
    async resolveDirectory() {
      return dir;
    },
    async readFile(_id, name) {
      return files.get(name) ?? null;
    },
    async writeFile(_id, name, bytes) {
      files.set(name, bytes);
      mtimes.set(name, Date.now());
    },
    async removeFile(_id, name) {
      files.delete(name);
      mtimes.delete(name);
    },
    async listFiles() {
      return [...files.keys()];
    },
    async saveFile() {
      return true;
    },
    async fileMtime(_id, name) {
      return mtimes.get(name) ?? null;
    },
    async setAlwaysOnTop(on) {
      window.__top = on;
    },
    async isAlwaysOnTop() {
      return window.__top;
    },
  };
});

await page.goto(BASE);
await page.getByRole("button", { name: /Choose folder/ }).first().click();
await page.locator(".modal-back").waitFor({ state: "detached" });

await page.keyboard.press("Control+k");
await page.waitForTimeout(200);
check("K1", (await page.locator(".palette-input").count()) === 1);
await page.keyboard.press("Escape");

await page.keyboard.press("Control+p");
await page.waitForTimeout(150);
check("K2", (await page.evaluate(() => window.__printed)) === 1);

await page.keyboard.press("Control+Shift+T");
await page.waitForTimeout(200);
check("K3", (await page.evaluate(() => window.__top)) === true);

await page.locator("button.btn.primary", { hasText: "New sheet" }).click();
await page.locator(".ce-root").first().click();
await page.keyboard.type("Local original");
await page.waitForTimeout(1400);
const name = await page.evaluate(() => [...window.__qaFiles.keys()][0]);
await page.evaluate((fileName) => {
  const papel = JSON.stringify({
    format: "papel",
    version: 3,
    eol: "lf",
    encoding: "utf-8",
    blocks: [{ type: "text", text: "External edit" }],
  });
  window.__qaFiles.set(fileName, new TextEncoder().encode(papel));
  window.__qaMtimes.set(fileName, Date.now() + 8000);
}, name);
await page.evaluate(() => window.dispatchEvent(new Event("focus")));
await page.locator(".disk-banner").waitFor();
await page.locator(".ce-root").first().click();
await page.keyboard.type("!");
await page.waitForTimeout(1600);
const disk = await page.evaluate((fileName) => {
  const bytes = window.__qaFiles.get(fileName);
  return bytes ? new TextDecoder().decode(bytes) : "";
}, name);
check("D2", (await page.locator(".disk-banner").count()) === 1 && disk.includes("External edit"), disk.slice(0, 80));

await page.getByRole("button", { name: "Reload from disk" }).click();
await page.waitForTimeout(400);
const sheet = await page.locator(".page").innerText();
check("D1", sheet.includes("External edit") && !sheet.includes('"format"'), sheet.slice(0, 80));

await page.keyboard.press("Escape");
for (let i = 0; i < 26; i++) {
  await page.keyboard.press("Control+n");
  await page.waitForTimeout(40);
  await page.keyboard.press("Escape");
}
await page.keyboard.press("Control+k");
await page.locator(".palette-input").waitFor();
const labels = await page.locator(".palette-label").allInnerTexts();
check("P1", labels.includes("New sheet"), `rows ${labels.length}`);

await browser.close();
server?.close();
if (failed.length) {
  console.error(`[qa-081] ${failed.length} failed`);
  process.exit(1);
}
console.log("[qa-081] all passed");
