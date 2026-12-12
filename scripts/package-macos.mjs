#!/usr/bin/env node
/**
 * Copy the Tauri macOS bundles into dist-portable with stable release names.
 *
 * Tauri writes, under the universal (or single-arch) target:
 *
 *   bundle/dmg/Papel_<version>_<arch>.dmg
 *   bundle/macos/Papel.app
 *
 * The release names are:
 *
 *   papel-<version>-macos-<arch>.dmg
 *   papel-<version>-macos-<arch>.app.tar.gz
 *
 * `arch` is `universal` for a lipo build, otherwise `aarch64` or `x86_64`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, copyFileSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { isMainModule, projectRoot } from "./with-app-env.mjs";
import { readAppVersion, selectVersionArtifacts } from "./package-linux.mjs";

const TARGET = ["shells", "tauri", "src-tauri", "target"];

export function macosDmgName(version, arch = "universal") {
  return `papel-${version}-macos-${arch}.dmg`;
}

export function macosAppArchiveName(version, arch = "universal") {
  return `papel-${version}-macos-${arch}.app.tar.gz`;
}

/** `Papel_0.6.5_universal.dmg` → `universal`. Unknown tails stay `universal`. */
export function archFromBundleName(filename) {
  const stem = basename(filename).replace(/\.(dmg|app)$/i, "");
  const tail = stem.split("_").pop() ?? "";
  if (tail === "universal" || tail === "aarch64" || tail === "x86_64") return tail;
  if (tail === "x64") return "x86_64";
  return "universal";
}

function walk(dir, visit) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      visit(path, true);
      if (!entry.name.endsWith(".app")) walk(path, visit);
    } else {
      visit(path, false);
    }
  }
}

export function findMacBundles(targetDir) {
  const dmgs = [];
  const apps = [];
  walk(targetDir, (path, isDir) => {
    if (!isDir && path.endsWith(".dmg") && path.includes(`${join("bundle", "dmg")}`)) {
      dmgs.push(path);
    }
    if (isDir && path.endsWith(".app") && path.includes(`${join("bundle", "macos")}`)) {
      apps.push(path);
    }
  });
  return { dmgs, apps };
}

function fail(message) {
  console.error(`[package:macos] ${message}`);
  process.exit(2);
}

function run(cmd, args) {
  const result = spawnSync(cmd, args, { stdio: "inherit" });
  if (result.error) fail(`${cmd} failed to start: ${result.error.message}`);
  if (result.status !== 0) fail(`${cmd} exited ${result.status}`);
}

function main() {
  const root = projectRoot();
  const version = readAppVersion(root);
  const found = findMacBundles(join(root, ...TARGET));
  // A restored cache can carry the previous release's dmg; it must never be
  // copied out under the new version's file name.
  const dmgs = selectVersionArtifacts(found.dmgs, version, ".dmg", "dmg");
  if (dmgs.stale.length) {
    console.log(`[package:macos] ignoring stale dmgs: ${dmgs.stale.join(", ")}`);
  }
  if (dmgs.current.length === 0) {
    fail(`no .dmg for ${version} under target — build with --bundles app,dmg first.`);
  }
  if (found.apps.length === 0) fail("no .app under target — build with --bundles app,dmg first.");

  const outDir = join(root, "dist-portable");
  mkdirSync(outDir, { recursive: true });
  const written = [];

  for (const dmg of dmgs.current) {
    const arch = archFromBundleName(dmg);
    const dest = join(outDir, macosDmgName(version, arch));
    copyFileSync(dmg, dest);
    written.push(dest);
  }
  for (const app of found.apps) {
    const triple = app.includes("aarch64-apple-darwin")
      ? "aarch64"
      : app.includes("x86_64-apple-darwin")
        ? "x86_64"
        : "universal";
    const dest = join(outDir, macosAppArchiveName(version, triple));
    rmSync(dest, { force: true });
    run("tar", ["-czf", dest, "-C", dirname(app), basename(app)]);
    written.push(dest);
  }

  for (const path of written) console.log(`[package:macos] ${path}`);
}

if (isMainModule(import.meta.url)) {
  main();
}
