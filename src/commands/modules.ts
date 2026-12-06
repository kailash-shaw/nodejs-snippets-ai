import * as vscode from "vscode";
import { access, readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { detectProject } from "../generator/detect-project";
import { findConflicts, writeProjectFiles } from "../generator/file-writer";
import {
  buildAuthFiles,
  buildCrudModuleFiles,
  getLayout,
  type ProjectArchitecture,
  type ProjectDatabase,
  type ProjectLanguage,
  relativeImport
} from "../generator/full-project";
import { patchExpressServer } from "../generator/patch-server";
import { pick, reportError, selectProjectFolder } from "./initialize";

const databases: Array<vscode.QuickPickItem & { value: ProjectDatabase }> = [
  { label: "MongoDB (Mongoose)", value: "mongoose" },
  { label: "MySQL (mysql2)", value: "mysql2" },
  { label: "PostgreSQL (pg)", value: "pg" },
  { label: "PostgreSQL (TypeORM)", value: "typeorm" },
  { label: "MySQL (TypeORM + mysql2)", value: "typeorm-mysql" },
  { label: "PostgreSQL (Prisma)", value: "prisma" }
];

export async function runAddModule(): Promise<void> {
  const root = await selectProjectFolder("Select an existing Express project");
  if (!root) return;
  try {
    const detected = await detectProject(root);
    if (!detected.serverFile) {
      throw new Error("No Express app file containing `const app = express()` was found. No files were changed.");
    }
    const db = detected.database ?? (await pick(databases, "Choose the project's database driver"))?.value;
    if (!db) return;
    const options = {
      architecture: detected.architecture,
      database: db,
      language: detected.language,
      moduleSystem: detected.language === "typescript" ? "esm" : detected.moduleSystem
    };
    const moduleName = await vscode.window.showInputBox({
      prompt: "Name the API resource (this becomes a module name, not a folder prompt)",
      placeHolder: "product",
      validateInput(value) {
        return /^[a-zA-Z][a-zA-Z0-9 _-]{1,39}$/.test(value.trim())
          ? undefined
          : "Use 2-40 letters, numbers, spaces, underscores, or hyphens; start with a letter.";
      }
    });
    if (!moduleName) return;

    const layout = getLayout(options.architecture, options.language === "typescript" ? "ts" : "js");
    if (!await exists(path.join(root, layout.authMiddleware))) {
      throw new Error("JWT middleware was not found. Run Generate JWT Auth first; no files were changed.");
    }

    const generated = buildCrudModuleFiles(moduleName, options);
    await addDatabaseDependency(root, generated.files, db);
    const serverContents = await readFile(path.join(root, detected.serverFile), "utf8");
    const serverPatch = patchExpressServer(
      serverContents,
      routeImportPath(detected.serverFile, generated.routeFile, options.moduleSystem),
      generated.routeName,
      generated.mountPath,
      detected.language === "typescript"
    );
    const files = generated.files;

    let typeormPatch: { path: string; content: string } | undefined;
    if (isTypeormDatabase(db)) {
      const modelPath = [...files.keys()].find(file => file.endsWith(".entity.ts") || file.endsWith(".entity.js"));
      if (!modelPath) throw new Error("The generated TypeORM entity is missing.");
      const databasePath = `src/config/database.${options.language === "typescript" ? "ts" : "js"}`;
      const databaseContents = await readFile(path.join(root, databasePath), "utf8");
      typeormPatch = {
        path: databasePath,
        content: patchTypeormEntity(databaseContents, modelPath, moduleClassName(moduleName), options.moduleSystem)
      };
    }

    if (db === "prisma") {
      const schemaPath = "prisma/schema.prisma";
      const schema = await readFile(path.join(root, schemaPath), "utf8");
      files.set(schemaPath, addPrismaModel(schema, moduleClassName(moduleName)));
    }

    const conflicts = await findConflicts(root, files.keys());
    const summary = `Add the ${moduleName} CRUD module and patch ${detected.serverFile}` +
      (serverPatch.changed ? " to register its route?" : "?");
    const choice = await vscode.window.showWarningMessage(
      summary + (conflicts.length > 0 ? ` This overwrites ${conflicts.length} existing generated file(s).` : ""),
      { modal: true },
      "Add Module",
      "Cancel"
    );
    if (choice !== "Add Module") return;

    await writeProjectFiles(root, files, new Set(conflicts), true);
    if (typeormPatch) await writeFile(path.join(root, typeormPatch.path), typeormPatch.content, "utf8");
    if (serverPatch.changed) {
      await writeFile(path.join(root, detected.serverFile), serverPatch.content, "utf8");
    }
    void vscode.window.showInformationMessage(
      db === "prisma"
        ? `Added ${moduleName}. Run prisma generate and db push before using its route.`
        : `Added ${moduleName} CRUD routes at ${generated.mountPath}.`
    );
  } catch (error) {
    reportError("Could not add the CRUD module.", error);
  }
}

export async function runGenerateAuth(): Promise<void> {
  const root = await selectProjectFolder("Select a project to add JWT authentication");
  if (!root) return;
  try {
    const detected = await detectProject(root);
    if (!detected.serverFile) {
      throw new Error("No Express app file containing `const app = express()` was found. No files were changed.");
    }
    const db = detected.database ?? (await pick(databases, "Choose the project's database driver"))?.value;
    if (!db) return;
    const options = {
      architecture: detected.architecture,
      database: db,
      language: detected.language,
      moduleSystem: detected.language === "typescript" ? "esm" : detected.moduleSystem
    };
    const generated = buildAuthFiles(options);
    const serverContents = await readFile(path.join(root, detected.serverFile), "utf8");
    const serverPatch = patchExpressServer(
      serverContents,
      routeImportPath(detected.serverFile, generated.routeFile, options.moduleSystem),
      generated.routeName,
      generated.mountPath,
      detected.language === "typescript"
    );

    let typeormPatch: { path: string; content: string } | undefined;
    if (isTypeormDatabase(db)) {
      const modelPath = [...generated.files.keys()].find(file => file.endsWith("user.entity.ts") || file.endsWith("user.entity.js"));
      if (!modelPath) throw new Error("The generated TypeORM user entity is missing.");
      const databasePath = `src/config/database.${options.language === "typescript" ? "ts" : "js"}`;
      const databaseContents = await readFile(path.join(root, databasePath), "utf8");
      typeormPatch = {
        path: databasePath,
        content: patchTypeormEntity(databaseContents, modelPath, "User", options.moduleSystem)
      };
    }
    if (db === "prisma") {
      const schemaPath = "prisma/schema.prisma";
      const schema = await readFile(path.join(root, schemaPath), "utf8");
      generated.files.set(schemaPath, ensurePrismaUserModel(schema));
    }
    await addAuthDependencies(root, generated.files, options.language);
    await addDatabaseDependency(root, generated.files, db);

    const conflicts = await findConflicts(root, generated.files.keys());
    const choice = await vscode.window.showWarningMessage(
      `Add JWT auth routes at /api/auth and patch ${detected.serverFile}?` +
        (conflicts.length > 0 ? ` This overwrites ${conflicts.length} existing generated file(s).` : ""),
      { modal: true },
      "Add JWT Auth",
      "Cancel"
    );
    if (choice !== "Add JWT Auth") return;

    await writeProjectFiles(root, generated.files, new Set(conflicts), true);
    if (typeormPatch) await writeFile(path.join(root, typeormPatch.path), typeormPatch.content, "utf8");
    if (serverPatch.changed) {
      await writeFile(path.join(root, detected.serverFile), serverPatch.content, "utf8");
    }
    const nextStep = db === "prisma"
      ? " Run prisma generate and db push to apply the User model."
      : "";
    void vscode.window.showInformationMessage(
      `Added JWT register/login routes. Install dependencies and configure JWT_SECRET.${nextStep}`
    );
  } catch (error) {
    reportError("Could not generate JWT authentication.", error);
  }
}

function routeImportPath(serverPath: string, routePath: string, moduleSystem: "commonjs" | "esm"): string {
  const importPath = relativeImport(serverPath, routePath);
  return moduleSystem === "esm" ? `${importPath}.js` : importPath;
}

function isTypeormDatabase(database: ProjectDatabase): boolean {
  return database === "typeorm" || database === "typeorm-mysql";
}

function patchTypeormEntity(
  source: string,
  modelPath: string,
  className: string,
  moduleSystem: "commonjs" | "esm"
): string {
  const configPath = "src/config/database.ts";
  const importPath = relativeImport(configPath, modelPath);
  const entityImport = moduleSystem === "esm"
    ? `import { ${className} } from "${importPath}.js";`
    : `const { ${className} } = require("${importPath}");`;
  let patched = source;
  if (!patched.includes(entityImport)) {
    const dataSource = patched.indexOf("const database = new DataSource");
    if (dataSource < 0) {
      throw new Error("Could not safely update the TypeORM DataSource; no files were changed.");
    }
    patched = patched.slice(0, dataSource) + entityImport + "\n" + patched.slice(dataSource);
  }
  const entities = /entities\s*:\s*\[([^\]]*)\]/.exec(patched);
  if (!entities) throw new Error("Could not safely find the TypeORM entities list; no files were changed.");
  if (!entities[1].split(",").map(value => value.trim()).includes(className)) {
    patched = patched.replace(entities[0], `entities: [${entities[1].trim()}, ${className}]`);
  }
  return patched;
}

function addPrismaModel(schema: string, modelName: string): string {
  if (new RegExp(`\\bmodel\\s+${escapeRegExp(modelName)}\\s*\\{`).test(schema)) {
    throw new Error(`Prisma model ${modelName} already exists. No files were changed.`);
  }
  if (!/datasource\s+\w+\s*\{/.test(schema) || !/generator\s+\w+\s*\{/.test(schema)) {
    throw new Error("The Prisma schema is missing a generator or datasource block; no files were changed.");
  }
  const tableName = modelName.charAt(0).toLowerCase() + modelName.slice(1) + "s";
  return schema.trimEnd() + `\n\nmodel ${modelName} {
  id          String   @id @default(uuid()) @db.Uuid
  name        String   @db.VarChar(120)
  description String   @default("")
  status      String   @default("active")
  ownerId     String   @db.Uuid @map("owner_id")
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")
  @@index([ownerId])
  @@map("${tableName}")
}\n`;
}

function ensurePrismaUserModel(schema: string): string {
  const match = /model\s+User\s*\{([\s\S]*?)\}/.exec(schema);
  if (match) {
    const missing = ["email", "passwordHash", "role"].filter(field =>
      !new RegExp(`\\b${field}\\s+`).test(match[1])
    );
    if (missing.length > 0) {
      throw new Error(`The existing Prisma User model is missing ${missing.join(", ")}. Update its schema manually before adding JWT auth.`);
    }
    return schema;
  }
  if (!/datasource\s+\w+\s*\{/.test(schema) || !/generator\s+\w+\s*\{/.test(schema)) {
    throw new Error("The Prisma schema is missing a generator or datasource block.");
  }
  return schema.trimEnd() + `

model User {
  id           String   @id @default(uuid()) @db.Uuid
  email        String   @unique
  passwordHash String   @map("password_hash")
  role         String   @default("user")
  createdAt    DateTime @default(now()) @map("created_at")
  @@map("users")
}
`;
}

async function addAuthDependencies(
  root: string,
  files: Map<string, string>,
  language: ProjectLanguage
): Promise<void> {
  const packagePath = path.join(root, "package.json");
  const packageContents = files.get("package.json") ?? await readFile(packagePath, "utf8");
  const manifest = JSON.parse(packageContents) as Record<string, unknown>;
  const dependencies = asStringRecord(manifest.dependencies);
  dependencies.bcryptjs = dependencies.bcryptjs || "^2.4.3";
  dependencies.jsonwebtoken = dependencies.jsonwebtoken || "^9.0.2";
  dependencies["express-rate-limit"] = dependencies["express-rate-limit"] || "^7.5.0";
  dependencies.helmet = dependencies.helmet || "^8.1.0";
  dependencies.cors = dependencies.cors || "^2.8.5";
  manifest.dependencies = dependencies;
  if (language === "typescript") {
    const devDependencies = asStringRecord(manifest.devDependencies);
    devDependencies["@types/jsonwebtoken"] = devDependencies["@types/jsonwebtoken"] || "^9.0.9";
    devDependencies["@types/cors"] = devDependencies["@types/cors"] || "^2.8.17";
    manifest.devDependencies = devDependencies;
  }
  files.set("package.json", JSON.stringify(manifest, null, 2) + "\n");
}

async function addDatabaseDependency(
  root: string,
  files: Map<string, string>,
  database: ProjectDatabase
): Promise<void> {
  const packagePath = path.join(root, "package.json");
  const packageContents = files.get("package.json") ?? await readFile(packagePath, "utf8");
  const manifest = JSON.parse(packageContents) as Record<string, unknown>;
  const dependencies = asStringRecord(manifest.dependencies);
  const devDependencies = asStringRecord(manifest.devDependencies);
  if (database === "mongoose") dependencies.mongoose = dependencies.mongoose || "^8.13.2";
  if (database === "mysql2") dependencies.mysql2 = dependencies.mysql2 || "^3.14.0";
  if (database === "pg") dependencies.pg = dependencies.pg || "^8.14.1";
  if (isTypeormDatabase(database)) {
    dependencies.typeorm = dependencies.typeorm || "^0.3.22";
    if (database === "typeorm-mysql") dependencies.mysql2 = dependencies.mysql2 || "^3.14.0";
    else dependencies.pg = dependencies.pg || "^8.14.1";
    dependencies["reflect-metadata"] = dependencies["reflect-metadata"] || "^0.2.2";
  }
  if (database === "prisma") {
    dependencies["@prisma/client"] = dependencies["@prisma/client"] || "^6.6.0";
    devDependencies.prisma = devDependencies.prisma || "^6.6.0";
    manifest.devDependencies = devDependencies;
    const scripts = asStringRecord(manifest.scripts);
    scripts["db:generate"] = scripts["db:generate"] || "prisma generate";
    scripts["db:push"] = scripts["db:push"] || "prisma db push";
    manifest.scripts = scripts;
  }
  manifest.dependencies = dependencies;
  files.set("package.json", JSON.stringify(manifest, null, 2) + "\n");
}

function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const output: Record<string, string> = {};
  for (const [key, version] of Object.entries(value)) {
    if (typeof version === "string") output[key] = version;
  }
  return output;
}

function moduleClassName(name: string): string {
  return name.trim().replace(/[-_\s]+(.)?/g, (_match, next: string | undefined) => next ? next.toUpperCase() : "")
    .replace(/^./, first => first.toUpperCase());
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error &&
        (error.code === "ENOENT" || error.code === "ENOTDIR")) return false;
    throw error;
  }
}
