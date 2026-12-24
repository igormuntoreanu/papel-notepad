import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_LEVEL,
  applyListStyle,
  continueList,
  indentList,
  listMarker,
  parseListItem,
  renumberLists,
} from "./lists.ts";

describe("lists", () => {
  it("parses tickable checklists and keeps their state", () => {
    assert.deepEqual(parseListItem("[ ] todo")?.item, {
      kind: "check",
      level: 1,
      path: [],
      checked: false,
      text: "todo",
    });
    assert.deepEqual(parseListItem("[x] done")?.item, {
      kind: "check",
      level: 1,
      path: [],
      checked: true,
      text: "done",
    });
    assert.deepEqual(parseListItem("  [X] upper")?.item, {
      kind: "check",
      level: 2,
      path: [],
      checked: true,
      text: "upper",
    });
    assert.equal(listMarker("check", 1, []), "[ ] ");
    assert.equal(listMarker("check", 1, [], undefined, true), "[x] ");
  });

  it("parses the four marker styles and their nesting", () => {
    assert.deepEqual(parseListItem("1. one")?.item, { kind: "dot", level: 1, path: [1], text: "one" });
    assert.deepEqual(parseListItem("  1.2. nested")?.item, {
      kind: "dot",
      level: 2,
      path: [1, 2],
      text: "nested",
    });
    assert.deepEqual(parseListItem("    1.1.1. deep")?.item, {
      kind: "dot",
      level: 3,
      path: [1, 1, 1],
      text: "deep",
    });
    assert.deepEqual(parseListItem("2) paren")?.item, { kind: "paren", level: 1, path: [2], text: "paren" });
    assert.deepEqual(parseListItem("a. letter")?.item, { kind: "letter", level: 1, path: [], letter: "a", text: "letter" });
    assert.equal(parseListItem("• bullet")?.item.kind, "bullet");
    assert.equal(parseListItem("plain text"), null);
    assert.equal(parseListItem("1.5 kilometres"), null, "a decimal is not a list item");
  });

  it("renders markers for each style and level", () => {
    assert.equal(listMarker("bullet", 1, []), "• ");
    assert.equal(listMarker("bullet", 2, []), "◦ ");
    assert.equal(listMarker("dot", 2, [1, 2]), "1.2. ");
    assert.equal(listMarker("paren", 3, [1, 2, 3]), "1.2.3) ");
    assert.equal(listMarker("letter", 1, [], "b"), "b. ");
    assert.equal(listMarker("letter", 2, [1], "b"), "b.1. ");
  });

  it("renumbers siblings and nested paths", () => {
    assert.deepEqual(renumberLists(["1. one", "   1.1. a", "   7.9. b", "1.5. two"]), [
      "1. one",
      "   1.1. a",
      "   1.2. b",
      "2. two",
    ]);
  });

  it("letters run a, b, c and nest under their parent", () => {
    assert.deepEqual(renumberLists(["x. a", "x. b"]), ["a. a", "b. b"]);
    assert.deepEqual(renumberLists(["z. one", "  c.3. kid"]), ["a. one", "  a.1. kid"]);
  });

  it("adds markers to plain lines and removes them when all already have that style", () => {
    const added = applyListStyle("one\ntwo", 0, 6, "dot");
    assert.equal(added.insert, "1. one\n2. two");
    assert.equal(added.removed, false);

    const text = "1. one\n2. two";
    const removed = applyListStyle(text, 0, text.length, "dot");
    assert.equal(removed.insert, "one\ntwo");
    assert.equal(removed.removed, true);

    // A different style replaces the marker instead of stacking one.
    assert.equal(applyListStyle(text, 0, text.length, "paren").insert, "1) one\n2) two");
    assert.equal(applyListStyle("• a\n• b", 0, 9, "dot").insert, "1. a\n2. b");
  });

  it("applies, continues and removes a checklist", () => {
    const added = applyListStyle("one\ntwo", 0, 6, "check");
    assert.equal(added.insert, "[ ] one\n[ ] two");
    assert.equal(added.removed, false);
    // Applying check again strips the boxes.
    const removed = applyListStyle(added.insert, 0, added.insert.length, "check");
    assert.equal(removed.insert, "one\ntwo");
    assert.equal(removed.removed, true);
    // Toggling off a subset of lines inside a multi-paragraph note also works.
    const mixed = "Intro paragraph\n\n[ ] alpha\n[ ] beta";
    const subRemoved = applyListStyle(mixed, mixed.indexOf("[ ] alpha"), mixed.length, "check");
    assert.equal(subRemoved.insert, "Intro paragraph\n\nalpha\nbeta");
    assert.equal(subRemoved.removed, true);
    // Enter after a checked item starts a new, unchecked item.
    assert.equal(continueList("[x] done", 8)?.insert, "\n[ ] ");
    // Renumbering leaves the tick state alone.
    assert.deepEqual(renumberLists(["[x] a", "[ ] b"]), ["[x] a", "[ ] b"]);
  });

  it("continues a list on Enter and ends it on an empty item", () => {
    assert.equal(continueList("1. one", 6)?.insert, "\n2. ");
    assert.equal(continueList("  1.1. kid", 10)?.insert, "\n  1.2. ");
    assert.equal(continueList("• item", 6)?.insert, "\n• ");
    assert.equal(continueList("3) paren", 8)?.insert, "\n4) ");
    assert.equal(continueList("1. ", 3)?.insert, "", "empty item ends the list");
    assert.equal(continueList("no list", 7), null);
  });

  it("outdents an empty nested item on Enter (0.5.1)", () => {
    // Empty level-2 item: Enter removes one indent level so it becomes a level-1 sibling
    // (the caller renumbers, e.g. 1.1.3 -> 1.2). start/end cover exactly one LIST_INDENT.
    const dedent = continueList("  1.1. ", 7);
    assert.equal(dedent?.insert, "");
    assert.equal(dedent?.start, 0);
    assert.equal(dedent?.end, 2);
    // A deeper empty item (level 3) also outdents exactly one level.
    const deep = continueList("    1.1.1. ", 11);
    assert.equal(deep?.insert, "");
    assert.equal(deep?.start, 0);
    assert.equal(deep?.end, 2);
    // A top-level empty item has nothing to outdent to, so it still ends the list.
    assert.equal(continueList("1. ", 3)?.insert, "");
  });

  it("indents and outdents list lines, renumbering the block", () => {
    const text = "1. one\n2. two";
    const indented = indentList(text, 7, 7, 1);
    assert.equal(indented?.insert, "1. one\n  1.1. two");
    const outdented = indentList(indented!.insert, 9, 9, -1);
    assert.equal(outdented?.insert, "1. one\n2. two");
    assert.equal(indentList("plain", 0, 0, 1), null);
  });

  it("stops nesting at three levels", () => {
    const deep = `${"  ".repeat(MAX_LEVEL - 1)}1. one`;
    assert.equal(indentList(deep, deep.length, deep.length, 1)?.insert, deep);
  });
});
