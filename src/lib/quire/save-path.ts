import { isDesktopDir, type FolderDir } from "../desktop/fs-adapter.ts";

/** Directory shown to the user. Desktop folder ids are the canonical path. */
export function folderPathOf(dir: FolderDir): string {
  if (isDesktopDir(dir)) return dir.id;
  return dir.name;
}

/** Join a folder and a file name with the separator the folder already uses. */
export function joinSavePath(folder: string, fileName: string): string {
  const trimmed = folder.replace(/[\\/]+$/, "");
  const sep = trimmed.includes("\\") ? "\\" : "/";
  return `${trimmed}${sep}${fileName}`;
}
