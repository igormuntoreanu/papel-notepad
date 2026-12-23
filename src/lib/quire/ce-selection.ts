/**
 * Character offsets inside a per-line contenteditable (`.ce-root`).
 * Shared so toolbar commands can read the focused editor the same way the
 * text block does, instead of looking for the retired textarea renderer.
 */

function lineDivs(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(".ce-line"));
}

function columnIn(div: HTMLElement, node: Node, nodeOffset: number): number {
  if (node === div) {
    let col = 0;
    for (let i = 0; i < nodeOffset && i < div.childNodes.length; i += 1) {
      col += div.childNodes[i]!.textContent?.length ?? 0;
    }
    return col;
  }
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
  let count = 0;
  let n: Node | null;
  while ((n = walker.nextNode())) {
    if (n === node) return count + nodeOffset;
    count += n.textContent?.length ?? 0;
  }
  return count;
}

/** A concrete DOM position -> character offset in the joined block text. */
export function offsetOfDomPos(root: HTMLElement, node: Node | null, nodeOffset: number): number {
  if (!node) return 0;
  let acc = 0;
  for (const div of lineDivs(root)) {
    if (div === node || div.contains(node)) return acc + columnIn(div, node, nodeOffset);
    acc += (div.textContent ?? "").length + 1;
  }
  return acc;
}

/** Selection inside `root`, or null when the browser selection is elsewhere. */
export function readCeSelection(root: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !root.contains(sel.anchorNode)) return null;
  const a = offsetOfDomPos(root, sel.anchorNode, sel.anchorOffset);
  const b = offsetOfDomPos(root, sel.focusNode, sel.focusOffset);
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

export function ceRootFrom(el: EventTarget | null): HTMLElement | null {
  if (!(el instanceof HTMLElement)) return null;
  if (el.classList.contains("ce-root")) return el;
  return el.closest<HTMLElement>(".ce-root");
}
