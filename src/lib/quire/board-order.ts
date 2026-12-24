/** Board cards follow Last edited, Title, Tab colour, or Manual order, with pinned sheets first. */

export type BoardSort = "recent" | "title" | "tab" | "manual";

export type BoardMeta = {
  title: string;
  edited: number;
  pinned?: boolean;
  tab?: string;
};

export function visibleBoardOrder(
  ids: string[],
  metaById: Map<string, BoardMeta>,
  sort: BoardSort,
): string[] {
  const visible = ids.slice();
  if (sort === "recent") {
    visible.sort((a, b) => (metaById.get(b)?.edited ?? 0) - (metaById.get(a)?.edited ?? 0));
  }
  if (sort === "title") {
    visible.sort((a, b) => (metaById.get(a)?.title ?? "").localeCompare(metaById.get(b)?.title ?? ""));
  }
  if (sort === "tab") {
    visible.sort((a, b) => {
      const ta = metaById.get(a)?.tab ?? "\uffff";
      const tb = metaById.get(b)?.tab ?? "\uffff";
      if (ta !== tb) return ta.localeCompare(tb);
      return (metaById.get(b)?.edited ?? 0) - (metaById.get(a)?.edited ?? 0);
    });
  }
  visible.sort(
    (a, b) => Number(metaById.get(b)?.pinned === true) - Number(metaById.get(a)?.pinned === true),
  );
  return visible;
}

/** Next sheet in board order after `closedId`, or the previous one if it was last. */
export function neighbourAfterClose(visible: string[], closedId: string): string | null {
  const at = visible.indexOf(closedId);
  const next = visible.filter((id) => id !== closedId);
  if (next.length === 0) return null;
  if (at < 0) return next[0] ?? null;
  return next[at] ?? next[at - 1] ?? null;
}
