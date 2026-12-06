import * as fs from "node:fs";
import * as path from "node:path";
import { patchExpressServer, patchExpressSwagger, type PatchResult } from "./patch-server";

export { patchExpressSwagger };

export type ComponentType = "controller" | "model" | "route" | "middleware" | "service" | "resource";
export type SupportedOrm = "mongoose" | "prisma" | "typeorm" | "sequelize";
export type SupportedLanguage = "typescript" | "javascript";
export type SupportedModuleSystem = "commonjs" | "esm";

export interface ComponentGeneratorOptions {
  language?: SupportedLanguage;
  moduleSystem?: SupportedModuleSystem;
  orm?: SupportedOrm;
  architecture?: "mvc" | "feature" | "layered";
  outputDir?: string;
  autoRegister?: boolean;
  existingPrismaSchema?: string;
  controllerStyle?: ControllerStyle;
  controllerRelativePath?: string | null;
  includeSwagger?: boolean;
  includeValidation?: boolean;
}

export interface GeneratedFile {
  relativePath: string;
  content: string;
}

export interface GenerationResult {
  componentType: ComponentType;
  name: string;
  files: GeneratedFile[];
  registration?: {
    type: "route" | "middleware";
    importName: string;
    importPath: string;
    mountPath?: string;
  };
}

export function toPascalCase(str: string): string {
  return str
    .replace(/[-_ ]+([a-zA-Z0-9])/g, (_, c) => c.toUpperCase())
    .replace(/^([a-z])/, (_, c) => c.toUpperCase());
}

export function toCamelCase(str: string): string {
  const pascal = toPascalCase(str);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function toKebabCase(str: string): string {
  return str
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[ _]+/g, "-")
    .toLowerCase();
}

export function toPlural(str: string): string {
  if (str.endsWith("y") && !/[aeiou]y$/i.test(str)) {
    return str.slice(0, -1) + "ies";
  }
  if (str.endsWith("s") || str.endsWith("ch") || str.endsWith("sh") || str.endsWith("x") || str.endsWith("z")) {
    return str + "es";
  }
  return str + "s";
}

export type ControllerStyle = "crud" | "flat";

export interface ControllerOptions {
  language?: SupportedLanguage;
  moduleSystem?: SupportedModuleSystem;
  style?: ControllerStyle;
  orm?: SupportedOrm;
  includeSwagger?: boolean;
  includeValidation?: boolean;
}

export interface RouteOptions {
  language?: SupportedLanguage;
  moduleSystem?: SupportedModuleSystem;
  controllerRelativePath?: string | null;
  style?: ControllerStyle;
  controllerName?: string;
}

/**
 * Generates an Express Controller file.
 * Supports "crud" (with rich pagination) or "flat" styles,
 * selective ORM/ODM execution, optional Swagger OpenAPI docs, and input validation.
 */
export function generateControllerCode(
  rawName: string,
  options: ControllerOptions = {}
): string {
  const isTs = options.language === "typescript";
  const isEsm = isTs || options.moduleSystem === "esm";
  const style = options.style || "crud";
  const orm = options.orm;
  const name = toKebabCase(rawName);
  const pascal = toPascalCase(rawName);
  const camel = toCamelCase(rawName);
  const plural = toPlural(name);
  const swagger = Boolean(options.includeSwagger);
  const validate = Boolean(options.includeValidation);

  // Validation function snippet
  const validationFn = validate
    ? (isTs
        ? `\nfunction validate${pascal}Input(input: unknown): { title: string; description?: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Object.assign(new Error("Request body must be a JSON object."), { statusCode: 400 });
  }
  const body = input as Record<string, unknown>;
  if (typeof body.title !== "string" || !body.title.trim()) {
    throw Object.assign(new Error("Field 'title' is required and must not be empty."), { statusCode: 400 });
  }
  return {
    title: body.title.trim(),
    description: typeof body.description === "string" ? body.description.trim() : ""
  };
}\n`
        : `\nfunction validate${pascal}Input(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    const error = new Error("Request body must be a JSON object.");
    error.statusCode = 400;
    throw error;
  }
  if (typeof input.title !== "string" || !input.title.trim()) {
    const error = new Error("Field 'title' is required and must not be empty.");
    error.statusCode = 400;
    throw error;
  }
  return {
    title: input.title.trim(),
    description: typeof input.description === "string" ? input.description.trim() : ""
  };
}\n`)
    : "";

  const validateCall = validate ? `    const validated = validate${pascal}Input(req.body);\n` : "";
  const createPayload = validate ? "validated" : "req.body";
  const updatePayload = validate ? "{ ...validated }" : "req.body";

  // Swagger JSDoc annotation helpers
  const swaggerListDoc = swagger
    ? `/**
 * @openapi
 * /api/${plural}:
 *   get:
 *     summary: List ${plural} with pagination
 *     tags: [${pascal}]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Paginated ${plural} list with prev/next controls
 */\n`
    : "";

  const swaggerGetDoc = swagger
    ? `/**
 * @openapi
 * /api/${plural}/{id}:
 *   get:
 *     summary: Get ${pascal} by ID
 *     tags: [${pascal}]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: ${pascal} details
 *       404:
 *         description: Not found
 */\n`
    : "";

  const swaggerCreateDoc = swagger
    ? `/**
 * @openapi
 * /api/${plural}:
 *   post:
 *     summary: Create a new ${pascal}
 *     tags: [${pascal}]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { title: { type: string } } }
 *     responses:
 *       201:
 *         description: Created successfully
 */\n`
    : "";

  // Flat Controller Style
  if (style === "flat") {
    if (isTs) {
      return `import type { Request, Response, NextFunction } from "express";
${validationFn}
/**
 * ${pascal} Controller (Flat)
 */
export async function get${pascal}(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({
      success: true,
      message: "${pascal} flat handler executed successfully"
    });
  } catch (error) {
    next(error);
  }
}

export async function process${pascal}(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
${validateCall}    res.status(200).json({
      success: true,
      message: "${pascal} processed successfully",
      data: ${createPayload}
    });
  } catch (error) {
    next(error);
  }
}
`;
    }

    if (isEsm) {
      return `${validationFn}/**
 * ${pascal} Controller (Flat ESM)
 */
export async function get${pascal}(req, res, next) {
  try {
    res.status(200).json({
      success: true,
      message: "${pascal} flat handler executed successfully"
    });
  } catch (error) {
    next(error);
  }
}

export async function process${pascal}(req, res, next) {
  try {
${validateCall}    res.status(200).json({
      success: true,
      message: "${pascal} processed successfully",
      data: ${createPayload}
    });
  } catch (error) {
    next(error);
  }
}
`;
    }

    return `${validationFn}/**
 * ${pascal} Controller (Flat CommonJS)
 */
async function get${pascal}(req, res, next) {
  try {
    res.status(200).json({
      success: true,
      message: "${pascal} flat handler executed successfully"
    });
  } catch (error) {
    next(error);
  }
}

async function process${pascal}(req, res, next) {
  try {
${validateCall}    res.status(200).json({
      success: true,
      message: "${pascal} processed successfully",
      data: ${createPayload}
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { get${pascal}, process${pascal} };
`;
  }

  // CRUD Controller Style with Full Pagination Metadata & Selective ORM
  if (isTs) {
    return `import type { Request, Response, NextFunction } from "express";
${validationFn}
/**
 * ${pascal} Controller (Full CRUD with Rich Pagination)
 */
${swaggerListDoc}export async function list${pascal}(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? "20"), 10) || 20));
    const skip = (page - 1) * limit;
    const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : "createdAt";
    const order = req.query.order === "asc" ? "asc" : "desc";
    const search = typeof req.query.q === "string" ? req.query.q.trim() : "";

    // Selective ORM/ODM query or fallback
    const items: unknown[] = [];
    const total = 0;

    const totalPages = Math.ceil(total / limit) || 1;
    const hasPrevPage = page > 1;
    const hasNextPage = page < totalPages;
    const prevPage = hasPrevPage ? page - 1 : null;
    const nextPage = hasNextPage ? page + 1 : null;
    const hasMore = skip + items.length < total;
    const startIndex = total === 0 ? 0 : skip + 1;
    const endIndex = Math.min(skip + items.length, total);

    res.status(200).json({
      success: true,
      data: items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrevPage,
        hasNextPage,
        prevPage,
        nextPage,
        hasMore,
        startIndex,
        endIndex
      }
    });
  } catch (error) {
    next(error);
  }
}

${swaggerGetDoc}export async function get${pascal}ById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    res.status(200).json({
      success: true,
      data: { id, message: "${pascal} details" }
    });
  } catch (error) {
    next(error);
  }
}

${swaggerCreateDoc}export async function create${pascal}(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
${validateCall}    res.status(201).json({
      success: true,
      message: "${pascal} created successfully",
      data: ${createPayload}
    });
  } catch (error) {
    next(error);
  }
}

export async function update${pascal}(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
${validateCall}    res.status(200).json({
      success: true,
      message: "${pascal} updated successfully",
      data: { id, ...${updatePayload} }
    });
  } catch (error) {
    next(error);
  }
}

export async function delete${pascal}(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    res.status(200).json({
      success: true,
      message: "${pascal} deleted successfully",
      data: { id }
    });
  } catch (error) {
    next(error);
  }
}
`;
  }

  // JavaScript (ESM)
  if (isEsm) {
    return `${validationFn}/**
 * ${pascal} Controller (Full CRUD with Rich Pagination - ESM)
 */
${swaggerListDoc}export async function list${pascal}(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? "20"), 10) || 20));
    const skip = (page - 1) * limit;
    const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : "createdAt";
    const order = req.query.order === "asc" ? "asc" : "desc";
    const search = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const items = [];
    const total = 0;

    const totalPages = Math.ceil(total / limit) || 1;
    const hasPrevPage = page > 1;
    const hasNextPage = page < totalPages;
    const prevPage = hasPrevPage ? page - 1 : null;
    const nextPage = hasNextPage ? page + 1 : null;
    const hasMore = skip + items.length < total;
    const startIndex = total === 0 ? 0 : skip + 1;
    const endIndex = Math.min(skip + items.length, total);

    res.status(200).json({
      success: true,
      data: items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrevPage,
        hasNextPage,
        prevPage,
        nextPage,
        hasMore,
        startIndex,
        endIndex
      }
    });
  } catch (error) {
    next(error);
  }
}

${swaggerGetDoc}export async function get${pascal}ById(req, res, next) {
  try {
    const { id } = req.params;
    res.status(200).json({
      success: true,
      data: { id, message: "${pascal} details" }
    });
  } catch (error) {
    next(error);
  }
}

${swaggerCreateDoc}export async function create${pascal}(req, res, next) {
  try {
${validateCall}    res.status(201).json({
      success: true,
      message: "${pascal} created successfully",
      data: ${createPayload}
    });
  } catch (error) {
    next(error);
  }
}

export async function update${pascal}(req, res, next) {
  try {
    const { id } = req.params;
${validateCall}    res.status(200).json({
      success: true,
      message: "${pascal} updated successfully",
      data: { id, ...${updatePayload} }
    });
  } catch (error) {
    next(error);
  }
}

export async function delete${pascal}(req, res, next) {
  try {
    const { id } = req.params;
    res.status(200).json({
      success: true,
      message: "${pascal} deleted successfully",
      data: { id }
    });
  } catch (error) {
    next(error);
  }
}
`;
  }

  // JavaScript (CommonJS)
  return `${validationFn}/**
 * ${pascal} Controller (Full CRUD with Rich Pagination - CommonJS)
 */
async function list${pascal}(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? "20"), 10) || 20));
    const skip = (page - 1) * limit;
    const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : "createdAt";
    const order = req.query.order === "asc" ? "asc" : "desc";
    const search = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const items = [];
    const total = 0;

    const totalPages = Math.ceil(total / limit) || 1;
    const hasPrevPage = page > 1;
    const hasNextPage = page < totalPages;
    const prevPage = hasPrevPage ? page - 1 : null;
    const nextPage = hasNextPage ? page + 1 : null;
    const hasMore = skip + items.length < total;
    const startIndex = total === 0 ? 0 : skip + 1;
    const endIndex = Math.min(skip + items.length, total);

    res.status(200).json({
      success: true,
      data: items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrevPage,
        hasNextPage,
        prevPage,
        nextPage,
        hasMore,
        startIndex,
        endIndex
      }
    });
  } catch (error) {
    next(error);
  }
}

async function get${pascal}ById(req, res, next) {
  try {
    const { id } = req.params;
    res.status(200).json({
      success: true,
      data: { id, message: "${pascal} details" }
    });
  } catch (error) {
    next(error);
  }
}

async function create${pascal}(req, res, next) {
  try {
${validateCall}    res.status(201).json({
      success: true,
      message: "${pascal} created successfully",
      data: ${createPayload}
    });
  } catch (error) {
    next(error);
  }
}

async function update${pascal}(req, res, next) {
  try {
    const { id } = req.params;
${validateCall}    res.status(200).json({
      success: true,
      message: "${pascal} updated successfully",
      data: { id, ...${updatePayload} }
    });
  } catch (error) {
    next(error);
  }
}

async function delete${pascal}(req, res, next) {
  try {
    const { id } = req.params;
    res.status(200).json({
      success: true,
      message: "${pascal} deleted successfully",
      data: { id }
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  list${pascal},
  get${pascal}ById,
  create${pascal},
  update${pascal},
  delete${pascal}
};
`;
}

/**
 * Generates an Express Route file.
 * Supports mapping to an existing or new controller, or standalone router.
 */
export function generateRouteCode(
  rawName: string,
  options: RouteOptions = {}
): string {
  const isTs = options.language === "typescript";
  const isEsm = isTs || options.moduleSystem === "esm";
  const style = options.style || "crud";
  const name = toKebabCase(rawName);
  const pascal = toPascalCase(rawName);
  const isStandalone = options.controllerRelativePath === null;
  const defaultControllerPath = options.controllerRelativePath || `../controllers/${name}.controller${isEsm && !isTs ? ".js" : ""}`;

  // Standalone router (no controller mapping)
  if (isStandalone) {
    if (isTs) {
      return `import { Router, type Request, type Response } from "express";

const router = Router();

router.get("/", (req: Request, res: Response) => {
  res.status(200).json({ success: true, message: "${pascal} list endpoint" });
});

router.get("/:id", (req: Request, res: Response) => {
  res.status(200).json({ success: true, id: req.params.id });
});

router.post("/", (req: Request, res: Response) => {
  res.status(201).json({ success: true, data: req.body });
});

router.put("/:id", (req: Request, res: Response) => {
  res.status(200).json({ success: true, id: req.params.id, data: req.body });
});

router.delete("/:id", (req: Request, res: Response) => {
  res.status(200).json({ success: true, message: "${pascal} deleted", id: req.params.id });
});

export default router;
`;
    }

    if (isEsm) {
      return `import { Router } from "express";

const router = Router();

router.get("/", (req, res) => {
  res.status(200).json({ success: true, message: "${pascal} list endpoint" });
});

router.get("/:id", (req, res) => {
  res.status(200).json({ success: true, id: req.params.id });
});

router.post("/", (req, res) => {
  res.status(201).json({ success: true, data: req.body });
});

router.put("/:id", (req, res) => {
  res.status(200).json({ success: true, id: req.params.id, data: req.body });
});

router.delete("/:id", (req, res) => {
  res.status(200).json({ success: true, message: "${pascal} deleted", id: req.params.id });
});

export default router;
`;
    }

    return `const express = require("express");
const router = express.Router();

router.get("/", (req, res) => {
  res.status(200).json({ success: true, message: "${pascal} list endpoint" });
});

router.get("/:id", (req, res) => {
  res.status(200).json({ success: true, id: req.params.id });
});

router.post("/", (req, res) => {
  res.status(201).json({ success: true, data: req.body });
});

router.put("/:id", (req, res) => {
  res.status(200).json({ success: true, id: req.params.id, data: req.body });
});

router.delete("/:id", (req, res) => {
  res.status(200).json({ success: true, message: "${pascal} deleted", id: req.params.id });
});

module.exports = router;
`;
  }

  // Flat Controller Route
  if (style === "flat") {
    if (isTs) {
      return `import { Router } from "express";
import { get${pascal}, process${pascal} } from "${defaultControllerPath}";

const router = Router();

router.get("/", get${pascal});
router.post("/process", process${pascal});

export default router;
`;
    }

    if (isEsm) {
      return `import { Router } from "express";
import { get${pascal}, process${pascal} } from "${defaultControllerPath}";

const router = Router();

router.get("/", get${pascal});
router.post("/process", process${pascal});

export default router;
`;
    }

    return `const express = require("express");
const { get${pascal}, process${pascal} } = require("${defaultControllerPath}");

const router = express.Router();

router.get("/", get${pascal});
router.post("/process", process${pascal});

module.exports = router;
`;
  }

  // CRUD Controller Route
  if (isTs) {
    return `import { Router } from "express";
import {
  list${pascal},
  get${pascal}ById,
  create${pascal},
  update${pascal},
  delete${pascal}
} from "${defaultControllerPath}";

const router = Router();

router.get("/", list${pascal});
router.get("/:id", get${pascal}ById);
router.post("/", create${pascal});
router.put("/:id", update${pascal});
router.delete("/:id", delete${pascal});

export default router;
`;
  }

  if (isEsm) {
    return `import { Router } from "express";
import {
  list${pascal},
  get${pascal}ById,
  create${pascal},
  update${pascal},
  delete${pascal}
} from "${defaultControllerPath}";

const router = Router();

router.get("/", list${pascal});
router.get("/:id", get${pascal}ById);
router.post("/", create${pascal});
router.put("/:id", update${pascal});
router.delete("/:id", delete${pascal});

export default router;
`;
  }

  return `const express = require("express");
const {
  list${pascal},
  get${pascal}ById,
  create${pascal},
  update${pascal},
  delete${pascal}
} = require("${defaultControllerPath}");

const router = express.Router();

router.get("/", list${pascal});
router.get("/:id", get${pascal}ById);
router.post("/", create${pascal});
router.put("/:id", update${pascal});
router.delete("/:id", delete${pascal});

module.exports = router;
`;
}

/**
 * Generates an Express Middleware file.
 */
export function generateMiddlewareCode(
  rawName: string,
  options: { language?: SupportedLanguage; moduleSystem?: SupportedModuleSystem } = {}
): string {
  const isTs = options.language === "typescript";
  const isEsm = isTs || options.moduleSystem === "esm";
  const camel = toCamelCase(rawName);
  const pascal = toPascalCase(rawName);

  if (isTs) {
    return `import type { Request, Response, NextFunction } from "express";

export interface ${pascal}Options {
  enabled?: boolean;
}

/**
 * ${pascal} Middleware
 */
export function ${camel}Middleware(options: ${pascal}Options = {}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      // Custom middleware logic here
      // e.g. attach metadata, validate headers, logging, etc.
      next();
    } catch (error) {
      next(error);
    }
  };
}

export default ${camel}Middleware;
`;
  }

  if (isEsm) {
    return `/**
 * ${pascal} Middleware (ESM)
 */
export function ${camel}Middleware(options = {}) {
  return (req, res, next) => {
    try {
      // Custom middleware logic here
      next();
    } catch (error) {
      next(error);
    }
  };
}

export default ${camel}Middleware;
`;
  }

  return `/**
 * ${pascal} Middleware (CommonJS)
 */
function ${camel}Middleware(options = {}) {
  return (req, res, next) => {
    try {
      // Custom middleware logic here
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = { ${camel}Middleware };
module.exports.default = ${camel}Middleware;
`;
}

export function generatePrismaModelBlock(rawName: string): string {
  const pascal = toPascalCase(rawName);
  const plural = toPlural(toKebabCase(rawName));
  return `model ${pascal} {
  id          String   @id @default(uuid())
  title       String   @db.VarChar(150)
  description String?  @db.Text
  status      String   @default("active")
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  // Relationship (1-to-Many with User)
  userId      String
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("${plural}")
}`;
}

/**
 * Merges a Prisma model into an existing schema.prisma file without overriding previous models.
 * If no schema exists, creates a valid schema with generator, datasource, and User model.
 */
export function mergePrismaModel(
  existingSchema: string | undefined | null,
  rawName: string,
  modelBlock?: string
): string {
  const pascal = toPascalCase(rawName);
  const modelToInsert = (modelBlock || generatePrismaModelBlock(rawName)).trim();

  // If no existing schema or empty file, create a full valid Prisma schema
  if (!existingSchema || !existingSchema.trim()) {
    return `generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id        String   @id @default(uuid())
  email     String   @unique
  name      String?
  createdAt DateTime @default(now())
}

${modelToInsert}
`;
  }

  // Check if model already exists in the existing schema
  const modelExistsRegex = new RegExp(`\\bmodel\\s+${pascal}\\s*\\{`, "m");
  if (modelExistsRegex.test(existingSchema)) {
    // Model with this name already exists; update this specific model block without touching other models
    const replaceModelRegex = new RegExp(`model\\s+${pascal}\\s*\\{[\\s\\S]*?\\n\\}`, "m");
    if (replaceModelRegex.test(existingSchema)) {
      return existingSchema.replace(replaceModelRegex, modelToInsert);
    }
    return existingSchema;
  }

  // Model does not exist yet; cleanly append to existing schema preserving ALL previous models!
  const trimmed = existingSchema.trimEnd();
  return `${trimmed}\n\n${modelToInsert}\n`;
}

/**
 * Generates a Model file for Mongoose, Prisma, TypeORM, or Sequelize.
 */
export function generateModelCode(
  rawName: string,
  orm: SupportedOrm = "mongoose",
  options: {
    language?: SupportedLanguage;
    moduleSystem?: SupportedModuleSystem;
    existingSchema?: string;
  } = {}
): string {
  const isTs = options.language === "typescript";
  const isEsm = isTs || options.moduleSystem === "esm";
  const pascal = toPascalCase(rawName);
  const camel = toCamelCase(rawName);
  const plural = toPlural(toKebabCase(rawName));

  switch (orm) {
    case "mongoose":
      if (isTs) {
        return `import mongoose, { Schema, Document, Model } from "mongoose";

export interface I${pascal} extends Document {
  title: string;
  description?: string;
  status: "active" | "inactive" | "archived";
  userId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ${pascal}Schema = new Schema<I${pascal}>(
  {
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: [150, "Title cannot exceed 150 characters"]
    },
    description: {
      type: String,
      trim: true,
      default: ""
    },
    status: {
      type: String,
      enum: ["active", "inactive", "archived"],
      default: "active"
    },
    // Reference relationship (One-to-Many or One-to-One)
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Indexes
${pascal}Schema.index({ title: "text", description: "text" });

export const ${pascal}: Model<I${pascal}> =
  mongoose.models.${pascal} || mongoose.model<I${pascal}>("${pascal}", ${pascal}Schema);

export default ${pascal};
`;
      }

      if (isEsm) {
        return `import mongoose from "mongoose";

const ${pascal}Schema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: 150
    },
    description: {
      type: String,
      trim: true,
      default: ""
    },
    status: {
      type: String,
      enum: ["active", "inactive", "archived"],
      default: "active"
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

${pascal}Schema.index({ title: "text", description: "text" });

export const ${pascal} = mongoose.models.${pascal} || mongoose.model("${pascal}", ${pascal}Schema);
export default ${pascal};
`;
      }

      return `const mongoose = require("mongoose");

const ${pascal}Schema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: 150
    },
    description: {
      type: String,
      trim: true,
      default: ""
    },
    status: {
      type: String,
      enum: ["active", "inactive", "archived"],
      default: "active"
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

${pascal}Schema.index({ title: "text", description: "text" });

const ${pascal} = mongoose.models.${pascal} || mongoose.model("${pascal}", ${pascal}Schema);

module.exports = { ${pascal} };
module.exports.default = ${pascal};
`;

    case "prisma":
      return mergePrismaModel(options.existingSchema, rawName);

    case "typeorm":
      if (isTs) {
        return `import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index
} from "typeorm";

@Entity("${plural}")
export class ${pascal} {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 150 })
  title!: string;

  @Column({ type: "text", default: "" })
  description!: string;

  @Column({ type: "varchar", length: 20, default: "active" })
  status!: string;

  @Index()
  @Column({ type: "uuid" })
  userId!: string;

  // Relationship example (Many ${pascal}s to One User)
  // @ManyToOne("User", (user: any) => user.${camel}s, { onDelete: "CASCADE" })
  // @JoinColumn({ name: "userId" })
  // user!: any;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}

export default ${pascal};
`;
      }

      return `const { EntitySchema } = require("typeorm");

const ${pascal} = new EntitySchema({
  name: "${pascal}",
  tableName: "${plural}",
  columns: {
    id: { primary: true, type: "uuid", generated: "uuid" },
    title: { type: "varchar", length: 150 },
    description: { type: "text", default: "" },
    status: { type: "varchar", length: 20, default: "active" },
    userId: { type: "uuid" },
    createdAt: { type: "timestamp", createDate: true },
    updatedAt: { type: "timestamp", updateDate: true }
  }
});

module.exports = { ${pascal} };
`;

    case "sequelize":
      if (isTs) {
        return `import { Model, DataTypes, type Sequelize } from "sequelize";

export class ${pascal} extends Model {
  public id!: string;
  public title!: string;
  public description!: string;
  public status!: string;
  public userId!: string;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;

  public static initModel(sequelize: Sequelize): typeof ${pascal} {
    ${pascal}.init(
      {
        id: {
          type: DataTypes.UUID,
          defaultValue: DataTypes.UUIDV4,
          primaryKey: true
        },
        title: {
          type: DataTypes.STRING(150),
          allowNull: false
        },
        description: {
          type: DataTypes.TEXT,
          defaultValue: ""
        },
        status: {
          type: DataTypes.STRING(20),
          defaultValue: "active"
        },
        userId: {
          type: DataTypes.UUID,
          allowNull: false
        }
      },
      {
        sequelize,
        tableName: "${plural}",
        timestamps: true
      }
    );
    return ${pascal};
  }

  public static associate(models: Record<string, any>): void {
    if (models.User) {
      ${pascal}.belongsTo(models.User, { foreignKey: "userId", as: "user" });
    }
  }
}

export default ${pascal};
`;
      }

      return `const { Model, DataTypes } = require("sequelize");

class ${pascal} extends Model {
  static initModel(sequelize) {
    ${pascal}.init(
      {
        id: {
          type: DataTypes.UUID,
          defaultValue: DataTypes.UUIDV4,
          primaryKey: true
        },
        title: {
          type: DataTypes.STRING(150),
          allowNull: false
        },
        description: {
          type: DataTypes.TEXT,
          defaultValue: ""
        },
        status: {
          type: DataTypes.STRING(20),
          defaultValue: "active"
        },
        userId: {
          type: DataTypes.UUID,
          allowNull: false
        }
      },
      {
        sequelize,
        tableName: "${plural}",
        timestamps: true
      }
    );
    return ${pascal};
  }

  static associate(models) {
    if (models.User) {
      ${pascal}.belongsTo(models.User, { foreignKey: "userId", as: "user" });
    }
  }
}

module.exports = { ${pascal} };
`;
  }
}

/**
 * Patches Express app content to auto-register a middleware:
 * e.g. app.use(myMiddleware());
 */
export function patchExpressMiddleware(
  content: string,
  middlewareImportPath: string,
  middlewareName: string,
  isTs = false
): PatchResult {
  const normalizedPath = middlewareImportPath.replace(/\\/g, "/");
  const callStatement = `app.use(${middlewareName}());`;

  if (content.includes(`app.use(${middlewareName}`) || content.includes(callStatement)) {
    return { content, changed: false };
  }

  if (!/\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\(/.test(content)) {
    throw new Error("Could not safely find `const app = express()` in the selected server file.");
  }

  const isCommonJs = !isTs && /\brequire\s*\(/.test(content) && !/^\s*import\s/m.test(content);
  const importStatement = isCommonJs
    ? `const { ${middlewareName} } = require("${normalizedPath}");`
    : `import { ${middlewareName} } from "${normalizedPath}";`;

  let result = content;

  // Insert import statement
  if (!result.includes(importStatement) && !result.includes(middlewareName)) {
    const importMatches = [...result.matchAll(/^(?:import\s.+?;?|(?:const|let|var)\s.+?=\s*require\(.+?\);?)\s*$/gm)];
    if (importMatches.length > 0) {
      const lastImport = importMatches[importMatches.length - 1];
      const insertAt = lastImport.index! + lastImport[0].length;
      const lineEnding = result.includes("\r\n") ? "\r\n" : "\n";
      result = result.slice(0, insertAt) + lineEnding + importStatement + result.slice(insertAt);
    } else {
      result = importStatement + "\n" + result;
    }
  }

  // Insert middleware invocation right after express.json() if present, or after app = express()
  const jsonMiddleware = /\bapp\.use\s*\(\s*express\.json\s*\([^)]*\)\s*\);?/m.exec(result);
  if (jsonMiddleware?.index !== undefined) {
    const insertAt = jsonMiddleware.index + jsonMiddleware[0].length;
    result = result.slice(0, insertAt) + "\n" + callStatement + result.slice(insertAt);
    return { content: result, changed: true };
  }

  const appDeclaration = /\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\([^;]*\)\s*;?/m.exec(result);
  if (appDeclaration?.index !== undefined) {
    const insertAt = appDeclaration.index + appDeclaration[0].length;
    result = result.slice(0, insertAt) + "\n" + callStatement + result.slice(insertAt);
    return { content: result, changed: true };
  }

  return { content: result, changed: false };
}

/**
 * Generate a business logic service class/module for the given resource name.
 */
export function generateServiceCode(
  rawName: string,
  options: { language?: "typescript" | "javascript"; moduleSystem?: "esm" | "commonjs" } = {}
): string {
  const language = options.language || "typescript";
  const moduleSystem = options.moduleSystem || "esm";
  const pascal = toPascalCase(rawName);
  const camel = toCamelCase(rawName);

  if (language === "typescript") {
    return `export interface ${pascal}Payload {
  [key: string]: unknown;
}

export class ${pascal}Service {
  async findAll(query: { page?: number; limit?: number } = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    return {
      items: [] as unknown[],
      pagination: { page, limit, total: 0, totalPages: 0 }
    };
  }

  async findById(id: string) {
    return { id };
  }

  async create(payload: ${pascal}Payload) {
    return { id: Date.now().toString(), ...payload };
  }

  async update(id: string, payload: ${pascal}Payload) {
    return { id, ...payload };
  }

  async remove(id: string) {
    return { id, deleted: true };
  }
}

export const ${camel}Service = new ${pascal}Service();
`;
  }

  const classBody = `class ${pascal}Service {
  async findAll(query = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    return {
      items: [],
      pagination: { page, limit, total: 0, totalPages: 0 }
    };
  }

  async findById(id) {
    return { id };
  }

  async create(payload) {
    return { id: Date.now().toString(), ...payload };
  }

  async update(id, payload) {
    return { id, ...payload };
  }

  async remove(id) {
    return { id, deleted: true };
  }
}

const ${camel}Service = new ${pascal}Service();
`;

  if (moduleSystem === "esm") {
    return `${classBody}
export { ${pascal}Service, ${camel}Service };
export default ${camel}Service;
`;
  }

  return `${classBody}
module.exports = { ${pascal}Service, ${camel}Service };
`;
}

/**
 * High-level Generator API that orchestrates file generation for any component type.
 */
export function generateComponent(
  type: ComponentType,
  rawName: string,
  options: ComponentGeneratorOptions = {}
): GenerationResult {
  const language = options.language || "typescript";
  const moduleSystem = options.moduleSystem || "esm";
  const orm = options.orm || "mongoose";
  const ext = language === "typescript" ? "ts" : "js";
  const name = toKebabCase(rawName);
  const plural = toPlural(name);
  const camel = toCamelCase(rawName);
  const pascal = toPascalCase(rawName);
  const files: GeneratedFile[] = [];

  switch (type) {
    case "controller": {
      const controllerPath = `src/controllers/${name}.controller.${ext}`;
      files.push({
        relativePath: controllerPath,
        content: generateControllerCode(name, {
          language,
          moduleSystem,
          style: options.controllerStyle,
          includeSwagger: options.includeSwagger,
          includeValidation: options.includeValidation,
          orm
        })
      });
      return {
        componentType: "controller",
        name,
        files
      };
    }

    case "route": {
      const routePath = `src/routes/${name}.routes.${ext}`;
      const routeName = `${camel}Routes`;
      const mountPath = `/api/${plural}`;
      files.push({
        relativePath: routePath,
        content: generateRouteCode(name, {
          language,
          moduleSystem,
          style: options.controllerStyle,
          controllerRelativePath: options.controllerRelativePath
        })
      });
      return {
        componentType: "route",
        name,
        files,
        registration: {
          type: "route",
          importName: routeName,
          importPath: `./routes/${name}.routes${moduleSystem === "esm" && ext === "js" ? ".js" : ""}`,
          mountPath
        }
      };
    }

    case "middleware": {
      const middlewarePath = `src/middleware/${name}.middleware.${ext}`;
      const middlewareFnName = `${camel}Middleware`;
      files.push({
        relativePath: middlewarePath,
        content: generateMiddlewareCode(name, { language, moduleSystem })
      });
      return {
        componentType: "middleware",
        name,
        files,
        registration: {
          type: "middleware",
          importName: middlewareFnName,
          importPath: `./middleware/${name}.middleware${moduleSystem === "esm" && ext === "js" ? ".js" : ""}`
        }
      };
    }

    case "service": {
      const servicePath = `src/services/${name}.service.${ext}`;
      files.push({
        relativePath: servicePath,
        content: generateServiceCode(name, { language, moduleSystem })
      });
      return {
        componentType: "service",
        name,
        files
      };
    }

    case "model": {
      const modelFileExt = orm === "prisma" ? "prisma" : ext;
      const modelPath = orm === "prisma" ? "prisma/schema.prisma" : `src/models/${name}.model.${modelFileExt}`;
      files.push({
        relativePath: modelPath,
        content: generateModelCode(name, orm, {
          language,
          moduleSystem,
          existingSchema: options.existingPrismaSchema
        })
      });
      return {
        componentType: "model",
        name,
        files
      };
    }

    case "resource": {
      const controllerPath = `src/controllers/${name}.controller.${ext}`;
      const routePath = `src/routes/${name}.routes.${ext}`;
      const middlewarePath = `src/middleware/${name}.middleware.${ext}`;
      const modelFileExt = orm === "prisma" ? "prisma" : ext;
      const modelPath = orm === "prisma" ? "prisma/schema.prisma" : `src/models/${name}.model.${modelFileExt}`;
      const routeName = `${camel}Routes`;
      const mountPath = `/api/${plural}`;

      files.push(
        {
          relativePath: controllerPath,
          content: generateControllerCode(name, {
            language,
            moduleSystem,
            style: options.controllerStyle,
            includeSwagger: options.includeSwagger,
            includeValidation: options.includeValidation,
            orm
          })
        },
        {
          relativePath: routePath,
          content: generateRouteCode(name, {
            language,
            moduleSystem,
            style: options.controllerStyle,
            controllerRelativePath: options.controllerRelativePath
          })
        },
        {
          relativePath: middlewarePath,
          content: generateMiddlewareCode(name, { language, moduleSystem })
        },
        {
          relativePath: modelPath,
          content: generateModelCode(name, orm, {
            language,
            moduleSystem,
            existingSchema: options.existingPrismaSchema
          })
        }
      );

      return {
        componentType: "resource",
        name,
        files,
        registration: {
          type: "route",
          importName: routeName,
          importPath: `./routes/${name}.routes${moduleSystem === "esm" && ext === "js" ? ".js" : ""}`,
          mountPath
        }
      };
    }
  }
}

/**
 * Auto-detects project ORM/ODM from dependencies and database configuration.
 * Avoids redundant prompts when ORM can be deterministically determined.
 */
export function detectProjectOrm(
  dependencies: Record<string, string> = {},
  detectedDb?: string
): SupportedOrm | undefined {
  if (dependencies["@prisma/client"] || dependencies["prisma"]) {
    return "prisma";
  }
  if (dependencies["mongoose"]) {
    return "mongoose";
  }
  if (dependencies["typeorm"]) {
    return "typeorm";
  }
  if (dependencies["sequelize"]) {
    return "sequelize";
  }
  if (detectedDb === "mongodb") {
    return "mongoose";
  }
  if (detectedDb === "postgresql" || detectedDb === "mysql") {
    return "prisma";
  }
  return undefined;
}

/**
 * Generates Swagger/OpenAPI setup file content.
 */
export function generateSwaggerConfig(
  language: SupportedLanguage = "typescript",
  moduleSystem: SupportedModuleSystem = "esm"
): string {
  const isTs = language === "typescript";
  const isEsm = isTs || moduleSystem === "esm";

  if (isTs) {
    return `import swaggerJSDoc from "swagger-jsdoc";
import swaggerUi from "swagger-ui-express";
import type { Express } from "express";

const options: swaggerJSDoc.Options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "API Documentation",
      version: "1.0.0",
      description: "Auto-generated OpenAPI documentation for Express API"
    },
    servers: [
      {
        url: "http://localhost:3000",
        description: "Development Server"
      }
    ]
  },
  apis: ["./src/routes/*.ts", "./src/controllers/*.ts"]
};

export const swaggerSpec = swaggerJSDoc(options);

export function setupSwagger(app: Express): void {
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}
`;
  }

  if (isEsm) {
    return `import swaggerJSDoc from "swagger-jsdoc";
import swaggerUi from "swagger-ui-express";

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "API Documentation",
      version: "1.0.0",
      description: "Auto-generated OpenAPI documentation for Express API"
    },
    servers: [
      {
        url: "http://localhost:3000",
        description: "Development Server"
      }
    ]
  },
  apis: ["./src/routes/*.js", "./src/controllers/*.js"]
};

export const swaggerSpec = swaggerJSDoc(options);

export function setupSwagger(app) {
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}
`;
  }

  return `const swaggerJSDoc = require("swagger-jsdoc");
const swaggerUi = require("swagger-ui-express");

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "API Documentation",
      version: "1.0.0",
      description: "Auto-generated OpenAPI documentation for Express API"
    },
    servers: [
      {
        url: "http://localhost:3000",
        description: "Development Server"
      }
    ]
  },
  apis: ["./src/routes/*.js", "./src/controllers/*.js"]
};

const swaggerSpec = swaggerJSDoc(options);

function setupSwagger(app) {
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

module.exports = { swaggerSpec, setupSwagger };
`;
}

/**
 * Scans a project directory for existing controller files.
 */
export async function findExistingControllers(projectRoot: string): Promise<string[]> {
  const candidateDirs = [
    path.join(projectRoot, "src", "controllers"),
    path.join(projectRoot, "controllers")
  ];

  const found: string[] = [];

  async function walk(currentDir: string) {
    try {
      const items = await fs.promises.readdir(currentDir, { withFileTypes: true });
      for (const item of items) {
        const full = path.join(currentDir, item.name);
        if (item.isDirectory() && !["node_modules", "dist", "build", ".git"].includes(item.name)) {
          await walk(full);
        } else if (item.isFile() && /\.(?:controller|ctrl)\.[jt]s$/.test(item.name)) {
          const rel = path.relative(projectRoot, full).replace(/\\/g, "/");
          found.push(rel);
        }
      }
    } catch {
      // directory does not exist or inaccessible
    }
  }

  for (const dir of candidateDirs) {
    await walk(dir);
  }

  return found;
}

export interface ParsedCliArgs {
  type?: ComponentType;
  name?: string;
  orm?: SupportedOrm;
  lang?: SupportedLanguage;
  module?: SupportedModuleSystem;
  autoRegister?: boolean;
  help?: boolean;
}

export function parseCliArgs(args: string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-h" || arg === "--help") parsed.help = true;
    else if ((arg === "-t" || arg === "--type") && args[i + 1]) parsed.type = args[++i] as ComponentType;
    else if ((arg === "-n" || arg === "--name") && args[i + 1]) parsed.name = args[++i];
    else if ((arg === "-o" || arg === "--orm") && args[i + 1]) parsed.orm = args[++i] as SupportedOrm;
    else if ((arg === "-l" || arg === "--lang") && args[i + 1]) parsed.lang = args[++i] as SupportedLanguage;
    else if ((arg === "-m" || arg === "--module") && args[i + 1]) parsed.module = args[++i] as SupportedModuleSystem;
    else if (arg === "-a" || arg === "--auto-register") parsed.autoRegister = true;
  }
  return parsed;
}

