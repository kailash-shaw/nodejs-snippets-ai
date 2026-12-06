import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { Script } from "node:vm";
import { after, describe, it } from "node:test";
import * as ts from "typescript";
import { findConflicts, writeProjectFiles } from "../generator/file-writer";
import { buildProjectFiles, type Architecture, type Orm } from "../generator/project";
import { detectProject } from "../generator/detect-project";
import { buildBackendUtilityFiles } from "../generator/backend-utilities";
import {
  buildCrudModuleFiles,
  buildFullProjectFiles,
  type ProjectArchitecture,
  type ProjectDatabase,
  type ProjectLanguage
} from "../generator/full-project";
import { patchExpressMiddleware, patchExpressServer } from "../generator/patch-server";

const tempDirectories: string[] = [];

after(async () => {
  await Promise.all(tempDirectories.map(directory =>
    rm(directory, { recursive: true, force: true })
  ));
});

describe("buildProjectFiles", () => {
  const architectures: Architecture[] = ["mvc", "feature-mvc"];
  const orms: Orm[] = ["typeorm", "typeorm-mysql", "prisma", "mongoose"];

  for (const architecture of architectures) {
    for (const orm of orms) {
      it(`creates ${architecture} files for ${orm}`, () => {
        const files = buildProjectFiles(architecture, orm);
        assert.ok(files.has("package.json"));
        assert.ok(files.has("src/server.ts"));
        assert.ok(files.has("src/config/database.ts"));
        assert.ok(files.has("src/routes/health.routes.ts") === (architecture === "mvc"));
        assert.ok(files.has("src/features/health/health.routes.ts") === (architecture === "feature-mvc"));

        const manifest = JSON.parse(files.get("package.json") ?? "{}") as {
          dependencies: Record<string, string>;
        };
        assert.ok(manifest.dependencies[orm === "typeorm" || orm === "typeorm-mysql"
          ? "typeorm"
          : orm === "prisma" ? "@prisma/client" : "mongoose"]);
        if (orm === "typeorm-mysql") assert.ok(manifest.dependencies.mysql2);
        assert.ok([...files.keys()].some(file => file.endsWith(
          orm === "prisma" ? "schema.prisma" : orm === "typeorm" || orm === "typeorm-mysql" ? "item.entity.ts" : "item.model.ts"
        )));
        if (orm === "typeorm-mysql") {
          assert.match(files.get("src/config/database.ts") ?? "", /type: "mysql"/);
          assert.match(files.get(".env.example") ?? "", /mysql:\/\//);
          const entity = [...files.entries()].find(([file]) => file.endsWith("item.entity.ts"))?.[1] ?? "";
          assert.match(entity, /type: "char"/);
        }
      });
    }
  }
});

describe("project file conflicts", () => {
  it("preserves existing files when overwrite is declined", async () => {
    const root = await createTempDirectory();
    const existing = path.join(root, "README.md");
    await writeFile(existing, "keep me", "utf8");
    const files = new Map([
      ["README.md", "replace me"],
      ["src/new.ts", "new file"]
    ]);

    const conflicts = await findConflicts(root, files.keys());
    assert.deepEqual(conflicts, ["README.md"]);
    const result = await writeProjectFiles(root, files, new Set(conflicts), false);

    assert.equal(result.written, 1);
    assert.equal(result.skipped, 1);
    assert.equal(await readFile(existing, "utf8"), "keep me");
    assert.equal(await readFile(path.join(root, "src", "new.ts"), "utf8"), "new file");
  });

  it("replaces existing files only when overwrite is enabled", async () => {
    const root = await createTempDirectory();
    const existing = path.join(root, "README.md");
    await writeFile(existing, "old", "utf8");
    const files = new Map([["README.md", "new"]]);
    const conflicts = await findConflicts(root, files.keys());

    await writeProjectFiles(root, files, new Set(conflicts), true);

    assert.equal(await readFile(existing, "utf8"), "new");
  });
});

describe("full backend templates", () => {
  const architectures: ProjectArchitecture[] = ["mvc", "feature", "layered"];
  const databases: ProjectDatabase[] = ["mongoose", "mysql2", "pg", "typeorm", "typeorm-mysql", "prisma"];
  const languages: ProjectLanguage[] = ["javascript", "typescript"];

  for (const architecture of architectures) {
    for (const database of databases) {
      for (const language of languages) {
        it(`generates valid ${language} ${architecture} files for ${database}`, () => {
          const files = buildFullProjectFiles({ architecture, database, language });
          const extension = language === "typescript" ? "ts" : "js";
          assert.ok(files.has(`src/server.${extension}`));
          assert.ok([...files.keys()].some(file => file.endsWith("items.routes." + extension)));
          assert.ok([...files.keys()].some(file => file.endsWith("auth.routes." + extension)));
          assert.match(files.get("package.json") ?? "", /bcryptjs/);
          assert.match(files.get("package.json") ?? "", /jsonwebtoken/);
          assert.match(files.get([...files.keys()].find(file => file.endsWith("items.routes." + extension))!) ?? "", /requireAuth/);
          for (const [file, contents] of files) {
            if (file.endsWith(".ts")) {
              const result = ts.transpileModule(contents, {
                compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
                fileName: file,
                reportDiagnostics: true
              });
              assert.deepEqual(result.diagnostics?.filter(diagnostic =>
                diagnostic.category === ts.DiagnosticCategory.Error
              ), [], file);
            } else if (file.endsWith(".js")) {
              assert.doesNotThrow(() => new Script(contents, { filename: file }), file);
            }
          }
          if (language === "typescript") {
            const controller = [...files.entries()].find(([file]) => file.endsWith("items.controller.ts"))?.[1] ?? "";
            assert.match(controller, /import type \{ Request, Response, NextFunction \}/);
            assert.match(controller, /req: Request/);
            assert.match(controller, /export \{ list, getById, create, update, remove \}/);
            assert.doesNotMatch([...files.values()].join("\n"), /require\(|module\.exports/);
            assert.match(files.get("src/app.ts") ?? "", /import itemRoutes from/);
          }
        });
      }
    }
  }

  it("generates MySQL TypeORM configuration and schema", () => {
    const files = buildFullProjectFiles({
      architecture: "mvc",
      database: "typeorm-mysql",
      language: "javascript"
    });
    const manifest = JSON.parse(files.get("package.json") ?? "{}") as {
      dependencies: Record<string, string>;
    };
    assert.ok(manifest.dependencies.typeorm);
    assert.ok(manifest.dependencies.mysql2);
    assert.equal(manifest.dependencies.pg, undefined);
    assert.match(files.get(".env.example") ?? "", /mysql:\/\//);
    assert.match(files.get("src/config/database.js") ?? "", /type: "mysql"/);
    assert.match(files.get("src/migrations/InitialSchema.js") ?? "", /char\(36\)/);
    assert.doesNotMatch(files.get("src/migrations/InitialSchema.js") ?? "", /gen_random_uuid|timestamptz/);

    const module = buildCrudModuleFiles("product", {
      architecture: "mvc",
      database: "typeorm-mysql",
      language: "javascript"
    });
    assert.match([...module.files.values()].join("\n"), /(?:product|item)\.name LIKE :search/);
    assert.match([...module.files.values()].join("\n"), /char\(36\)/i);
  });

  it("creates a named CRUD module in the selected architecture", () => {
    const generated = buildCrudModuleFiles("product", {
      architecture: "feature",
      database: "pg",
      language: "typescript"
    });
    assert.equal(generated.mountPath, "/api/products");
    assert.ok([...generated.files.keys()].some(file => file.includes("features/products/products.routes.ts")));
    assert.match([...generated.files.values()].join("\n"), /CREATE TABLE IF NOT EXISTS products/);
    assert.match([...generated.files.values()].join("\n"), /import type \{ Request, Response, NextFunction \}/);
    assert.doesNotMatch([...generated.files.values()].join("\n"), /require\(|module\.exports/);
  });

  it("adds a MySQL schema initializer to TypeScript CRUD modules", () => {
    const generated = buildCrudModuleFiles("product", {
      architecture: "mvc",
      database: "mysql2",
      language: "typescript",
      moduleSystem: "esm"
    });
    const repository = [...generated.files.entries()].find(([file]) =>
      file.endsWith("products.repository.ts")
    )?.[1] ?? "";
    assert.match(repository, /CREATE TABLE IF NOT EXISTS products/);
    assert.match(repository, /async function query\(sql: string, params: unknown\[\]\)/);
    assert.match(repository, /async function listItems\(filters, auth\) \{\s+await ensureModuleTable\(\);/);
    for (const [file, contents] of generated.files) {
      const result = ts.transpileModule(contents, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        fileName: file,
        reportDiagnostics: true
      });
      assert.deepEqual(result.diagnostics?.filter(diagnostic =>
        diagnostic.category === ts.DiagnosticCategory.Error
      ), [], file);
    }

    const authRepository = [...buildFullProjectFiles({
      architecture: "mvc",
      database: "mysql2",
      language: "typescript"
    }).entries()].find(([file]) => file.endsWith("auth.repository.ts"))?.[1] ?? "";
    assert.match(authRepository, /WHERE email = \?/);
    assert.match(authRepository, /VALUES \(\?, \?, \?, 'user'\)/);
    assert.doesNotMatch(authRepository, /RETURNING id|WHERE email = \$1/);
  });

  it("emits ESM imports for modules added to module-based projects", () => {
    const generated = buildCrudModuleFiles("product", {
      architecture: "mvc",
      database: "pg",
      language: "javascript",
      moduleSystem: "esm"
    });
    const contents = [...generated.files.values()].join("\n");
    assert.match(contents, /import \{ database \} from/);
    assert.match(contents, /import \* as products from "\.\.\/repositories\/products\.repository\.js"/);
    assert.match(contents, /export \{ listItems/);
    assert.doesNotMatch(contents, /module\.exports|require\(/);
  });
});

describe("backend utility templates", () => {
  it("generates TypeScript utilities and required dependencies without duplicate logger files", () => {
    const generated = buildBackendUtilityFiles(
      ["redis", "email", "upload", "logger", "slow-query", "error-handler"],
      "typescript",
      "commonjs"
    );
    assert.ok(generated.files.has("src/config/redis.ts"));
    assert.ok(generated.files.has("src/services/email.service.ts"));
    assert.ok(generated.files.has("src/middleware/upload.ts"));
    assert.ok(generated.files.has("src/config/logger.ts"));
    assert.ok(generated.files.has("src/utils/slow-query.ts"));
    assert.ok(generated.files.has("src/middleware/Node-error-handler.ts"));
    assert.equal([...generated.files.keys()].filter(file => file.endsWith("logger.ts")).length, 1);
    assert.ok(generated.dependencies.ioredis);
    assert.ok(generated.dependencies.nodemailer);
    assert.ok(generated.dependencies.multer);
    assert.ok(generated.dependencies.pino);
    assert.ok(generated.dependencies["pino-http"]);
    assert.ok(generated.devDependencies["@types/multer"]);

    for (const [file, contents] of generated.files) {
      const result = ts.transpileModule(contents, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        fileName: file,
        reportDiagnostics: true
      });
      assert.deepEqual(result.diagnostics?.filter(diagnostic =>
        diagnostic.category === ts.DiagnosticCategory.Error
      ), [], file);
    }
  });

  it("generates JavaScript CommonJS utilities with bounded upload configuration", () => {
    const generated = buildBackendUtilityFiles(
      ["upload", "error-handler"],
      "javascript",
      "commonjs"
    );
    const upload = generated.files.get("src/middleware/upload.js") ?? "";
    assert.match(upload, /fileSize: 5 \* 1024 \* 1024/);
    assert.match(upload, /callback\(null, true\)/);
    assert.match(upload, /randomUUID\(\)/);
    for (const [file, contents] of generated.files) {
      assert.doesNotThrow(() => new Script(contents, { filename: file }), file);
    }
  });

  it("uses explicit ESM imports for ESM projects and validates slow-query thresholds", () => {
    const generated = buildBackendUtilityFiles(["email", "slow-query"], "javascript", "esm");
    const email = generated.files.get("src/services/email.service.js") ?? "";
    const slowQuery = generated.files.get("src/utils/slow-query.js") ?? "";
    assert.match(email, /^import nodemailer from "nodemailer"/);
    assert.match(slowQuery, /import \{ logger \} from "\.\.\/config\/logger\.js"/);
    assert.match(slowQuery, /SLOW_QUERY_THRESHOLD_MS must be a positive number/);
    assert.doesNotMatch([...generated.files.values()].join("\n"), /require\(|module\.exports/);
  });
});

describe("extension command manifest", () => {
  it("has unique contributed and registered command IDs and an npm build script", async () => {
    const root = path.resolve(__dirname, "..", "..");
    const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as {
      contributes: { commands: Array<{ command: string }> };
      activationEvents: string[];
      scripts: Record<string, string>;
    };
    const contributed = manifest.contributes.commands.map(command => command.command);
    assert.equal(new Set(contributed).size, contributed.length, "contributed command IDs must be unique");
    const extensionSource = await readFile(path.join(root, "src", "extension.ts"), "utf8");
    const registered = [...extensionSource.matchAll(/registerCommand\("([^"]+)"/g)]
      .map(match => match[1]);
    assert.equal(new Set(registered).size, registered.length, "registered command IDs must be unique");
    assert.deepEqual(new Set(registered), new Set(contributed));
    const activated = manifest.activationEvents.map(event => event.replace(/^onCommand:/, ""));
    assert.equal(new Set(activated).size, activated.length, "command activation IDs must be unique");
    assert.deepEqual(new Set(activated), new Set(contributed));
    assert.equal(manifest.scripts.build, "npm run compile");
  });
});

describe("project detection and server patching", () => {
  it("detects TypeScript, feature layout, and mysql2", async () => {
    const root = await createTempDirectory();
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      dependencies: { express: "^4.0.0", mysql2: "^3.0.0" }
    }), "utf8");
    await writeFile(path.join(root, "tsconfig.json"), "{}", "utf8");
    await mkdir(path.join(root, "src", "features"), { recursive: true });
    await writeFile(path.join(root, "src", "features", "keep.txt"), "x", "utf8");
    await writeFile(path.join(root, "src", "app.ts"), "const app = express();\napp.listen(3000);\n", "utf8");

    const detected = await detectProject(root);
    assert.equal(detected.language, "typescript");
    assert.equal(detected.architecture, "feature");
    assert.equal(detected.database, "mysql2");
    assert.equal(detected.serverFile, "src/app.ts");
    assert.equal(detected.moduleSystem, "commonjs");
  });

  it("detects MySQL TypeORM when both dependencies are installed", async () => {
    const root = await createTempDirectory();
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      dependencies: { express: "^4.0.0", typeorm: "^0.3.0", mysql2: "^3.0.0" }
    }), "utf8");

    const detected = await detectProject(root);
    assert.equal(detected.database, "typeorm-mysql");
  });

  it("patches an Express app idempotently and rejects unknown patterns", () => {
    const source = 'const express = require("express");\nconst app = express();\napp.listen(3000);\n';
    const patched = patchExpressServer(source, "./routes/products.routes", "productsRoutes", "/api/products");
    assert.equal(patched.changed, true);
    assert.match(patched.content, /app\.use\("\/api\/products", productsRoutes\)/);
    assert.equal(
      patchExpressServer(patched.content, "./routes/products.routes", "productsRoutes", "/api/products").changed,
      false
    );
    assert.throws(() => patchExpressServer("export const server = createServer();", "./routes/x", "xRoutes", "/api/x"));
  });

  it("adds ESM route imports and mounts after app middleware", () => {
    const source = [
      'import express from "express";',
      'const app = express();',
      "app.use(express.json());",
      "app.use(errorHandler);",
      "app.listen(3000);"
    ].join("\n");
    const patched = patchExpressServer(source, "./routes/products.routes.js", "productsRoutes", "/api/products");
    assert.match(patched.content, /import productsRoutes from "\.\/routes\/products\.routes\.js";/);
    assert.ok(patched.content.indexOf("app.use(express.json())") < patched.content.indexOf("app.use(\"/api/products\""));
    assert.ok(patched.content.indexOf("app.use(\"/api/products\"") < patched.content.indexOf("app.use(errorHandler)"));
  });

  it("adds request logging first and global error handling last without duplicate middleware", () => {
    const source = [
      'const express = require("express");',
      "const app = express();",
      "app.use(express.json());",
      "app.listen(3000);"
    ].join("\n");
    const withLogger = patchExpressMiddleware(source, "./config/logger", "httpLogger", "first");
    assert.ok(withLogger.content.indexOf("app.use(httpLogger)") < withLogger.content.indexOf("app.use(express.json())"));
    const withErrors = patchExpressMiddleware(
      withLogger.content,
      "./middleware/Node-error-handler",
      "nodeForgeErrorHandler",
      "error"
    );
    assert.ok(withErrors.content.indexOf("app.use(express.json())") < withErrors.content.indexOf("app.use(nodeForgeErrorHandler)"));
    assert.ok(withErrors.content.indexOf("app.use(nodeForgeErrorHandler)") < withErrors.content.indexOf("app.listen"));
    assert.equal(
      patchExpressMiddleware(withErrors.content, "./config/logger", "httpLogger", "first").changed,
      false
    );

    const withExistingHandler = [
      'const express = require("express");',
      "const app = express();",
      "app.use(express.json());",
      "app.use((error, req, res, next) => next(error));",
      "app.listen(3000);"
    ].join("\n");
    const layered = patchExpressMiddleware(
      withExistingHandler,
      "./middleware/Node-error-handler",
      "nodeForgeErrorHandler",
      "error"
    );
    assert.ok(layered.content.indexOf("app.use(nodeForgeErrorHandler)") < layered.content.indexOf("app.use((error"));
  });
});

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "Node-test-"));
  tempDirectories.push(directory);
  return directory;
}
