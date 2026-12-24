import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { neighbourAfterClose, visibleBoardOrder } from "./board-order.ts";

describe("visibleBoardOrder", () => {
  const meta = new Map([
    ["a", { title: "Alpha", edited: 1, pinned: false }],
    ["b", { title: "Beta", edited: 3, pinned: true }],
    ["c", { title: "Gamma", edited: 2, pinned: false }],
  ]);

  it("sorts by last edited and keeps pinned sheets first", () => {
    assert.deepEqual(visibleBoardOrder(["a", "b", "c"], meta, "recent"), ["b", "c", "a"]);
  });

  it("sorts by title and keeps pinned sheets first", () => {
    assert.deepEqual(visibleBoardOrder(["c", "a", "b"], meta, "title"), ["b", "a", "c"]);
  });
});

describe("neighbourAfterClose", () => {
  it("opens the next sheet in board order", () => {
    assert.equal(neighbourAfterClose(["a", "b", "c"], "b"), "c");
  });

  it("opens the previous sheet when the last one closes", () => {
    assert.equal(neighbourAfterClose(["a", "b", "c"], "c"), "b");
  });

  it("returns null when the closed sheet was the only one", () => {
    assert.equal(neighbourAfterClose(["a"], "a"), null);
  });
});
