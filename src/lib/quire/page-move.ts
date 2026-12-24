/**
 * PageUp / PageDown on the sheet.
 *
 * The sheet scrolls; each text block is its own contenteditable. Moving by a
 * count of logical lines jumps too far when wrap is on, and stops at the end
 * of the current block. This walks one visible page of the sheet and lands
 * the caret on whatever text or cell is then under the same point.
 *
 * A caret at the start of a wrapped row paints at the end of the previous row,
 * so the landing offset is chosen by measuring where each caret actually paints.
 */

export type PageLand =
  | { kind: "text"; blockId: number; offset: number }
  | { kind: "cell"; tableId: number; row: number; col: number; offset: number };

export type PageMove = { land: PageLand; x: number; y: number };

function lineHeightOf(sheet: HTMLElement): number {
  const line = sheet.querySelector<HTMLElement>(".ce-line, .cell-input");
  if (!line) return 24;
  const style = getComputedStyle(line);
  return Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.7 || 24;
}

function caretPoint(): { x: number; y: number } | null {
  const active = document.activeElement;
  if (active instanceof HTMLTextAreaElement && active.classList.contains("cell-input")) {
    const box = active.getBoundingClientRect();
    return { x: box.left + 8, y: box.top + Math.min(box.height, 16) / 2 };
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0).cloneRange();
  range.collapse(true);
  const rect = range.getBoundingClientRect();
  if (rect.height > 0 || rect.width > 0) {
    return { x: Math.max(rect.left, 1), y: rect.top + Math.max(rect.height, 1) / 2 };
  }
  const node = range.startContainer;
  const el = node instanceof HTMLElement ? node : node.parentElement;
  const line = el?.closest(".ce-line");
  if (!line) return null;
  const box = line.getBoundingClientRect();
  return { x: box.left + 2, y: box.top + box.height / 2 };
}

function offsetInCell(ta: HTMLTextAreaElement, y: number): number {
  const style = getComputedStyle(ta);
  const lineHeight = Number.parseFloat(style.lineHeight) || 20;
  const box = ta.getBoundingClientRect();
  const line = Math.max(0, Math.floor((y - box.top - 4) / lineHeight));
  const lines = ta.value.split("\n");
  const index = Math.min(line, Math.max(0, lines.length - 1));
  let offset = 0;
  for (let i = 0; i < index; i += 1) offset += (lines[i]?.length ?? 0) + 1;
  return Math.min(ta.value.length, offset + (lines[index]?.length ?? 0));
}

function domPosAt(root: HTMLElement, target: number): { node: Node; offset: number } | null {
  const lines = [...root.querySelectorAll<HTMLElement>(".ce-line")];
  let acc = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const len = line.textContent?.length ?? 0;
    const last = i === lines.length - 1;
    if (target <= acc + len || last) {
      let left = Math.max(0, Math.min(target - acc, len));
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const size = node.textContent?.length ?? 0;
        if (left <= size) return { node, offset: left };
        left -= size;
      }
      return { node: line, offset: line.childNodes.length };
    }
    acc += len + 1;
  }
  return null;
}

function rectAt(root: HTMLElement, offset: number): DOMRect | null {
  const pos = domPosAt(root, offset);
  if (!pos) return null;
  const range = document.createRange();
  range.setStart(pos.node, pos.offset);
  range.collapse(true);
  return range.getBoundingClientRect();
}

/** Offset whose painted caret is closest to the point, including wrap rows. */
function offsetNearPoint(root: HTMLElement, x: number, y: number): number {
  const text = [...root.querySelectorAll(".ce-line")].map((line) => line.textContent ?? "").join("\n");
  let best = 0;
  let bestScore = Infinity;
  for (let offset = 0; offset <= text.length; offset += 1) {
    const rect = rectAt(root, offset);
    if (!rect || (rect.height === 0 && rect.width === 0 && rect.top === 0)) continue;
    const cy = rect.top + Math.max(rect.height, 1) / 2;
    const score = Math.abs(cy - y) * 8 + Math.abs(rect.left - x);
    if (score < bestScore) {
      bestScore = score;
      best = offset;
    }
  }
  return best;
}

function placeOffset(root: HTMLElement, offset: number) {
  const pos = domPosAt(root, offset);
  if (!pos) return;
  root.focus({ preventScroll: true });
  const range = document.createRange();
  range.setStart(pos.node, pos.offset);
  range.collapse(true);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

function landAt(sheet: HTMLElement, x: number, y: number, dir: 1 | -1): PageLand | null {
  const box = sheet.getBoundingClientRect();
  let probe = Math.min(box.bottom - 4, Math.max(box.top + 4, y));
  for (let step = 0; step < 48; step += 1) {
    const hit = document.elementFromPoint(x, probe);
    if (hit instanceof Element && sheet.contains(hit)) {
      const root = hit.closest<HTMLElement>(".ce-root");
      if (root) {
        const host = root.closest<HTMLElement>(".block");
        const blockId = Number(host?.dataset.blockId ?? "");
        if (Number.isFinite(blockId)) return { kind: "text", blockId, offset: offsetNearPoint(root, x, probe) };
      }
      const cell =
        hit instanceof HTMLTextAreaElement && hit.classList.contains("cell-input")
          ? hit
          : hit.closest("td")?.querySelector<HTMLTextAreaElement>("textarea.cell-input");
      if (cell) {
        const table = cell.closest<HTMLElement>(".table-block");
        const tableId = Number(table?.dataset.blockId ?? "");
        const cells = table ? [...table.querySelectorAll("textarea.cell-input")] : [];
        const index = cells.indexOf(cell);
        const cols = Math.max(1, table?.querySelector("table")?.rows[0]?.cells.length ?? 1);
        if (Number.isFinite(tableId) && index >= 0) {
          return {
            kind: "cell",
            tableId,
            row: Math.floor(index / cols),
            col: index % cols,
            offset: offsetInCell(cell, probe),
          };
        }
      }
    }
    probe += dir * 10;
    if (probe < box.top + 2 || probe > box.bottom - 2) break;
  }
  return null;
}

function edgeLand(sheet: HTMLElement, dir: 1 | -1): PageLand | null {
  const roots = [...sheet.querySelectorAll<HTMLElement>(".ce-root")];
  const root = dir > 0 ? roots[roots.length - 1] : roots[0];
  if (!root) return null;
  const host = root.closest<HTMLElement>(".block");
  const blockId = Number(host?.dataset.blockId ?? "");
  if (!Number.isFinite(blockId)) return null;
  const text = [...root.querySelectorAll(".ce-line")].map((line) => line.textContent ?? "").join("\n");
  return { kind: "text", blockId, offset: dir > 0 ? text.length : 0 };
}

function caretRect(): DOMRect | null {
  const active = document.activeElement;
  if (active instanceof HTMLTextAreaElement && active.classList.contains("cell-input")) {
    return active.getBoundingClientRect();
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0).cloneRange();
  range.collapse(true);
  const rect = range.getBoundingClientRect();
  if (rect.height > 0 || rect.width > 0) return rect;
  const node = range.startContainer;
  const el = node instanceof HTMLElement ? node : node.parentElement;
  return el?.closest(".ce-line")?.getBoundingClientRect() ?? null;
}

/** Keep the caret fully inside the sheet after a page move. */
export function revealSheetCaret() {
  const sheet = document.querySelector<HTMLElement>(".sheet");
  const rect = caretRect();
  if (!sheet || !rect) return;
  const box = sheet.getBoundingClientRect();
  const margin = 6;
  if (rect.top < box.top + margin) sheet.scrollTop -= box.top + margin - rect.top;
  else if (rect.bottom > box.bottom - margin) sheet.scrollTop += rect.bottom - (box.bottom - margin);
}

/**
 * Place the caret from the landing point so a wrap-boundary offset keeps the
 * visual column, then scroll until that caret is fully on the sheet.
 */
export function settlePageCaret(x: number, y: number) {
  const sheet = document.querySelector<HTMLElement>(".sheet");
  if (!sheet) return;
  const scrollBefore = sheet.scrollTop;
  revealSheetCaret();
  const box = sheet.getBoundingClientRect();
  const probeY = Math.min(box.bottom - 4, Math.max(box.top + 4, y + (scrollBefore - sheet.scrollTop)));
  const hit = document.elementFromPoint(x, probeY);
  const root =
    hit instanceof Element && sheet.contains(hit)
      ? hit.closest<HTMLElement>(".ce-root")
      : document.activeElement instanceof HTMLElement
        ? document.activeElement.closest<HTMLElement>(".ce-root")
        : null;
  if (root && sheet.contains(root)) placeOffset(root, offsetNearPoint(root, x, probeY));
  revealSheetCaret();
}

/** Scroll the sheet by one visible page and return where the caret should land. */
export function pageSheet(dir: 1 | -1): PageMove | null {
  const sheet = document.querySelector<HTMLElement>(".sheet");
  if (!sheet) return null;
  const point = caretPoint() ?? { x: sheet.getBoundingClientRect().left + 8, y: sheet.getBoundingClientRect().top + 8 };
  const box = sheet.getBoundingClientRect();
  const line = lineHeightOf(sheet);
  const page = Math.max(line, sheet.clientHeight - line);
  const caretDocY = sheet.scrollTop + (point.y - box.top);
  const maxScroll = Math.max(0, sheet.scrollHeight - sheet.clientHeight);
  const targetDocY = caretDocY + dir * page;
  const docHeight = sheet.scrollHeight;
  if (dir > 0 && targetDocY >= docHeight - line) {
    sheet.scrollTop = maxScroll;
    const land = edgeLand(sheet, 1);
    return land ? { land, x: point.x, y: box.bottom - line } : null;
  }
  if (dir < 0 && targetDocY <= line) {
    sheet.scrollTop = 0;
    const land = edgeLand(sheet, -1);
    return land ? { land, x: point.x, y: box.top + line } : null;
  }
  const caretScreenOffset = point.y - box.top;
  sheet.scrollTop = Math.min(maxScroll, Math.max(0, targetDocY - caretScreenOffset));
  const screenY = box.top + (targetDocY - sheet.scrollTop);
  const land = landAt(sheet, point.x, screenY, dir) ?? edgeLand(sheet, dir);
  return land ? { land, x: point.x, y: screenY } : null;
}
