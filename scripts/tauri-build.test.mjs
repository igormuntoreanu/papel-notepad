/**
 * `tauri build` stays unbundled unless the caller asked for installers.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { tauriBuildArgs } from "./tauri-build.mjs";

test("the default build does not bundle", () => {
  assert.deepEqual(tauriBuildArgs([]), ["build", "--no-bundle"]);
  assert.deepEqual(tauriBuildArgs(["--target", "universal-apple-darwin"]), [
    "build",
    "--no-bundle",
    "--target",
    "universal-apple-darwin",
  ]);
});

test("an explicit --bundles list is not cancelled by --no-bundle", () => {
  assert.deepEqual(tauriBuildArgs(["--bundles", "deb,appimage"]), [
    "build",
    "--bundles",
    "deb,appimage",
  ]);
  assert.deepEqual(tauriBuildArgs(["--bundles=app,dmg", "--target", "universal-apple-darwin"]), [
    "build",
    "--bundles=app,dmg",
    "--target",
    "universal-apple-darwin",
  ]);
});
