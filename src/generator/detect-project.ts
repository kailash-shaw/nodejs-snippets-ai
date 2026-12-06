import { access, readFile } from "node:fs/promises";
import * as path from "node:path";
import type { ProjectArchitecture, ProjectDatabase, ProjectLanguage } from "./full-project";

export interface DetectedProject {
  architecture: ProjectArchitecture;
  database: ProjectDatabase | undefined;
  databases: ProjectDatabase[];
  language: ProjectLanguage;
  moduleSystem: "commonjs" | "esm";
  packageJson: Record<string, unknown>;
  serverFile: string | undefined;
}

export async function detectProject(root: string): Promise<DetectedProject> {
  const packagePath = path.join(root, "package.json");
  let packageJson: Record<string, unknown>;
  try {
    packageJson = JSON.parse(await readFile(packagePath, "utf8")) as Record<string, unknown>;
  } catch (error) {
    if (isMissing(error)) {
      throw new Error("No package.json was found in the selected folder.");
    }
    if (error instanceof SyntaxError) {
      throw new Error("The selected project's package.json is not valid JSON.");
    }
    throw error;
  }

  const dependencies = {
    ...asStringRecord(packageJson.dependencies),
    ...asStringRecord(packageJson.devDependencies),
    ...asStringRecord(packageJson.optionalDependencies)
  };
  const databases = detectDatabases(dependencies);
  const database = databases.length === 1 ? databases[0] : undefined;
  const architecture = await detectArchitecture(root);
  const typescriptFiles = [
    "src/server.ts", "src/app.ts", "src/index.ts",
    "server.ts", "app.ts", "index.ts"
  ];
  const hasTypescriptSource = (await Promise.all(
    typescriptFiles.map(file => exists(path.join(root, file)))
  )).some(Boolean);
  const language = Boolean(dependencies.typescript) ||
    await exists(path.join(root, "tsconfig.json")) ||
    hasTypescriptSource
    ? "typescript"
    : "javascript";
  const serverFile = await detectServerFile(root);
  const serverContents = serverFile
    ? await readFile(path.join(root, serverFile), "utf8")
    : "";
  const moduleSystem = packageJson.type === "module" || /^\s*import\s/m.test(serverContents)
    ? "esm"
    : "commonjs";
  return { architecture, database, databases, language, moduleSystem, packageJson, serverFile };
}

function detectDatabases(dependencies: Record<string, string>): ProjectDatabase[] {
  const databases: ProjectDatabase[] = [];
  if (dependencies.mongoose) databases.push("mongoose");
  if (dependencies.typeorm) {
    if (dependencies.pg) databases.push("typeorm");
    if (dependencies.mysql2) databases.push("typeorm-mysql");
    if (!dependencies.pg && !dependencies.mysql2) databases.push("typeorm");
  } else {
    if (dependencies.mysql2) databases.push("mysql2");
    if (dependencies.pg) databases.push("pg");
  }
  if (dependencies.prisma || dependencies["@prisma/client"]) databases.push("prisma");
  return databases;
}

async function detectArchitecture(root: string): Promise<ProjectArchitecture> {
  if (await exists(path.join(root, "src", "features"))) return "feature";
  if (await exists(path.join(root, "src", "modules"))) return "layered";
  if (await exists(path.join(root, "src", "controllers"))) return "mvc";
  return "mvc";
}

async function detectServerFile(root: string): Promise<string | undefined> {
  const candidates = [
    "src/app.ts", "src/app.js", "app.ts", "app.js",
    "src/server.ts", "src/server.js", "server.ts", "server.js",
    "src/index.ts", "src/index.js", "index.ts", "index.js"
  ];
  for (const candidate of candidates) {
    if (await exists(path.join(root, candidate))) {
      const contents = await readFile(path.join(root, candidate), "utf8");
      if (
        /\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\(/.test(contents) ||
        /\bexpress\s*\(\)/.test(contents) ||
        /\bcreateApp\s*\(/.test(contents)
      ) {
        return candidate;
      }
    }
  }
  return undefined;
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record: Record<string, string> = {};
  for (const [key, version] of Object.entries(value)) {
    if (typeof version === "string") record[key] = version;
  }
  return record;
}

function isMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR");
}
