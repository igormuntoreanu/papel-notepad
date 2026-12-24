import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { joinSavePath } from "./save-path.ts";

describe("joinSavePath", () => {
  it("joins a Unix folder and file", () => {
    assert.equal(joinSavePath("/home/igor/notes", "Idea 1.papel"), "/home/igor/notes/Idea 1.papel");
  });

  it("joins a Windows folder and file", () => {
    assert.equal(joinSavePath("C:\\Users\\igor\\notes", "Idea 1.papel"), "C:\\Users\\igor\\notes\\Idea 1.papel");
  });

  it("does not double the separator", () => {
    assert.equal(joinSavePath("/home/igor/notes/", "a.papel"), "/home/igor/notes/a.papel");
  });
});
