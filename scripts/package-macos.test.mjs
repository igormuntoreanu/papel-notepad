/**
 * macOS release names, and that a Tauri bundle filename maps to an arch.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { archFromBundleName, macosAppArchiveName, macosDmgName } from "./package-macos.mjs";
import { selectVersionArtifacts } from "./package-linux.mjs";

test("an older dmg left in the cache is not renamed to this version", () => {
  const found = [
    "shells/tauri/src-tauri/target/release/bundle/dmg/Papel_0.6.5_aarch64.dmg",
    "shells/tauri/src-tauri/target/release/bundle/dmg/Papel_0.7.0_universal.dmg",
  ];
  const picked = selectVersionArtifacts(found, "0.7.0", ".dmg", "dmg");
  assert.deepEqual(picked.current, [found[1]]);
  assert.deepEqual(picked.stale, [found[0]]);
  assert.equal(macosDmgName("0.7.0", archFromBundleName(picked.current[0])), "papel-0.7.0-macos-universal.dmg");
});

test("universal and single-arch release names", () => {
  assert.equal(macosDmgName("0.6.5"), "papel-0.6.5-macos-universal.dmg");
  assert.equal(macosDmgName("0.6.5", "aarch64"), "papel-0.6.5-macos-aarch64.dmg");
  assert.equal(
    macosAppArchiveName("0.6.5", "x86_64"),
    "papel-0.6.5-macos-x86_64.app.tar.gz",
  );
});

test("Tauri's dmg filename keeps its architecture", () => {
  assert.equal(archFromBundleName("Papel_0.6.5_universal.dmg"), "universal");
  assert.equal(archFromBundleName("Papel_0.6.5_aarch64.dmg"), "aarch64");
  assert.equal(archFromBundleName("Papel_0.6.5_x64.dmg"), "x86_64");
  assert.equal(archFromBundleName("Papel.app"), "universal");
});
