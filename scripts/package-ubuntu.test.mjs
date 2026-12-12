/**
 * The Ubuntu release contract: file names, the rewritten package name, and
 * the files a deb must contain before it is attached to a release.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { appImageFileName, debFileName, debProblems, repackControl } from "./package-ubuntu.mjs";
import { selectVersionArtifacts } from "./package-linux.mjs";

// The v0.7.0 CI run failed here: actions/cache restored the previous release's
// bundle directory, so the tree held two .deb files at once.
const CACHED_TARGET = [
  "shells/tauri/src-tauri/target/release/bundle/deb/Papel_0.6.5_amd64.deb",
  "shells/tauri/src-tauri/target/release/bundle/deb/Papel_0.7.0_amd64.deb",
  "shells/tauri/src-tauri/target/release/bundle/appimage/Papel_0.6.5_amd64.AppImage",
  "shells/tauri/src-tauri/target/release/bundle/appimage/Papel_0.7.0_amd64.AppImage",
];

test("the restored cargo cache does not shadow the release build", () => {
  const deb = selectVersionArtifacts(CACHED_TARGET, "0.7.0", ".deb", "deb");
  assert.deepEqual(deb.current, [CACHED_TARGET[1]]);
  assert.deepEqual(deb.stale, [CACHED_TARGET[0]]);
  const image = selectVersionArtifacts(CACHED_TARGET, "0.7.0", ".AppImage", "appimage");
  assert.deepEqual(image.current, [CACHED_TARGET[3]]);
  assert.deepEqual(image.stale, [CACHED_TARGET[2]]);
});

test("a build for another version is never packaged as this one", () => {
  const only = ["shells/tauri/src-tauri/target/release/bundle/deb/Papel_0.6.5_amd64.deb"];
  assert.deepEqual(selectVersionArtifacts(only, "0.7.0", ".deb", "deb").current, []);
});

test("release names match the README install commands", () => {
  assert.equal(debFileName("0.6.5"), "papel-notepad_0.6.5_amd64.deb");
  assert.equal(appImageFileName("0.6.5"), "papel-0.6.5-linux-x64.AppImage");
});

test("repack only changes the package name", () => {
  const control = ["Package: papel", "Version: 0.6.5", "Depends: libgtk-3-0", ""].join("\n");
  const next = repackControl(control);
  assert.match(next, /^Package: papel-notepad$/m);
  assert.match(next, /^Version: 0\.6\.5$/m);
  assert.match(next, /^Depends: libgtk-3-0$/m);
});

test("a complete deb listing passes and a thin one does not", () => {
  const listing = [
    "-rwxr-xr-x root/root ./usr/bin/papel",
    "-rw-r--r-- root/root ./usr/share/applications/Papel.desktop",
    "-rw-r--r-- root/root ./usr/share/mime/packages/papel.xml",
    "-rw-r--r-- root/root ./usr/share/icons/hicolor/256x256/apps/papel.png",
  ].join("\n");
  const control = [
    "Package: papel-notepad",
    "Depends: libwebkit2gtk-4.1-0, libgtk-3-0, zenity",
    "",
  ].join("\n");
  assert.deepEqual(debProblems(listing, control), []);
  const indented = control
    .split("\n")
    .map((line) => (line ? ` ${line}` : line))
    .join("\n");
  assert.deepEqual(debProblems(listing, indented), [], "dpkg-deb -I indents control fields");
  assert.ok(debProblems(listing, "Package: papel\nDepends: libgtk-3-0\n").length > 0);
  assert.ok(debProblems("-rwxr-xr-x ./usr/bin/papel\n", control).includes("missing usr/share/applications/Papel.desktop"));
});
