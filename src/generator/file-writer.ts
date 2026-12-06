import { access, mkdir, writeFile } from "node:fs/promises";
import * as path from "node:path";

export async function findConflicts(root: string, relativePaths: Iterable<string>): Promise<string[]> {
  const conflicts: string[] = [];
  for (const relativePath of relativePaths) {
    try {
      await access(path.join(root, relativePath));
      conflicts.push(relativePath);
    } catch (error) {
      if (!isMissingPathError(error)) {
        throw error;
      }
    }
  }
  return conflicts;
}

export async function writeProjectFiles(
  root: string,
  files: ReadonlyMap<string, string>,
  conflicts: ReadonlySet<string>,
  overwrite: boolean
): Promise<{ written: number; skipped: number }> {
  let written = 0;
  let skipped = 0;
  for (const [relativePath, contents] of files) {
    if (conflicts.has(relativePath) && !overwrite) {
      skipped++;
      continue;
    }
    const target = path.join(root, relativePath);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents, "utf8");
    written++;
  }
  return { written, skipped };
}

function isMissingPathError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR");
}
