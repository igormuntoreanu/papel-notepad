import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "./modal";

export type PaletteItem = {
  id: string;
  label: string;
  group: "Sheet" | "Action" | "Paper" | "Template";
  hint?: string;
  shortcut?: string;
  run: () => void;
};

/**
 * Ctrl+K / Ctrl+P command palette for instant sheet switching and actions.
 */
export function CommandPalette({
  items,
  onClose,
}: {
  items: PaletteItem[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 24);
    const terms = q.split(/\s+/);
    return items
      .filter((item) => {
        const hay = `${item.label} ${item.group} ${item.hint ?? ""}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 24);
  }, [items, query]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  function runSelected(i: number) {
    const item = filtered[i];
    if (!item) return;
    onClose();
    item.run();
  }

  return (
    <Modal labelledBy="palette-title" className="palette-modal" onClose={onClose}>
      <h2 id="palette-title" className="sr-only">
        Command palette
      </h2>
      <input
        ref={inputRef}
        type="search"
        className="palette-input"
        placeholder="Jump to a sheet, paper skin, or command…"
        aria-label="Command palette search"
        value={query}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            runSelected(index);
          }
        }}
      />
      <ul className="palette-list" role="listbox" aria-label="Commands">
        {filtered.length === 0 ? (
          <li className="palette-empty">No matching sheets or commands.</li>
        ) : (
          filtered.map((item, i) => (
            <li key={item.id} role="option" aria-selected={i === index}>
              <button
                type="button"
                className={i === index ? "palette-row is-on" : "palette-row"}
                onMouseEnter={() => setIndex(i)}
                onClick={() => runSelected(i)}
              >
                <span className="palette-group">{item.group}</span>
                <span className="palette-label">{item.label}</span>
                {item.hint && <span className="palette-hint">{item.hint}</span>}
                {item.shortcut && <kbd className="menu-kbd">{item.shortcut}</kbd>}
              </button>
            </li>
          ))
        )}
      </ul>
    </Modal>
  );
}
