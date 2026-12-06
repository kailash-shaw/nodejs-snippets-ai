import * as vscode from "vscode";
import { buildProjectFiles, type Architecture, type Orm } from "../generator/project";
import { findConflicts, writeProjectFiles } from "../generator/file-writer";
import { selectProjectFolder } from "./initialize";

const architectures: Array<{ label: string; value: Architecture }> = [
  { label: "MVC", value: "mvc" },
  { label: "Feature-based MVC", value: "feature-mvc" }
];

const orms: Array<{ label: string; value: Orm }> = [
  { label: "PostgreSQL with TypeORM", value: "typeorm" },
  { label: "MySQL with TypeORM", value: "typeorm-mysql" },
  { label: "Prisma", value: "prisma" },
  { label: "Mongoose", value: "mongoose" }
];

export async function runNinit(): Promise<void> {
  const root = await selectProjectFolder("Choose where Node should create the project");
  if (!root) return;

  const architecture = await vscode.window.showQuickPick(architectures, {
    placeHolder: "Choose a project architecture"
  });
  if (!architecture) {
    return;
  }

  const orm = await vscode.window.showQuickPick(orms, {
    placeHolder: "Choose a database ORM"
  });
  if (!orm) {
    return;
  }

  try {
    const files = buildProjectFiles(architecture.value, orm.value);
    const conflicts = await findConflicts(root, files.keys());

    let overwrite = false;
    if (conflicts.length > 0) {
      const choice = await vscode.window.showWarningMessage(
        `${conflicts.length} generated file(s) already exist in the selected folder.`,
        { modal: true },
        "Overwrite Existing Files",
        "Skip Existing Files",
        "Cancel"
      );
      if (choice === "Cancel" || choice === undefined) {
        return;
      }
      overwrite = choice === "Overwrite Existing Files";
    }

    const { written, skipped } = await writeProjectFiles(
      root,
      files,
      new Set(conflicts),
      overwrite
    );
    const message = `Node created ${written} file(s)` +
      (skipped > 0 ? ` and skipped ${skipped} existing file(s).` : ".");
    void vscode.window.showInformationMessage(message);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("Node project generation failed.", error);
    void vscode.window.showErrorMessage(`Node could not create the project: ${detail}`);
  }
}
