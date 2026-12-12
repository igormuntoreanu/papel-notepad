/**
 * 0.6.5 is the same number in every place a release reads, and the bundle
 * config is what the macOS and Ubuntu jobs consume.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

test("the version is identical in every file that carries it", () => {
  // Read from one source and compare, rather than hardcoding a literal that has
  // to be edited at every release - a stale literal is how platforms drift apart.
  const versionSrc = read("src/lib/version.ts");
  const [, version] = versionSrc.match(/APP_VERSION = "([^"]+)"/) ?? [];
  assert.ok(version, "src/lib/version.ts must declare APP_VERSION");
  const conf = JSON.parse(read("shells/tauri/src-tauri/tauri.conf.json"));
  assert.equal(conf.version, version, "tauri.conf.json");
  assert.match(read("shells/tauri/src-tauri/Cargo.toml"), new RegExp(`^version = "${version}"$`, "m"), "Cargo.toml");
  assert.match(
    read("shells/tauri/src-tauri/Cargo.lock"),
    new RegExp(`name = "papel-shell-tauri"\\nversion = "${version}"`),
    "Cargo.lock (our crate only)",
  );
  assert.match(read("packaging/arch/PKGBUILD"), new RegExp(`^pkgver=${version.replace(/\./g, "\\.")}$`, "m"), "PKGBUILD");
});

test("the bundle installs as papel and claims .papel and .quire", () => {
  const conf = JSON.parse(read("shells/tauri/src-tauri/tauri.conf.json"));
  assert.equal(conf.mainBinaryName, "papel");
  assert.equal(conf.identifier, "com.papel.notepad");
  assert.deepEqual(conf.bundle.targets, ["deb", "appimage", "app", "dmg"]);
  const exts = conf.bundle.fileAssociations.map((item) => item.ext[0]);
  assert.deepEqual(exts, ["papel", "quire"]);
  assert.deepEqual(conf.bundle.linux.deb.depends, [
    "libwebkit2gtk-4.1-0",
    "libgtk-3-0",
    "zenity",
  ]);
  assert.equal(conf.bundle.macOS.signingIdentity, "-");
  assert.equal(conf.bundle.macOS.hardenedRuntime, false);
  assert.ok(conf.bundle.icon.includes("icons/icon.icns"));
});
