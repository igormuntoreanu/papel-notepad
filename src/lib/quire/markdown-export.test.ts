import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  blocksToMarkdown,
  checklistStats,
  clearCheckedLines,
  moveCheckedToBottom,
  versionPreview,
} from "./markdown-export.ts";

describe("markdown-export and checklist helpers", () => {
  it("counts checked and total checklist lines", () => {
    assert.deepEqual(checklistStats("Notes\n[x] one\n[ ] two\n  [X] three\nplain"), {
      done: 2,
      total: 3,
    });
  });

  it("moves checked items to the bottom of a checklist run", () => {
    const input = "Header\n[x] done\n[ ] todo 1\n[x] done 2\n[ ] todo 2\nFooter";
    assert.equal(
      moveCheckedToBottom(input),
      "Header\n[ ] todo 1\n[ ] todo 2\n[x] done\n[x] done 2\nFooter",
    );
  });

  it("clears checked items while preserving unchecked and prose lines", () => {
    assert.equal(clearCheckedLines("Keep\n[x] gone\n[ ] stay"), "Keep\n[ ] stay");
  });

  it("exports text, checklists, headings, and tables to Markdown", () => {
    const md = blocksToMarkdown("Plan", [
      { kind: "text", text: "Intro\n[x] Ship\n[ ] Docs", styles: [2, 0, 0] },
      { kind: "table", cols: 2, cells: [{ t: "A" }, { t: "B" }, { t: "1" }, { t: "2" }] },
    ]);
    assert.match(md, /^# Plan/m);
    assert.match(md, /^## Intro/m);
    assert.match(md, /^- \[x\] Ship/m);
    assert.match(md, /^- \[ \] Docs/m);
    assert.match(md, /\| A \| B \|/);
    assert.match(md, /\| 1 \| 2 \|/);
  });

  it("extracts preview snippet and word count from saved version JSON", () => {
    const p = versionPreview(JSON.stringify({ blocks: [{ kind: "text", text: "Hello world from Papel" }] }));
    assert.equal(p.words, 4);
    assert.equal(p.snippet, "Hello world from Papel");
  });
});
