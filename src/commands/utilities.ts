import * as vscode from "vscode";
import { readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { buildBackendUtilityFiles, ALL_BACKEND_UTILITIES, type BackendUtility } from "../generator/backend-utilities";
import { detectProject } from "../generator/detect-project";
import { findConflicts, writeProjectFiles } from "../generator/file-writer";
import { relativeImport } from "../generator/full-project";
import { patchExpressMiddleware, patchExpressSwagger } from "../generator/patch-server";
import { reportError, selectProjectFolder } from "./initialize";

export { ALL_BACKEND_UTILITIES };

const utilities: Array<vscode.QuickPickItem & { value: BackendUtility }> = [
  { label: "Swagger OpenAPI documentation", description: "Interactive Swagger UI and OpenAPI 3.0 JSDoc spec generator", value: "swagger" },
  { label: "Redis integration", description: "ioredis client and connection lifecycle helpers", value: "redis" },
  { label: "Redis Idempotency", description: "Prevent duplicate requests via Idempotency-Key and Redis locks", value: "redis-idempotency" },
  { label: "Redis Rate Limiter", description: "Sliding-window rate limiter middleware with custom headers", value: "redis-rate-limiter" },
  { label: "Redis Cache Helper", description: "getOrSet, cache-aside, and non-blocking pattern invalidation", value: "redis-cache" },
  { label: "File uploads (Multer)", description: "Multer disk uploads with size and MIME-type limits", value: "upload" },
  { label: "S3 File uploads (AWS)", description: "Direct S3 file upload utility using AWS SDK v3", value: "upload-s3" },
  { label: "Email sending", description: "SMTP mail service using Nodemailer", value: "email" },
  { label: "Structured logger", description: "Pino logger and HTTP request logging", value: "logger" },
  { label: "Slow-query logging", description: "Reusable timed database operation logger (includes Pino)", value: "slow-query" },
  { label: "Global error handling", description: "Standard AppError and Express error middleware", value: "error-handler" }
];

export async function runAddUtilities(target?: BackendUtility | "all" | BackendUtility[]): Promise<void> {
  const root = await selectProjectFolder("Select a Node.js project for backend utilities");
  if (!root) return;

  try {
    const detected = await detectProject(root);
    let selectedUtilities: BackendUtility[] = [];

    if (target === "all") {
      selectedUtilities = [...ALL_BACKEND_UTILITIES];
    } else if (typeof target === "string") {
      selectedUtilities = [target];
    } else if (Array.isArray(target) && target.length > 0) {
      selectedUtilities = target;
    } else {
      const choices: Array<vscode.QuickPickItem & { value: BackendUtility | "all" }> = [
        {
          label: "$(package) All Backend Utilities (11-in-1)",
          description: "Generate and configure all 11 utilities at once",
          value: "all"
        },
        ...utilities
      ];
      const selected = await vscode.window.showQuickPick(choices, {
        canPickMany: true,
        placeHolder: "Choose one or more backend utilities (or select All Backend Utilities)"
      });
      if (!selected?.length) return;

      if (selected.some(choice => choice.value === "all")) {
        selectedUtilities = [...ALL_BACKEND_UTILITIES];
      } else {
        selectedUtilities = selected.map(choice => choice.value as BackendUtility);
      }
    }

    const usesEsm = detected.language === "typescript" || detected.moduleSystem === "esm";
    const needsExpress = selectedUtilities.includes("logger") ||
      selectedUtilities.includes("error-handler") ||
      selectedUtilities.includes("swagger");

    const generated = buildBackendUtilityFiles(
      selectedUtilities,
      detected.language,
      detected.moduleSystem
    );
    const packagePath = path.join(root, "package.json");
    const packageContents = await readFile(packagePath, "utf8");
    const manifest = JSON.parse(packageContents) as Record<string, unknown>;
    const dependencies = asStringRecord(manifest.dependencies);
    const devDependencies = asStringRecord(manifest.devDependencies);
    for (const [name, version] of Object.entries(generated.dependencies)) {
      dependencies[name] = dependencies[name] || version;
    }
    for (const [name, version] of Object.entries(generated.devDependencies)) {
      devDependencies[name] = devDependencies[name] || version;
    }
    if (detected.language === "typescript" && selectedUtilities.includes("error-handler")) {
      devDependencies["@types/express"] = devDependencies["@types/express"] || "^4.17.21";
    }
    manifest.dependencies = dependencies;
    if (Object.keys(devDependencies).length > 0) manifest.devDependencies = devDependencies;
    generated.files.set("package.json", JSON.stringify(manifest, null, 2) + "\n");
    if (selectedUtilities.includes("upload")) {
      const gitignorePath = path.join(root, ".gitignore");
      let gitignore = "";
      try {
        gitignore = await readFile(gitignorePath, "utf8");
      } catch (error) {
        if (!isMissingFile(error)) throw error;
      }
      if (!gitignore.split(/\r?\n/).includes("uploads/")) {
        generated.files.set(".gitignore", gitignore + (gitignore && !gitignore.endsWith("\n") ? "\n" : "") + "uploads/\n");
      }
    }

    let serverPatch: { path: string; content: string } | undefined;
    let patchSkippedNote = "";
    if (detected.serverFile && needsExpress) {
      try {
        const source = await readFile(path.join(root, detected.serverFile), "utf8");
        let patched = source;
        if (selectedUtilities.includes("logger")) {
          const importPath = relativeImport(
            detected.serverFile,
            `src/config/logger.${detected.language === "typescript" ? "ts" : "js"}`
          );
          const result = patchExpressMiddleware(
            patched,
            usesEsm ? importPath + ".js" : importPath,
            "httpLogger",
            "first",
            usesEsm
          );
          patched = result.content;
        }
        if (selectedUtilities.includes("error-handler")) {
          const importPath = relativeImport(
            detected.serverFile,
            `src/middleware/Node-error-handler.${detected.language === "typescript" ? "ts" : "js"}`
          );
          const result = patchExpressMiddleware(
            patched,
            usesEsm ? importPath + ".js" : importPath,
            "nodeForgeErrorHandler",
            "error",
            usesEsm
          );
          patched = result.content;
        }
        if (selectedUtilities.includes("swagger")) {
          const importPath = relativeImport(
            detected.serverFile,
            `src/config/swagger.${detected.language === "typescript" ? "ts" : "js"}`
          );
          const result = patchExpressSwagger(
            patched,
            usesEsm && detected.language !== "typescript" ? importPath + ".js" : importPath,
            usesEsm
          );
          patched = result.content;
        }
        if (patched !== source) serverPatch = { path: detected.serverFile, content: patched };
      } catch (patchErr) {
        patchSkippedNote = " (Server file patching was skipped; please register middleware manually).";
      }
    } else if (needsExpress && !detected.serverFile) {
      patchSkippedNote = " (No Express server file found to auto-mount middleware; register manually in entrypoint).";
    }

    const conflicts = await findConflicts(root, generated.files.keys());
    const codeConflicts = conflicts.filter(f => f !== "package.json" && f !== ".gitignore");
    if (codeConflicts.length > 0) {
      const choice = await vscode.window.showWarningMessage(
        `${codeConflicts.length} utility file(s) already exist (${codeConflicts.slice(0, 3).join(", ")}${codeConflicts.length > 3 ? "..." : ""}). Overwrite them?`,
        { modal: true },
        "Add Utilities",
        "Cancel"
      );
      if (choice !== "Add Utilities") return;
    }

    await writeProjectFiles(root, generated.files, new Set(conflicts), true);
    if (serverPatch) {
      await writeFile(path.join(root, serverPatch.path), serverPatch.content, "utf8");
    }

    const install = [...Object.keys(generated.dependencies), ...Object.keys(generated.devDependencies)];
    const nextSteps = [
      install.length > 0 ? `Install dependencies with npm install (${install.join(", ")}).` : "",
      selectedUtilities.includes("redis") ? "Call connectRedis() during startup and closeRedis() during shutdown." : "",
      selectedUtilities.includes("email") ? "Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and EMAIL_FROM." : "",
      selectedUtilities.includes("upload") ? "Use upload.single(\"file\") on an upload route and validate file contents before processing." : "",
      selectedUtilities.includes("slow-query") ? "Wrap database operations with logSlowQuery(name, () => query())." : ""
    ].filter(Boolean);
    void vscode.window.showInformationMessage(
      `Added ${selectedUtilities.length} backend ${selectedUtilities.length === 1 ? "utility" : "utilities"}.${patchSkippedNote} ${nextSteps.join(" ")}`
    );
  } catch (error) {
    reportError("Could not add backend utilities.", error);
  }
}

function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const output: Record<string, string> = {};
  for (const [key, version] of Object.entries(value)) {
    if (typeof version === "string") output[key] = version;
  }
  return output;
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR");
}
