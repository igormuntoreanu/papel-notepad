#!/usr/bin/env node
/**
 * Copy the Tauri Debian package and AppImage into dist-portable.
 *
 * Tauri names the deb `Papel_<version>_amd64.deb` and sets `Package: papel`.
 * The release file is `papel-notepad_<version>_amd64.deb`, with that same
 * package name, so it sits next to the Arch package `papel-notepad` and
 * `apt install ./papel-notepad_<version>_amd64.deb` matches the README.
 *
 * The script also checks the deb actually installs `/usr/bin/papel`, the
 * desktop entry, the `.papel`/`.quire` mime xml, and a hicolor icon, and
 * that it depends on WebKitGTK 4.1.
 */
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { isMainModule, projectRoot } from "./with-app-env.mjs";
import { readAppVersion, selectVersionArtifacts } from "./package-linux.mjs";

const TARGET = ["shells", "tauri", "src-tauri", "target"];

export const DEB_PACKAGE = "papel-notepad";

export function debFileName(version, arch = "amd64") {
  return `${DEB_PACKAGE}_${version}_${arch}.deb`;
}

export function appImageFileName(version) {
  return `papel-${version}-linux-x64.AppImage`;
}

/** Rewrite the control `Package:` field. Other fields stay as Tauri wrote them. */
export function repackControl(control, packageName = DEB_PACKAGE) {
  if (!/^Package: /m.test(control)) {
    throw new Error("deb control has no Package field");
  }
  return control.replace(/^Package: .*$/m, `Package: ${packageName}`);
}

const REQUIRED_SUFFIXES = [
  "usr/bin/papel",
  "usr/share/applications/Papel.desktop",
  "usr/share/mime/packages/papel.xml",
];

/**
 * `dpkg-deb -c` listing and `dpkg-deb -I` control text.
 * Returns the problems, empty when the package is the one we ship.
 */
export function debProblems(listing, control) {
  const problems = [];
  for (const suffix of REQUIRED_SUFFIXES) {
    const ok = listing.split("\n").some((line) => {
      const file = line.trim().split(/\s+/).pop() ?? "";
      return file === suffix || file === `./${suffix}`;
    });
    if (!ok) problems.push(`missing ${suffix}`);
  }
  if (!/usr\/share\/icons\/hicolor\/\d+x\d+\/apps\/papel\.png/.test(listing)) {
    problems.push("missing hicolor icon");
  }
  // `dpkg-deb -I` indents each control field. The file on disk does not.
  if (!/^\s*Package:\s*papel-notepad\s*$/m.test(control)) {
    problems.push("Package is not papel-notepad");
  }
  if (!/libwebkit2gtk-4\.1-0/.test(control)) problems.push("missing libwebkit2gtk-4.1-0");
  if (!/libgtk-3-0/.test(control)) problems.push("missing libgtk-3-0");
  if (!/\bzenity\b/.test(control)) problems.push("missing zenity");
  return problems;
}

function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(path, out);
    else out.push(path);
  }
  return out;
}

function fail(message) {
  console.error(`[package:ubuntu] ${message}`);
  process.exit(2);
}

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (result.error) fail(`${cmd} failed to start: ${result.error.message}`);
  if (result.status !== 0) fail(`${cmd} exited ${result.status}`);
  return result;
}

function capture(cmd, args) {
  const result = spawnSync(cmd, args, { encoding: "utf8" });
  if (result.status !== 0) {
    fail(`${cmd} ${args.join(" ")} failed\n${result.stderr || result.stdout || ""}`);
  }
  return result.stdout ?? "";
}

function repackDeb(sourceDeb, destDeb) {
  const stage = join(tmpdir(), `papel-deb-${process.pid}`);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  run("dpkg-deb", ["-R", sourceDeb, stage]);
  const controlPath = join(stage, "DEBIAN", "control");
  if (!existsSync(controlPath)) fail(`${sourceDeb} has no DEBIAN/control`);
  const control = readFileSync(controlPath, "utf8");
  writeFileSync(controlPath, repackControl(control));
  rmSync(destDeb, { force: true });
  run("dpkg-deb", ["--root-owner-group", "-Zxz", "-b", stage, destDeb]);
  rmSync(stage, { recursive: true, force: true });
}

function main() {
  const root = projectRoot();
  const version = readAppVersion(root);
  const target = join(root, ...TARGET);
  const files = walkFiles(target);
  // The cached target dir can hold the previous release's bundle, so match on the
  // version we are shipping rather than "there should be exactly one file".
  const debs = selectVersionArtifacts(files, version, ".deb", "deb");
  const images = selectVersionArtifacts(files, version, ".AppImage", "appimage");
  if (debs.current.length !== 1) {
    fail(
      `expected one .deb for ${version}, found ${debs.current.length}: ${debs.current.join(", ") || "none"}`,
    );
  }
  if (images.current.length !== 1) {
    fail(
      `expected one AppImage for ${version}, found ${images.current.length}: ${images.current.join(", ") || "none"}`,
    );
  }
  const stale = [...debs.stale, ...images.stale];
  if (stale.length) {
    console.log(`[package:ubuntu] ignoring stale artifacts from the restored cache: ${stale.join(", ")}`);
  }

  const outDir = join(root, "dist-portable");
  mkdirSync(outDir, { recursive: true });
  const debDest = join(outDir, debFileName(version));
  const imageDest = join(outDir, appImageFileName(version));
  repackDeb(debs.current[0], debDest);
  copyFileSync(images.current[0], imageDest);
  chmodSync(imageDest, 0o755);

  const listing = capture("dpkg-deb", ["-c", debDest]);
  const control = capture("dpkg-deb", ["-I", debDest]);
  const problems = debProblems(listing, control);
  if (problems.length) fail(problems.join("; "));

  console.log(`[package:ubuntu] ${debDest}`);
  console.log(`[package:ubuntu] ${imageDest}`);
}

if (isMainModule(import.meta.url)) {
  main();
}
