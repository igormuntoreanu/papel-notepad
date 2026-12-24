/**
 * Markdown export, checklist helpers, and saved-version preview extraction.
 */

export type ChecklistStats = { done: number; total: number };

const CHECK_RE = /^([ \t]*)\[([ xX])\](.*)$/;

/** Count checklist items (`[ ]` / `[x]`) in a sheet's plain text. */
export function checklistStats(text: string): ChecklistStats {
  let done = 0;
  let total = 0;
  for (const line of text.split("\n")) {
    const m = CHECK_RE.exec(line);
    if (!m) continue;
    total += 1;
    if (m[2] && m[2].toLowerCase() === "x") done += 1;
  }
  return { done, total };
}

/** Move checked `[x]` lines to the bottom of contiguous checklist runs. */
export function moveCheckedToBottom(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (!CHECK_RE.test(lines[i]!)) {
      out.push(lines[i]!);
      i += 1;
      continue;
    }
    const unchecked: string[] = [];
    const checked: string[] = [];
    while (i < lines.length && CHECK_RE.test(lines[i]!)) {
      const m = CHECK_RE.exec(lines[i]!)!;
      if (m[2]!.toLowerCase() === "x") checked.push(lines[i]!);
      else unchecked.push(lines[i]!);
      i += 1;
    }
    out.push(...unchecked, ...checked);
  }
  return out.join("\n");
}

/** Remove checked `[x]` lines from the text. */
export function clearCheckedLines(text: string): string {
  return text
    .split("\n")
    .filter((line) => {
      const m = CHECK_RE.exec(line);
      return !m || m[2]!.toLowerCase() !== "x";
    })
    .join("\n");
}

type ExportBlock =
  | { kind: "text"; text: string; styles?: number[] }
  | { kind: "table"; cols: number; cells: { t?: string }[] }
  | { kind: "image"; alt?: string };

/** Convert a sheet's structured blocks into clean GitHub-flavored Markdown. */
export function blocksToMarkdown(title: string, blocks: ExportBlock[]): string {
  const parts: string[] = [];
  if (title.trim()) {
    parts.push(`# ${title.trim()}`);
  }
  for (const block of blocks) {
    if (block.kind === "text") {
      const lines = block.text.split("\n").map((line, idx) => {
        const check = CHECK_RE.exec(line);
        if (check) {
          const indent = check[1] ?? "";
          const mark = check[2]!.toLowerCase() === "x" ? "x" : " ";
          const rest = (check[3] ?? "").trimStart();
          return `${indent}- [${mark}] ${rest}`;
        }
        const styleCode = block.styles?.[idx] ?? 0;
        if (styleCode === 1 && line.trim()) return `# ${line}`;
        if (styleCode === 2 && line.trim()) return `## ${line}`;
        if (styleCode === 3 && line.trim()) return `### ${line}`;
        if (styleCode === 4 && line.trim()) return `#### ${line}`;
        return line;
      });
      const text = lines.join("\n").trimEnd();
      if (text) parts.push(text);
    } else if (block.kind === "table" && block.cols > 0) {
      const cols = block.cols;
      const rows: string[][] = [];
      for (let r = 0; r < block.cells.length; r += cols) {
        const row: string[] = [];
        for (let c = 0; c < cols; c += 1) {
          const raw = block.cells[r + c]?.t ?? "";
          row.push(raw.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>"));
        }
        rows.push(row);
      }
      if (rows.length > 0) {
        const head = `| ${rows[0]!.join(" | ")} |`;
        const sep = `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`;
        const body = rows.slice(1).map((r) => `| ${r.join(" | ")} |`);
        parts.push([head, sep, ...body].join("\n"));
      }
    } else if (block.kind === "image") {
      parts.push(`![${block.alt || "Pasted image"}]()`);
    }
  }
  return parts.join("\n\n").trim() + "\n";
}

/** Extract a short preview and word count from a stored `.papel` JSON snapshot. */
export function versionPreview(papelJson: string): { snippet: string; words: number } {
  try {
    const parsed = JSON.parse(papelJson) as {
      blocks?: { kind?: string; text?: string; t?: string }[];
      text?: string;
    };
    const texts: string[] = [];
    if (Array.isArray(parsed.blocks)) {
      for (const b of parsed.blocks) {
        if (typeof b.text === "string" && b.text.trim()) texts.push(b.text);
        else if (typeof b.t === "string" && b.t.trim()) texts.push(b.t);
      }
    } else if (typeof parsed.text === "string") {
      texts.push(parsed.text);
    }
    const joined = texts.join("\n").trim();
    if (!joined) return { snippet: "Empty sheet", words: 0 };
    const words = joined.split(/\s+/).filter(Boolean).length;
    const snippet = joined.replace(/\s+/g, " ").slice(0, 96);
    return { snippet: joined.length > 96 ? `${snippet}…` : snippet, words };
  } catch {
    return { snippet: "Saved snapshot", words: 0 };
  }
}
