import * as vscode from "vscode";
import { readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { detectProject } from "../generator/detect-project";
import { findConflicts, writeProjectFiles } from "../generator/file-writer";
import {
  generateComponent,
  detectProjectOrm,
  generateSwaggerConfig,
  findExistingControllers,
  patchExpressMiddleware,
  patchExpressSwagger,
  type ComponentType,
  type ControllerStyle,
  type SupportedOrm
} from "../generator/component-generator";
import { patchExpressServer } from "../generator/patch-server";
import { pick, reportError, selectProjectFolder } from "./initialize";

interface ComponentOption extends vscode.QuickPickItem {
  value: ComponentType;
}

const componentOptions: ComponentOption[] = [
  {
    label: "🚀 Full CRUD Resource",
    description: "Generate Controller, Model, Route, and Middleware",
    detail: "Creates complete end-to-end API resource and auto-registers route",
    value: "resource"
  },
  {
    label: "🎮 Controller",
    description: "Express async controller (CRUD with pagination or Flat)",
    detail: "Supports rich pagination metadata, selective ORM, Swagger JSDoc, and input validation",
    value: "controller"
  },
  {
    label: "🗄️ Model",
    description: "Database model schema",
    detail: "Auto-detects project ORM/ODM (Mongoose, Prisma, TypeORM, Sequelize)",
    value: "model"
  },
  {
    label: "🛣️ Route",
    description: "Express Router with controller mapping or standalone",
    detail: "REST endpoints mapped to existing controller or standalone router",
    value: "route"
  },
  {
    label: "🛡️ Middleware",
    description: "Express middleware function",
    detail: "Typed request/response processor with next() handler",
    value: "middleware"
  }
];

const ormOptions: Array<vscode.QuickPickItem & { value: SupportedOrm }> = [
  { label: "MongoDB (Mongoose ODM)", detail: "Schema, Document interfaces, virtuals, and indexes", value: "mongoose" },
  { label: "Prisma ORM", detail: "Prisma schema model with relations and cascade rules", value: "prisma" },
  { label: "TypeORM", detail: "Decorated Entity class with columns and relationships", value: "typeorm" },
  { label: "Sequelize ORM", detail: "Sequelize Model class with initModel and associate hooks", value: "sequelize" }
];

export async function runGenerateComponent(presetType?: ComponentType): Promise<void> {
  const root = await selectProjectFolder("Select project folder for generation");
  if (!root) return;

  try {
    const detected = await detectProject(root);
    const chosenComponent = presetType
      ? componentOptions.find(o => o.value === presetType)
      : await pick(componentOptions, "Select component type to generate");
    if (!chosenComponent) return;

    const componentType = chosenComponent.value;

    const rawName = await vscode.window.showInputBox({
      prompt: `Enter name for the ${componentType} (e.g. product, user, order, audit-log)`,
      placeHolder: "product",
      validateInput(val) {
        return /^[a-zA-Z][a-zA-Z0-9 _-]{1,39}$/.test(val.trim())
          ? undefined
          : "Name must be 2-40 letters, numbers, hyphens, or underscores, starting with a letter.";
      }
    });
    if (!rawName) return;

    // Auto-detect ORM/ODM from dependencies to prevent redundant user selection
    const deps: Record<string, string> = {
      ...(detected.packageJson.dependencies as Record<string, string> || {}),
      ...(detected.packageJson.devDependencies as Record<string, string> || {})
    };
    const detectedOrm = detectProjectOrm(deps, detected.database);

    let selectedOrm: SupportedOrm = detectedOrm || "mongoose";
    if ((componentType === "model" || componentType === "resource") && !detectedOrm) {
      const chosenOrm = await pick(ormOptions, `Select ORM/ODM for the ${rawName} model`);
      if (chosenOrm) {
        selectedOrm = chosenOrm.value;
      }
    }

    // Controller Style: Flat or CRUD with rich pagination
    let controllerStyle: ControllerStyle = "crud";
    if (componentType === "controller" || componentType === "resource") {
      const stylePick = await vscode.window.showQuickPick(
        [
          {
            label: "📦 Full CRUD Controller",
            description: "List (with rich pagination), getById, create, update, delete",
            value: "crud" as ControllerStyle
          },
          {
            label: "📄 Flat Controller",
            description: "Clean custom action handlers (get and process)",
            value: "flat" as ControllerStyle
          }
        ],
        { placeHolder: `Select style for ${rawName} controller` }
      );
      if (stylePick) {
        controllerStyle = stylePick.value;
      }
    }

    // Route Controller Mapping
    let controllerRelativePath: string | null | undefined = undefined;
    if (componentType === "route") {
      const existingControllers = await findExistingControllers(root);
      const mappingOptions: Array<vscode.QuickPickItem & { action: "new" | "existing" | "standalone"; path?: string }> = [
        {
          label: `➕ Map to new matching controller (${rawName}.controller)`,
          description: `Import from ../controllers/${rawName}.controller`,
          action: "new"
        }
      ];

      for (const ctrl of existingControllers) {
        mappingOptions.push({
          label: `🎮 Map to existing: ${ctrl}`,
          description: "Bind routes to existing controller actions",
          action: "existing",
          path: ctrl
        });
      }

      mappingOptions.push({
        label: "📄 Standalone Router (no controller mapping)",
        description: "Inline request/response handler stubs without external controller",
        action: "standalone"
      });

      const selectedMapping = await vscode.window.showQuickPick(mappingOptions, {
        placeHolder: `Map ${rawName} route to a controller or generate standalone?`
      });

      if (selectedMapping) {
        if (selectedMapping.action === "standalone") {
          controllerRelativePath = null;
        } else if (selectedMapping.action === "existing" && selectedMapping.path) {
          const isTs = detected.language === "typescript";
          const isEsm = isTs || detected.moduleSystem === "esm";
          const routeDir = path.join(root, "src", "routes");
          const targetFull = path.join(root, selectedMapping.path);
          let rel = path.relative(routeDir, targetFull).replace(/\\/g, "/");
          rel = rel.replace(/\.[jt]s$/, "");
          if (!rel.startsWith(".")) rel = `./${rel}`;
          if (isEsm && !isTs) rel = `${rel}.js`;
          controllerRelativePath = rel;
        }
      }
    }

    // Optional Swagger Docs and Input Validation
    let includeSwagger = false;
    let includeValidation = false;
    if (componentType === "controller" || componentType === "resource" || componentType === "route") {
      const swaggerChoice = await vscode.window.showQuickPick(
        [
          {
            label: "✨ Include Swagger Docs & Input Validation",
            description: "Adds OpenAPI JSDoc annotations and payload validation",
            swagger: true,
            validation: true
          },
          {
            label: "⚡ Input Validation only",
            description: "Validates required fields and types before execution",
            swagger: false,
            validation: true
          },
          {
            label: "📝 Swagger OpenAPI annotations only",
            description: "Adds @openapi annotations for Swagger documentation",
            swagger: true,
            validation: false
          },
          {
            label: "❌ Neither (Clean baseline)",
            description: "Standard clean handler without docs or validation boilerplate",
            swagger: false,
            validation: false
          }
        ],
        { placeHolder: "Include Swagger (OpenAPI) documentation or Input Validation?" }
      );
      if (swaggerChoice) {
        includeSwagger = swaggerChoice.swagger;
        includeValidation = swaggerChoice.validation;
      }
    }

    let shouldAutoRegister = false;
    if (detected.serverFile && (componentType === "route" || componentType === "middleware" || componentType === "resource")) {
      const autoRegChoice = await vscode.window.showQuickPick(
        [
          { label: "✅ Yes, auto-register in Express server", value: true },
          { label: "❌ No, I will register it manually", value: false }
        ],
        { placeHolder: `Auto-register in ${detected.serverFile}?` }
      );
      shouldAutoRegister = autoRegChoice?.value ?? false;
    }

    let existingPrismaSchema: string | undefined;
    if (selectedOrm === "prisma" && (componentType === "model" || componentType === "resource")) {
      const schemaFullPath = path.join(root, "prisma", "schema.prisma");
      try {
        existingPrismaSchema = await readFile(schemaFullPath, "utf8");
      } catch {
        // File does not exist yet; will be generated fresh
      }
    }

    const generation = generateComponent(componentType, rawName, {
      language: detected.language,
      moduleSystem: detected.moduleSystem,
      orm: selectedOrm,
      architecture: detected.architecture,
      existingPrismaSchema,
      controllerStyle,
      controllerRelativePath,
      includeSwagger,
      includeValidation
    });

    const fileMap = new Map<string, string>();
    for (const file of generation.files) {
      fileMap.set(file.relativePath, file.content);
    }

    // Auto-create Swagger configuration file if swagger was requested and not yet existing
    if (includeSwagger) {
      const isTs = detected.language === "typescript";
      const ext = isTs ? "ts" : "js";
      const swaggerRelPath = `src/config/swagger.${ext}`;
      try {
        await readFile(path.join(root, swaggerRelPath));
      } catch {
        fileMap.set(swaggerRelPath, generateSwaggerConfig(detected.language, detected.moduleSystem));
      }
    }

    // Check for conflicts: exclude prisma/schema.prisma when it is safely merged with existing models
    const allConflicts = await findConflicts(root, fileMap.keys());
    const userPromptConflicts = allConflicts.filter(c => {
      const normalized = c.replace(/\\/g, "/");
      return !(selectedOrm === "prisma" && normalized === "prisma/schema.prisma" && existingPrismaSchema);
    });

    if (userPromptConflicts.length > 0) {
      const overwrite = await vscode.window.showWarningMessage(
        `The following file(s) already exist: ${userPromptConflicts.join(", ")}. Overwrite?`,
        { modal: true },
        "Overwrite",
        "Cancel"
      );
      if (overwrite !== "Overwrite") return;
    }

    await writeProjectFiles(root, fileMap, new Set(allConflicts), true);

    // Auto-registration in Express server
    if (detected.serverFile) {
      const serverFullPath = path.join(root, detected.serverFile);
      let serverContent = await readFile(serverFullPath, "utf8");
      const isTs = detected.language === "typescript";
      let serverPatched = false;

      // Auto-register Swagger if swagger was requested
      if (includeSwagger) {
        const serverDir = path.dirname(detected.serverFile);
        const swaggerRel = path.relative(serverDir, path.join("src", "config", "swagger"))
          .replace(/\\/g, "/");
        const specifier = swaggerRel.startsWith(".") ? swaggerRel : `./${swaggerRel}`;
        const finalSpecifier = detected.moduleSystem === "esm" && !isTs ? `${specifier}.js` : specifier;

        const swaggerPatch = patchExpressSwagger(serverContent, finalSpecifier, isTs);
        if (swaggerPatch.changed) {
          serverContent = swaggerPatch.content;
          serverPatched = true;
        }
      }

      // Auto-register route or middleware
      if (shouldAutoRegister && generation.registration) {
        if (generation.registration.type === "route") {
          const serverDir = path.dirname(detected.serverFile);
          const routeRelative = path.relative(serverDir, path.join("src", "routes", `${generation.name}.routes`))
            .replace(/\\/g, "/");
          const specifier = routeRelative.startsWith(".") ? routeRelative : `./${routeRelative}`;
          const finalSpecifier = detected.moduleSystem === "esm" && !isTs ? `${specifier}.js` : specifier;

          const patch = patchExpressServer(
            serverContent,
            finalSpecifier,
            generation.registration.importName,
            generation.registration.mountPath || `/api/${generation.name}`,
            isTs
          );
          if (patch.changed) {
            serverContent = patch.content;
            serverPatched = true;
          }
        } else if (generation.registration.type === "middleware") {
          const serverDir = path.dirname(detected.serverFile);
          const mwRelative = path.relative(serverDir, path.join("src", "middleware", `${generation.name}.middleware`))
            .replace(/\\/g, "/");
          const specifier = mwRelative.startsWith(".") ? mwRelative : `./${mwRelative}`;
          const finalSpecifier = detected.moduleSystem === "esm" && !isTs ? `${specifier}.js` : specifier;

          const patch = patchExpressMiddleware(
            serverContent,
            finalSpecifier,
            generation.registration.importName,
            isTs
          );
          if (patch.changed) {
            serverContent = patch.content;
            serverPatched = true;
          }
        }
      }

      if (serverPatched) {
        await writeFile(serverFullPath, serverContent, "utf8");
      }
    }

    const regMsg = shouldAutoRegister && detected.serverFile ? ` and auto-registered in ${detected.serverFile}` : "";
    void vscode.window.showInformationMessage(
      `🎉 Successfully generated ${componentType} "${generation.name}"${regMsg}!`
    );
  } catch (error) {
    reportError("Could not generate component.", error);
  }
}

/**
 * Dedicated command to configure Swagger OpenAPI documentation and mount /api-docs.
 */
export async function runSetupSwagger(): Promise<void> {
  const root = await selectProjectFolder("Select project folder for Swagger OpenAPI setup");
  if (!root) return;

  try {
    const detected = await detectProject(root);
    const isTs = detected.language === "typescript";
    const ext = isTs ? "ts" : "js";
    const swaggerRelPath = `src/config/swagger.${ext}`;
    const swaggerContent = generateSwaggerConfig(detected.language, detected.moduleSystem);
    const fileMap = new Map<string, string>([[swaggerRelPath, swaggerContent]]);

    // Update package.json with swagger dependencies
    const packagePath = path.join(root, "package.json");
    try {
      const packageContents = await readFile(packagePath, "utf8");
      const manifest = JSON.parse(packageContents) as Record<string, unknown>;
      const dependencies = (manifest.dependencies as Record<string, string>) || {};
      const devDependencies = (manifest.devDependencies as Record<string, string>) || {};

      dependencies["swagger-ui-express"] = dependencies["swagger-ui-express"] || "^5.0.1";
      dependencies["swagger-jsdoc"] = dependencies["swagger-jsdoc"] || "^6.2.8";
      if (isTs) {
        devDependencies["@types/swagger-ui-express"] = devDependencies["@types/swagger-ui-express"] || "^4.1.8";
        devDependencies["@types/swagger-jsdoc"] = devDependencies["@types/swagger-jsdoc"] || "^6.0.4";
      }

      manifest.dependencies = dependencies;
      if (Object.keys(devDependencies).length > 0) manifest.devDependencies = devDependencies;
      fileMap.set("package.json", JSON.stringify(manifest, null, 2) + "\n");
    } catch {
      // Ignore if package.json read fails
    }

    await writeProjectFiles(root, fileMap, new Set(), true);

    if (detected.serverFile) {
      const serverFullPath = path.join(root, detected.serverFile);
      const serverContent = await readFile(serverFullPath, "utf8");
      const serverDir = path.dirname(detected.serverFile);
      const swaggerRel = path.relative(serverDir, path.join("src", "config", "swagger"))
        .replace(/\\/g, "/");
      const specifier = swaggerRel.startsWith(".") ? swaggerRel : `./${swaggerRel}`;
      const finalSpecifier = detected.moduleSystem === "esm" && !isTs ? `${specifier}.js` : specifier;

      const patch = patchExpressSwagger(serverContent, finalSpecifier, isTs);
      if (patch.changed) {
        await writeFile(serverFullPath, patch.content, "utf8");
      }
    }

    void vscode.window.showInformationMessage(
      `🎉 Swagger OpenAPI setup complete! Access interactive documentation at /api-docs on your Express server.`
    );
  } catch (error) {
    reportError("Could not setup Swagger.", error);
  }
}
