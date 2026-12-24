/**
 * A new table, and the size picker, keep rules that contrast with every skin.
 *   TS1 the size-picker cells contrast with the popover paper
 *   TS2 an inserted table's cell borders contrast with the sheet paper
 *   TS3 on dark skins the rule is lighter than the paper, not a near-black line
 *
 *   PAPEL_URL=http://127.0.0.1:8080 node scripts/qa-table-skins.mjs
 *   or: npm run build:desktop && node scripts/qa-table-skins.mjs
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const SKINS = [
  ["sulphite", "Sulphite"],
  ["paper", "Paper"],
  ["ink", "Ink"],
  ["carbon", "Carbon"],
  ["blueprint", "Blueprint"],
  ["terminal", "Terminal"],
  ["legal-pad", "Legal Pad"],
  ["manila", "Manila"],
  ["newsprint", "Newsprint"],
  ["washi", "Washi"],
  ["index-card", "Index Card"],
  ["chalkboard", "Chalkboard"],
];
const DARK = new Set(["blueprint", "terminal", "chalkboard"]);
const MIN_CONTRAST = 2.2;

const ROOT = join(process.cwd(), "dist-desktop", "client");
const OUT = join(process.cwd(), "AI_Documentation", "qa", "0.7.5");
const PORT = 8108;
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
    console.error("[qa-table-skins] run npm run build:desktop first, or set PAPEL_URL");
    process.exit(2);
  }
  server = createServer(async (req, res) => {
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
}
await mkdir(OUT, { recursive: true });

function bridgeScript() {
  const dir = { id: "/home/qa/notes", name: "notes" };
  const files = new Map();
  window.__PAPEL_OS__ = "linux";
  window.__PAPEL_DESKTOP__ = {
    version: 2,
    async appVersion() {
      return "0.7.5";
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

function parseColor(input) {
  const value = input.trim();
  const rgb = value.match(/rgba?\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)/i)
    ?? value.match(/rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)/i);
  if (rgb) {
    let alpha = rgb[4] == null ? 1 : Number(String(rgb[4]).replace("%", ""));
    if (String(rgb[4] ?? "").includes("%")) alpha /= 100;
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: alpha };
  }
  const srgb = value.match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i);
  if (srgb) {
    return {
      r: Number(srgb[1]) * 255,
      g: Number(srgb[2]) * 255,
      b: Number(srgb[3]) * 255,
      a: srgb[4] == null ? 1 : Number(srgb[4]),
    };
  }
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const raw = hex[1].length === 3 ? hex[1].split("").map((ch) => ch + ch).join("") : hex[1];
    const n = Number.parseInt(raw, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  throw new Error(`unparsed colour ${input}`);
}

function composite(fg, bg) {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function luminance({ r, g, b }) {
  const lin = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} :: ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ args: ["--disable-gpu", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
page.setDefaultTimeout(20000);
await page.addInitScript(bridgeScript);
await page.goto(BASE);
const choose = page.getByRole("button", { name: /Choose folder/ });
await choose.first().waitFor();
await choose.first().click();
await page.locator(".modal-back").waitFor({ state: "detached" });
await page.locator("button.btn.primary", { hasText: "New sheet" }).click();
await page.locator(".sheet-table, .page").first().waitFor();

async function sample(selector) {
  return page.locator(selector).first().evaluate((el) => {
    const style = getComputedStyle(el);
    const paper = getComputedStyle(el.closest(".popover") ?? el.closest(".desk") ?? document.body);
    return {
      border: style.borderTopColor,
      paper: paper.backgroundColor === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.querySelector(".desk")).getPropertyValue("--paper").trim() : paper.backgroundColor,
      skinPaper: getComputedStyle(document.querySelector(".desk")).getPropertyValue("--paper").trim(),
    };
  });
}

function measure(sampleResult) {
  const paper = parseColor(sampleResult.skinPaper.startsWith("#") ? sampleResult.skinPaper : sampleResult.paper);
  const line = composite(parseColor(sampleResult.border), paper);
  return {
    border: sampleResult.border,
    paper: sampleResult.skinPaper,
    contrast: Number(contrast(line, paper).toFixed(2)),
    lineLuma: Number(luminance(line).toFixed(3)),
    paperLuma: Number(luminance(paper).toFixed(3)),
  };
}

await page.getByRole("button", { name: "Insert table" }).waitFor();

for (const [skin, label] of SKINS) {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.locator(".skin-card strong", { hasText: new RegExp(`^${label}$`) }).click();
  // Escape leaves the sheet. Click the paper to dismiss the settings menu.
  await page.locator(".sheet-title, .page").first().click({ position: { x: 24, y: 24 } });
  await page.locator(".popover").waitFor({ state: "detached" });
  await page.locator(`.desk[data-skin="${skin}"]`).waitFor();
  await page.getByRole("button", { name: "Insert table" }).waitFor();

  await page.getByRole("button", { name: /^Insert table$/ }).click();
  await page.locator(".pick-cell").first().waitFor();
  const picker = measure(await sample(".pick-cell:not(.is-on)"));
  check(`TS1-${skin}`, picker.contrast >= MIN_CONTRAST, picker);
  if (DARK.has(skin)) {
    check(`TS3-picker-${skin}`, picker.lineLuma > picker.paperLuma, picker);
  }
  await page.locator(".table-picker").screenshot({ path: join(OUT, `picker-${skin}.png`) });

  await page.getByRole("button", { name: "Insert a 3 by 3 table" }).click();
  await page.locator(".sheet-table").last().waitFor();
  const cell = page.locator(".sheet-table").last().locator(".cell-input").first();
  await cell.click();
  await cell.fill("visivel");
  const table = measure(await sample(".sheet-table:last-of-type td"));
  // last-of-type may not match if the table is not the last td parent; measure the newest table.
  const newest = await page.locator(".sheet-table").last().locator("td").first().evaluate((el) => {
    const style = getComputedStyle(el);
    const desk = getComputedStyle(document.querySelector(".desk"));
    return { border: style.borderTopColor, paper: desk.getPropertyValue("--paper").trim(), skinPaper: desk.getPropertyValue("--paper").trim() };
  });
  const measured = measure(newest);
  check(`TS2-${skin}`, measured.contrast >= MIN_CONTRAST, measured);
  if (DARK.has(skin)) {
    check(`TS3-table-${skin}`, measured.lineLuma > measured.paperLuma, measured);
  }
  await page.locator(".sheet-table").last().screenshot({ path: join(OUT, `table-${skin}.png`) });
  void table;
}

await browser.close();
server?.close();

const failed = results.filter((item) => !item.ok);
if (failed.length) {
  console.error(`[qa-table-skins] ${failed.length} failed`);
  process.exit(1);
}
console.log("[qa-table-skins] all passed");
