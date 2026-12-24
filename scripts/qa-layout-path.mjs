/**
 * Narrow windows keep the sheet list, and each note shows its save path.
 *   LP1 a 640px focus view still shows the left sheet list
 *   LP2 the open sheet shows the folder path and file name
 *   LP3 a board card shows the same file path
 *
 *   npm run build:desktop && node scripts/qa-layout-path.mjs
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const ROOT = join(process.cwd(), "dist-desktop", "client");
const OUT = join(process.cwd(), "AI_Documentation", "qa", "0.7.4");
const PORT = 8107;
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
  console.error("[qa-layout-path] run npm run build:desktop first");
  process.exit(2);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  try {
    const file = normalize(join(ROOT, requested));
    if (!file.startsWith(ROOT)) {
      res.writeHead(403);
      res.end();
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    const body = await readFile(join(ROOT, "index.html"));
    res.writeHead(200, { "content-type": MIME[".html"] });
    res.end(body);
  }
});
await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
await mkdir(OUT, { recursive: true });

function bridgeScript() {
  const dir = { id: "/home/qa/notes", name: "notes" };
  const files = new Map();
  window.__PAPEL_OS__ = "linux";
  window.__PAPEL_DESKTOP__ = {
    version: 2,
    async appVersion() {
      return "0.7.4";
    },
    async minimize() {},
    async toggleMaximize() {},
    async isMaximized() {
      return false;
    },
    async close() {},
    async snap() {},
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
    },
    async removeFile(_id, name) {
      files.delete(name);
    },
    async listFiles() {
      return [...files.keys()];
    },
    async saveFile() {
      return true;
    },
  };
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} :: ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ args: ["--disable-gpu", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(20000);
await page.addInitScript(bridgeScript);
await page.goto(`http://127.0.0.1:${PORT}/`);
const choose = page.getByRole("button", { name: /Choose folder/ });
await choose.first().waitFor();
await choose.first().click();
await page.locator(".modal-back").waitFor({ state: "detached" });
await page.locator("button.btn.primary", { hasText: "New sheet" }).click();
await page.locator(".sheet-path").waitFor();
const sheetPath = (await page.locator(".sheet-path").innerText()).trim();
check("LP2", sheetPath.startsWith("/home/qa/notes/") && sheetPath.endsWith(".papel"), { sheetPath });
await page.screenshot({ path: join(OUT, "sheet-path.png") });

await page.setViewportSize({ width: 640, height: 700 });
const side = page.locator(".side");
const sideVisible = await side.isVisible();
const sideBox = await side.boundingBox();
check("LP1", sideVisible && !!sideBox && sideBox.width >= 120, { sideVisible, sideBox });
await page.screenshot({ path: join(OUT, "narrow-side.png") });

await page.getByRole("button", { name: "Back to board" }).click();
const cardPath = (await page.locator(".card-path").first().innerText()).trim();
check("LP3", cardPath === sheetPath || cardPath.startsWith("/home/qa/notes/"), { cardPath, sheetPath });
await page.screenshot({ path: join(OUT, "board-path.png") });

await browser.close();
server.close();

const failed = results.filter((item) => !item.ok);
if (failed.length) {
  console.error(`[qa-layout-path] ${failed.length} failed`);
  process.exit(1);
}
console.log("[qa-layout-path] all passed");
