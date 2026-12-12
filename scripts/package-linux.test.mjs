/**
 * The Linux packager's contract: artifact names, the pacman metadata, and
 * that the PKGBUILD installs the same files and depends on the same packages.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  ARCH_DEPENDS,
  archDestinations,
  archPackageName,
  pkgbuildDepends,
  pkgbuildPkgver,
  portableArchiveName,
  readAppVersion,
  renderPkginfo,
} from "./package-linux.mjs";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();

test("artifact names follow the Windows zip and Arch package conventions", () => {
  assert.equal(portableArchiveName("0.6.4"), "papel-0.6.4-linux-x64.tar.gz");
  assert.equal(archPackageName("0.6.4"), "papel-notepad-0.6.4-1-x86_64.pkg.tar.zst");
});

test("pkginfo lists the runtime dependencies pacman needs", () => {
  const text = renderPkginfo({ version: "0.6.4", builddate: 0, size: 12 });
  assert.match(text, /^pkgname = papel-notepad$/m);
  assert.match(text, /^pkgver = 0\.6\.4-1$/m);
  assert.match(text, /^arch = x86_64$/m);
  assert.match(text, /^builddate = 0$/m);
  assert.match(text, /^size = 12$/m);
  for (const dep of ARCH_DEPENDS) {
    assert.match(text, new RegExp(`^depend = ${dep}$`, "m"));
  }
  assert.ok(text.endsWith("\n"));
});

test("the Arch package installs a binary, a desktop entry, a mime type and the icons", () => {
  const paths = archDestinations();
  assert.ok(paths.includes("usr/bin/papel"));
  assert.ok(paths.includes("usr/share/applications/papel.desktop"));
  assert.ok(paths.includes("usr/share/mime/packages/papel.xml"));
  assert.ok(paths.includes("usr/share/icons/hicolor/scalable/apps/papel.svg"));
  assert.ok(paths.includes("usr/share/icons/hicolor/256x256/apps/papel.png"));
  assert.ok(paths.includes("usr/share/icons/hicolor/16x16/apps/papel.png"));
});

test("the PKGBUILD version and dependencies match the shell", () => {
  const pkgbuild = readFileSync(join(root, "packaging", "arch", "PKGBUILD"), "utf8");
  const version = readAppVersion(root);
  assert.equal(pkgbuildPkgver(pkgbuild), version);
  assert.deepEqual(pkgbuildDepends(pkgbuild), ARCH_DEPENDS);
  assert.match(pkgbuild, /package-linux\.mjs --destdir/);
});
