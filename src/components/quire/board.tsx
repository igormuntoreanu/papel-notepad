import { MoreHorizontal, Pin } from "lucide-react";
import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { checklistStats } from "@/lib/quire/markdown-export";
import { TABS, tabColor, tabName, type TabId } from "@/lib/quire/tabs";
import { tiltOf, tornClip } from "@/lib/quire/torn";
import { DropMenu } from "./drop-menu";
import { relativeTime, type CardInfo, type NoteMeta } from "./store";

export type CardActions = {
  open: (id: string) => void;
  rename: (id: string, title: string) => void;
  save: (id: string) => void;
  /** Blank sheet inserted under this card. */
  newBelow: (id: string) => void;
  /** Full copy of this sheet, inserted under it. */
  duplicate: (id: string) => void;
  close: (id: string) => void;
  move: (id: string, delta: number) => void;
  reorder: (id: string, beforeId: string) => void;
  /** Pins a card above the rest of the board (or unpins it). */
  pin: (id: string) => void;
  /** Sets (or clears) the card's coloured tab. */
  setTab: (id: string, tab: TabId | undefined) => void;
  /** Opens this sheet's version history. */
  history: (id: string) => void;
  /** Opens this sheet in a new desktop window when available. */
  openNewWindow?: (id: string) => void;
};

type Props = {
  /** Changes whenever anything the cards show changes; the board skips re-rendering otherwise. */
  stamp: string;
  ids: string[];
  notes: Map<string, NoteMeta>;
  info: (id: string) => CardInfo | null;
  /** Match snippet for a card while a board search is active (unused by the strip search). */
  snippets?: Map<string, string>;
  activeId: string | null;
  compact: boolean;
  edge: string;
  canReorder: boolean;
  actions: CardActions;
  now: number;
  /** Absolute file path for a sheet, when the sync folder is known. */
  savePath: (meta: NoteMeta) => string | null;
};

const CARD_MIN = 260;

export const Board = memo(BoardView, (a, b) => a.stamp === b.stamp);

function BoardView({ ids, notes, info, snippets, activeId, compact, edge, canReorder, actions, now, savePath }: Props) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [cols, setCols] = useState(1);
  const moved = useRef(false);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || compact) return;
    let rafId: number | null = null;
    const measure = () => {
      const gap = 14;
      const next = Math.max(1, Math.floor((el.clientWidth + gap) / (CARD_MIN + gap)));
      setCols((prev) => (prev === next ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(() => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    });
    ro.observe(el);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [compact]);

  function startDrag(id: string, e: ReactPointerEvent) {
    if (!canReorder || e.button !== 0) return;
    const targetEl = e.target instanceof Element ? e.target : (e.target as Node | null)?.parentElement ?? null;
    if (targetEl?.closest("button, input, .menu, a")) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    moved.current = false;
    let lastTarget: string | undefined;
    const move = (ev: PointerEvent) => {
      if (!moved.current && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
      if (!moved.current) {
        moved.current = true;
        setDragging(id);
      }
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-card-id]");
      const target = el?.dataset.cardId;
      setDropTarget(target && target !== id ? target : null);
      if (target && target !== id && target !== lastTarget) actions.reorder(id, target);
      lastTarget = target;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", up);
      setDragging(null);
      setDropTarget(null);
      // The click that ends a drag fires before this timeout; later clicks open cards normally.
      window.setTimeout(() => {
        moved.current = false;
      }, 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", up);
  }

  function moveFocus(fromIndex: number, delta: number) {
    const nextIndex = Math.min(Math.max(fromIndex + delta, 0), ids.length - 1);
    const nextId = ids[nextIndex];
    if (!nextId) return;
    const btn = ref.current?.querySelector<HTMLButtonElement>(`[data-card-id="${CSS.escape(nextId)}"] .card-title button`);
    btn?.focus();
  }

  const renderCard = (id: string, index: number) => {
        const meta = notes.get(id);
        const data = info(id);
        if (!meta || !data) return null;
        return (
          <NoteCard
            key={id}
            meta={meta}
            info={data}
            snippet={snippets?.get(id)}
            active={id === activeId}
            compact={compact}
            edge={edge}
            first={index === 0}
            last={index === ids.length - 1}
            canReorder={canReorder}
            dragging={dragging === id}
            dropTarget={dropTarget === id}
            now={now}
            actions={actions}
            savePath={savePath(meta)}
            onCardKey={(key) => {
              if (key === "ArrowRight") moveFocus(index, 1);
              else if (key === "ArrowLeft") moveFocus(index, -1);
              else if (key === "ArrowDown") moveFocus(index, compact ? 1 : cols);
              else if (key === "ArrowUp") moveFocus(index, compact ? -1 : -cols);
            }}
            onPointerDown={(e) => startDrag(id, e)}
            onOpen={() => {
              if (moved.current) {
                moved.current = false;
                return;
              }
              actions.open(id);
            }}
          />
        );
  };

  if (compact) {
    return (
      <div className="board" data-compact="on" data-dragging={dragging ? "on" : "off"}>
        {ids.map(renderCard)}
      </div>
    );
  }

  // Cards are dealt left to right so reading order matches the board, like a desk of notes.
  const columns: { id: string; index: number }[][] = Array.from({ length: cols }, () => []);
  ids.forEach((id, index) => columns[index % cols]!.push({ id, index }));
  return (
    <div ref={ref} className="board" data-compact="off" data-dragging={dragging ? "on" : "off"}>
      {columns.map((column, c) => (
        <div key={c} className="board-col">
          {column.map(({ id, index }) => renderCard(id, index))}
        </div>
      ))}
    </div>
  );
}

const NoteCard = memo(NoteCardView, (a, b) => {
  const x = a.info;
  const y = b.info;
  return (
    a.meta === b.meta &&
    a.snippet === b.snippet &&
    a.active === b.active &&
    a.compact === b.compact &&
    a.edge === b.edge &&
    a.first === b.first &&
    a.last === b.last &&
    a.canReorder === b.canReorder &&
    a.dragging === b.dragging &&
    a.dropTarget === b.dropTarget &&
    a.now === b.now &&
    a.savePath === b.savePath &&
    x.text === y.text &&
    x.preview === y.preview &&
    x.words === y.words &&
    x.lines === y.lines &&
    x.image === y.image &&
    x.images === y.images &&
    x.dirty === y.dirty
  );
});

function NoteCardView({
  meta,
  info,
  snippet,
  active,
  compact,
  edge,
  first,
  last,
  canReorder,
  dragging,
  dropTarget,
  now,
  actions,
  savePath,
  onCardKey,
  onPointerDown,
  onOpen,
}: {
  meta: NoteMeta;
  info: CardInfo;
  snippet: string | undefined;
  active: boolean;
  compact: boolean;
  edge: string;
  first: boolean;
  last: boolean;
  canReorder: boolean;
  dragging: boolean;
  dropTarget: boolean;
  now: number;
  actions: CardActions;
  savePath: string | null;
  onCardKey: (key: string) => void;
  onPointerDown: (e: ReactPointerEvent) => void;
  onOpen: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const torn = edge === "torn";
  const style = {
    "--tilt": compact ? "0deg" : `${tiltOf(meta.id)}deg`,
  } as CSSProperties;
  const clip = torn ? { clipPath: tornClip(meta.id, 4.5) } : undefined;
  const underClip = torn ? { clipPath: tornClip(`${meta.id}:under`, 6) } : undefined;
  const bodyClip = torn ? { clipPath: tornClip(`${meta.id}:body`, 3, { top: true, bottom: true, left: false, right: false }, 18) } : undefined;
  const edited = relativeTime(meta.edited, now);
  const empty = !info.text.trim() && info.images === 0;
  const checks = checklistStats(info.text);
  const shortPath = savePath ? savePath.split(/[/\\]/).filter(Boolean).pop() ?? savePath : null;

  function commit(value: string) {
    actions.rename(meta.id, value);
    setRenaming(false);
  }

  return (
    <div
      className={["card-wrap", active && "is-active", dragging && "is-dragging", dropTarget && "is-drop-target"].filter(Boolean).join(" ")}
      data-card-id={meta.id}
      data-edge={edge}
      style={style}
      onPointerDown={onPointerDown}
    >
      {torn && <div className="card-under" style={underClip} aria-hidden="true" />}
      <article className="card" onClick={onOpen} aria-current={active ? "page" : undefined}>
        <div className="card-bg" style={clip} aria-hidden="true" />
        {meta.tab && (
          <span
            className="card-tab"
            style={{ background: tabColor(meta.tab) }}
            title={`${tabName(meta.tab)} tab`}
            aria-hidden="true"
          />
        )}
        <header className="card-head">
          <div className="card-titles">
            {renaming ? (
              <input
                className="card-rename"
                aria-label="Note name"
                defaultValue={meta.title}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => commit(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commit(e.currentTarget.value);
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setRenaming(false);
                  }
                }}
              />
            ) : (
              <h3 className="card-title">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "F2") {
                      e.preventDefault();
                      e.stopPropagation();
                      setRenaming(true);
                    } else if (e.key === "Delete") {
                      e.preventDefault();
                      e.stopPropagation();
                      actions.close(meta.id);
                    } else if (
                      e.key === "ArrowLeft" ||
                      e.key === "ArrowRight" ||
                      e.key === "ArrowUp" ||
                      e.key === "ArrowDown"
                    ) {
                      e.preventDefault();
                      onCardKey(e.key);
                    }
                  }}
                >
                  {meta.title}
                </button>
              </h3>
            )}
            <p className="card-sub">
              {meta.pinned && (
                <span className="card-pin" title="Pinned" aria-label="Pinned">
                  <Pin aria-hidden="true" />
                </span>
              )}
              <span className="card-edited">{edited}</span>
              {shortPath && (
                <>
                  <span className="card-sub-sep" aria-hidden="true">
                    ·
                  </span>
                  <span className="card-path" title={savePath ?? undefined}>
                    {shortPath}
                  </span>
                </>
              )}
            </p>
          </div>
          {info.dirty && <span className="dirty" role="img" aria-label="Unsaved" title="Not saved to a file" />}
          <div onClick={(e) => e.stopPropagation()}>
            <DropMenu
              className="tool card-more"
              ariaLabel={`Actions for ${meta.title}`}
              label={<MoreHorizontal />}
              align="end"
              items={
                <>
                  <button type="button" className="menu-item" onClick={() => actions.open(meta.id)}>
                    <span>Open</span>
                  </button>
                  {actions.openNewWindow && (
                    <button type="button" className="menu-item" onClick={() => actions.openNewWindow?.(meta.id)}>
                      <span>Open in new window</span>
                    </button>
                  )}
                  <button type="button" className="menu-item" onClick={() => setRenaming(true)}>
                    <span>Rename</span>
                    <kbd className="menu-kbd">F2</kbd>
                  </button>
                  <button type="button" className="menu-item" onClick={() => actions.newBelow(meta.id)}>
                    New below
                  </button>
                  <button type="button" className="menu-item" onClick={() => actions.duplicate(meta.id)}>
                    Duplicate
                  </button>
                  <button type="button" className="menu-item" onClick={() => actions.save(meta.id)}>
                    Save to file
                  </button>
                  <button
                    type="button"
                    className="menu-item"
                    role="menuitemcheckbox"
                    aria-checked={meta.pinned === true}
                    onClick={() => actions.pin(meta.id)}
                  >
                    {meta.pinned ? "Unpin" : "Pin to top"}
                  </button>
                  <p className="menu-heading">Card tab</p>
                  <div className="menu-swatch-row">
                    <button
                      type="button"
                      className="menu-swatch none"
                      aria-label="No tab"
                      title="No tab"
                      aria-pressed={!meta.tab}
                      onClick={() => actions.setTab(meta.id, undefined)}
                    >
                      <span />
                    </button>
                    {TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        className="menu-swatch"
                        aria-label={`${tab.name} tab`}
                        title={`${tab.name} tab`}
                        aria-pressed={meta.tab === tab.id}
                        onClick={() => actions.setTab(meta.id, tab.id)}
                      >
                        <span style={{ background: tab.color }} />
                      </button>
                    ))}
                  </div>
                  {canReorder && (
                    <>
                      <button type="button" className="menu-item" disabled={first} onClick={() => actions.move(meta.id, -1)}>
                        Move earlier
                      </button>
                      <button type="button" className="menu-item" disabled={last} onClick={() => actions.move(meta.id, 1)}>
                        Move later
                      </button>
                    </>
                  )}
                  <button type="button" className="menu-item" onClick={() => actions.history(meta.id)}>
                    Version history…
                  </button>
                  <button type="button" className="menu-item danger" onClick={() => actions.close(meta.id)}>
                    Delete sheet…
                  </button>
                </>
              }
            />
          </div>
        </header>

        {!compact && info.image && (
          <div className="card-thumb">
            <img src={info.image} alt="" loading="lazy" />
            {info.images > 1 && <span className="card-count">+{info.images - 1}</span>}
          </div>
        )}

        <div className="card-body" style={bodyClip}>
          {snippet ? (
            <p className="card-snippet">{snippet}</p>
          ) : empty ? (
            <p className="card-empty">A blank sheet.</p>
          ) : (
            <pre className="card-preview">
              {compact ? info.preview.split("\n").slice(0, 2).join("\n") : info.preview}
            </pre>
          )}
        </div>

        {!compact && (
          <footer className="card-foot">
            <span className="kpi">
              <strong>{info.words}</strong> {info.words === 1 ? "word" : "words"}
            </span>
            {checks.total > 0 && (
              <span className="card-checks" title={`${checks.done} of ${checks.total} checklist items done`}>
                {checks.done}/{checks.total} done
              </span>
            )}
            <span className="card-meta">
              {info.lines} {info.lines === 1 ? "line" : "lines"}
            </span>
          </footer>
        )}
      </article>
    </div>
  );
}
