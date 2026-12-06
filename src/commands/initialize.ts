import * as vscode from "vscode";
import { access } from "node:fs/promises";
import * as path from "node:path";
import { randomBytes } from "node:crypto";
import { findConflicts, writeProjectFiles } from "../generator/file-writer";
import { detectProject } from "../generator/detect-project";
import {
  buildFullProjectFiles,
  buildEnvironmentFile,
  type ProjectArchitecture,
  type ProjectDatabase,
  type ProjectLanguage
} from "../generator/full-project";

type Choice<T extends string> = vscode.QuickPickItem & { value: T };

const architectures: Choice<ProjectArchitecture>[] = [
  { label: "MVC", description: "Controllers, services, repositories, and routes", value: "mvc" },
  { label: "Feature-based MVC", description: "Organize code by feature", value: "feature" },
  { label: "Layered", description: "Controllers, services, and repositories grouped by module", value: "layered" }
];

const languages: Choice<ProjectLanguage>[] = [
  { label: "TypeScript", value: "typescript" },
  { label: "JavaScript", value: "javascript" }
];

const databases: Choice<ProjectDatabase>[] = [
  { label: "MongoDB (Mongoose)", value: "mongoose" },
  { label: "MySQL (mysql2)", value: "mysql2" },
  { label: "PostgreSQL (pg)", value: "pg" },
  { label: "PostgreSQL (TypeORM)", value: "typeorm" },
  { label: "MySQL (TypeORM + mysql2)", value: "typeorm-mysql" },
  { label: "PostgreSQL (Prisma)", value: "prisma" }
];

export async function runGenerateBackend(): Promise<void> {
  const root = await selectProjectFolder("Choose where to generate the backend");
  if (!root) return;
  try {
    const detected = await hasPackageJson(root) ? await detectProject(root) : undefined;
    let language: ProjectLanguage;
    let architecture: ProjectArchitecture;
    let database: ProjectDatabase;
    if (detected) {
      const useDetected = await vscode.window.showQuickPick(
        [
          {
            label: `Use detected settings: ${detected.language}, ${detected.architecture}, ${detected.database ?? `choose from ${detected.databases.join(", ") || "available databases"}`}`,
            value: true
          },
          { label: "Customize settings", value: false }
        ],
        { placeHolder: "Node.js Snippets & AI detected an existing project" }
      );
      if (!useDetected) return;
      if (useDetected.value) {
        language = detected.language;
        architecture = detected.architecture;
        if (detected.database) {
          database = detected.database;
        } else {
          const selectedDatabase = await pick(databases, "Choose a database driver");
          if (!selectedDatabase) return;
          database = selectedDatabase.value;
        }
      } else {
        const selectedLanguage = await pick(languages, "Choose a language");
        if (!selectedLanguage) return;
        language = selectedLanguage.value;
        const selectedArchitecture = await pick(architectures, "Choose a folder architecture");
        if (!selectedArchitecture) return;
        architecture = selectedArchitecture.value;
        const selectedDatabase = await pick(databases, "Choose a database");
        if (!selectedDatabase) return;
        database = selectedDatabase.value;
      }
    } else {
      const selectedLanguage = await pick(languages, "Choose a language");
      if (!selectedLanguage) return;
      language = selectedLanguage.value;
      const selectedArchitecture = await pick(architectures, "Choose a folder architecture");
      if (!selectedArchitecture) return;
      architecture = selectedArchitecture.value;
      const selectedDatabase = await pick(databases, "Choose a database");
      if (!selectedDatabase) return;
      database = selectedDatabase.value;
    }

    let envContents: string | undefined;
    if (await exists(path.join(root, ".env"))) {
      const choice = await vscode.window.showWarningMessage(
        "An existing .env file contains local settings or secrets. Preserve it and configure it manually after generation?",
        { modal: true },
        "Preserve .env",
        "Cancel"
      );
      if (choice !== "Preserve .env") return;
    } else {
      const portText = await vscode.window.showInputBox({
        prompt: "Port for the generated API",
        value: "3000",
        validateInput(value) {
          const port = Number(value);
          return Number.isInteger(port) && port > 0 && port <= 65535
            ? undefined
            : "Enter a port from 1 to 65535.";
        }
      });
      if (portText === undefined) return;
      const databaseUrl = await vscode.window.showInputBox({
        prompt: `Connection string for ${database}`,
        value: defaultDatabaseUrl(database),
        validateInput(value) {
          try {
            const parsed = new URL(value);
            const protocols: Record<ProjectDatabase, string[]> = {
              mongoose: ["mongodb:", "mongodb+srv:"],
              mysql2: ["mysql:"],
              pg: ["postgres:", "postgresql:"],
              typeorm: ["postgres:", "postgresql:"],
              "typeorm-mysql": ["mysql:"],
              prisma: ["postgres:", "postgresql:"]
            };
            return protocols[database].includes(parsed.protocol)
              ? undefined
              : `Use a ${protocols[database].join(" or ")} connection URL.`;
          } catch {
            return "Enter a valid database URL.";
          }
        }
      });
      if (databaseUrl === undefined) return;
      const corsOrigin = await vscode.window.showInputBox({
        prompt: "Allowed browser origin (leave blank to disable cross-origin browser access)",
        value: "http://localhost:5173",
        validateInput(value) {
          if (!value) return undefined;
          try {
            new URL(value);
            return undefined;
          } catch {
            return "Enter a valid origin URL or leave it blank.";
          }
        }
      });
      if (corsOrigin === undefined) return;
      envContents = buildEnvironmentFile(
        database,
        Number(portText),
        databaseUrl,
        corsOrigin,
        randomBytes(32).toString("base64url")
      );
    }

    const files = buildFullProjectFiles({
      architecture,
      database,
      language
    });
    if (envContents !== undefined) files.set(".env", envContents);
    const conflicts = await findConflicts(root, files.keys());
    if (conflicts.length > 0) {
      const choice = await vscode.window.showWarningMessage(
        `${conflicts.length} generated file(s) already exist. Overwrite them?`,
        { modal: true },
        "Overwrite",
        "Cancel"
      );
      if (choice !== "Overwrite") return;
    }

    const result = await writeProjectFiles(root, files, new Set(conflicts), true);
    void vscode.window.showInformationMessage(
      `Generated ${result.written} backend files. Run npm install, then npm run dev.`
    );
  } catch (error) {
    reportError("Backend generation failed.", error);
  }
}

function defaultDatabaseUrl(database: ProjectDatabase): string {
  if (database === "mongoose") return "mongodb://127.0.0.1:27017/nodejs_backend";
  if (database === "mysql2" || database === "typeorm-mysql") return "mysql://root:password@localhost:3306/nodejs_backend";
  return "postgresql://postgres:password@localhost:5432/nodejs_backend";
}

export async function selectProjectFolder(title: string): Promise<string | undefined> {
  const workspaceFolders = vscode.workspace.workspaceFolders ?? [];
  if (workspaceFolders.length === 1) return workspaceFolders[0].uri.fsPath;
  if (workspaceFolders.length > 1) {
    const selection = await vscode.window.showQuickPick(
      workspaceFolders.map(folder => ({
        label: folder.name,
        description: folder.uri.fsPath,
        value: folder.uri.fsPath
      })),
      { placeHolder: "Choose a workspace folder for Node.js Snippets & AI" }
    );
    return selection?.value;
  }

  const folders = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: "Select Project Folder",
    title
  });
  return folders?.[0]?.fsPath;
}

export async function pick<T extends string>(
  choices: Choice<T>[],
  placeHolder: string
): Promise<Choice<T> | undefined> {
  return vscode.window.showQuickPick(choices, { placeHolder });
}

export async function hasPackageJson(root: string): Promise<boolean> {
  try {
    await access(path.join(root, "package.json"));
    return true;
  } catch (error) {
    if (isMissingPathError(error)) return false;
    throw error;
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch (error) {
    if (isMissingPathError(error)) return false;
    throw error;
  }
}

export function reportError(context: string, error: unknown): void {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(context, error);
  void vscode.window.showErrorMessage(`${context} ${detail}`);
}

function isMissingPathError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR");
}
