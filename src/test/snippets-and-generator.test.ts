import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import { describe, it } from "node:test";
import * as ts from "typescript";

import {
  generateComponent,
  generateControllerCode,
  generateModelCode,
  generateRouteCode,
  generateMiddlewareCode,
  patchExpressMiddleware as patchMiddlewareAutoReg,
  toPascalCase,
  toCamelCase,
  toKebabCase,
  toPlural,
  parseCliArgs,
  mergePrismaModel,
  detectProjectOrm,
  generateSwaggerConfig,
  findExistingControllers,
  patchExpressSwagger
} from "../generator/component-generator";
import { buildBackendUtilityFiles } from "../generator/backend-utilities";
import { buildFullProjectFiles } from "../generator/full-project";
import { patchExpressServer } from "../generator/patch-server";

describe("ORM and ODM Relationship Snippets", () => {
  it("contains all required relationship snippets in orm-odm.code-snippets", async () => {
    const raw = await readFile(path.join(process.cwd(), "snippets/orm-odm.code-snippets"), "utf8");
    const snippets = JSON.parse(raw);

    // Mongoose relationships
    assert.ok(snippets["Mongoose 1-to-1 Referenced Relationship"]);
    assert.ok(snippets["Mongoose 1-to-1 Embedded Subdocument"]);
    assert.ok(snippets["Mongoose 1-to-Many Child Referencing"]);
    assert.ok(snippets["Mongoose 1-to-Many Parent Referencing"]);
    assert.ok(snippets["Mongoose 1-to-Many Embedded Subdocuments"]);
    assert.ok(snippets["Mongoose Many-to-Many Relationship"]);
    assert.ok(snippets["Mongoose Virtual Populate"]);
    assert.ok(snippets["Mongoose Discriminator Polymorphic Model"]);
    assert.ok(snippets["Mongoose ACID Multi-Document Transaction"]);
    assert.ok(snippets["Mongoose Deep Query Populate"]);

    // Prisma relationships
    assert.ok(snippets["Prisma 1-to-1 Relationship"]);
    assert.ok(snippets["Prisma 1-to-Many Relationship"]);
    assert.ok(snippets["Prisma Implicit Many-to-Many Relationship"]);
    assert.ok(snippets["Prisma Explicit Many-to-Many Join Table"]);
    assert.ok(snippets["Prisma Self-Referencing Recursive Relationship"]);

    // TypeORM relationships
    assert.ok(snippets["TypeORM 1-to-1 Relationship"]);
    assert.ok(snippets["TypeORM 1-to-Many Relationship"]);
    assert.ok(snippets["TypeORM Many-to-Many Relationship"]);

    // Sequelize relationships
    assert.ok(snippets["Sequelize 1-to-1 Relationship"]);
    assert.ok(snippets["Sequelize 1-to-Many Relationship"]);
    assert.ok(snippets["Sequelize Many-to-Many Relationship"]);

    // Check content patterns
    const m1to1 = snippets["Mongoose 1-to-1 Referenced Relationship"].body.join("\n");
    assert.match(m1to1, /ref: "\$\{2:Profile\}"/);
    assert.match(m1to1, /unique: true/);

    const mVirt = snippets["Mongoose Virtual Populate"].body.join("\n");
    assert.match(mVirt, /localField: "_id"/);
    assert.match(mVirt, /foreignField: "\$\{4:authorId\}"/);

    const p1toMany = snippets["Prisma 1-to-Many Relationship"].body.join("\n");
    assert.match(p1toMany, /@relation\(fields: \[authorId\], references: \[id\]/);

    const typeormRel = snippets["TypeORM 1-to-Many Relationship"].body.join("\n");
    assert.match(typeormRel, /@OneToMany/);
    assert.match(typeormRel, /@ManyToOne/);

    const seqRel = snippets["Sequelize Many-to-Many Relationship"].body.join("\n");
    assert.match(seqRel, /belongsToMany/);
    assert.match(seqRel, /through:/);
  });

  it("verifies all snippet files are valid JSON and have prefixes and descriptions", async () => {
    const files = [
      "snippets/nodejs-snippets-ai.javascript.code-snippets",
      "snippets/nodejs-snippets-ai.typescript.code-snippets",
      "snippets/Node.code-snippets",
      "snippets/nodejs.code-snippets",
      "snippets/orm-odm.code-snippets",
      "snippets/file-upload.code-snippets",
      "snippets/redis-utilities.code-snippets",
      "snippets/generators.code-snippets",
      "snippets/pagination.code-snippets"
    ];

    for (const rel of files) {
      const content = await readFile(path.join(process.cwd(), rel), "utf8");
      const parsed = JSON.parse(content);
      const keys = Object.keys(parsed);
      assert.ok(keys.length > 0, `${rel} should contain snippets`);
      for (const [title, snippet] of Object.entries(parsed) as [string, any][]) {
        assert.ok(snippet.prefix, `${rel} -> "${title}" missing prefix`);
        assert.ok(snippet.body, `${rel} -> "${title}" missing body`);
        assert.ok(snippet.description, `${rel} -> "${title}" missing description`);
        assert.ok(Array.isArray(snippet.body), `${rel} -> "${title}" body must be an array`);
      }
    }
  });
});

describe("File Upload Snippets and Utilities", () => {
  it("validates file upload snippets in file-upload.code-snippets", async () => {
    const raw = await readFile(path.join(process.cwd(), "snippets/file-upload.code-snippets"), "utf8");
    const snippets = JSON.parse(raw);

    assert.ok(snippets["Multer Disk Storage Setup"]);
    assert.ok(snippets["Multer Memory Storage Setup"]);
    assert.ok(snippets["Express Single File Upload Route"]);
    assert.ok(snippets["Express Multiple Files Upload Route"]);
    assert.ok(snippets["AWS S3 v3 File Upload Helper"]);
    assert.ok(snippets["Cloudinary Stream Upload Helper"]);

    const disk = snippets["Multer Disk Storage Setup"].body.join("\n");
    assert.match(disk, /multer\.diskStorage/);
    assert.match(disk, /fileFilter/);
    assert.match(disk, /limits:/);

    const s3 = snippets["AWS S3 v3 File Upload Helper"].body.join("\n");
    assert.match(s3, /PutObjectCommand/);
    assert.match(s3, /S3Client/);
  });

  it("generates S3 upload utility in backend-utilities", () => {
    const generated = buildBackendUtilityFiles(["upload-s3", "upload"], "typescript", "esm");
    assert.ok(generated.files.has("src/utils/s3-upload.ts"));
    assert.ok(generated.files.has("src/middleware/upload.ts"));
    assert.ok(generated.dependencies["@aws-sdk/client-s3"]);
    assert.ok(generated.dependencies.multer);

    const s3Content = generated.files.get("src/utils/s3-upload.ts") ?? "";
    assert.match(s3Content, /import \{ S3Client, PutObjectCommand \}/);
    assert.match(s3Content, /export async function uploadToS3/);

    const transpile = ts.transpileModule(s3Content, {
      compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 }
    });
    assert.deepEqual(transpile.diagnostics, []);
  });
});

describe("Redis Snippets and Utilities", () => {
  it("validates Redis snippets in redis-utilities.code-snippets", async () => {
    const raw = await readFile(path.join(process.cwd(), "snippets/redis-utilities.code-snippets"), "utf8");
    const snippets = JSON.parse(raw);

    assert.ok(snippets["Redis Connection Client (ioredis)"]);
    assert.ok(snippets["Redis Idempotency Middleware"]);
    assert.ok(snippets["Redis Sliding Window Rate Limiter"]);
    assert.ok(snippets["Redis Cache Helper Functions"]);
    assert.ok(snippets["Redis Pub/Sub Subscriber and Publisher"]);

    const idemp = snippets["Redis Idempotency Middleware"].body.join("\n");
    assert.match(idemp, /idempotency-key/);
    assert.match(idemp, /"NX"/);
    assert.match(idemp, /409/);

    const rate = snippets["Redis Sliding Window Rate Limiter"].body.join("\n");
    assert.match(rate, /zremrangebyscore/);
    assert.match(rate, /X-RateLimit-Remaining/);
    assert.match(rate, /429/);

    const cache = snippets["Redis Cache Helper Functions"].body.join("\n");
    assert.match(cache, /getOrSet/);
    assert.match(cache, /delByPattern/);
  });

  it("generates Redis idempotency, rate-limiter, and cache utilities in TypeScript", () => {
    const generated = buildBackendUtilityFiles(
      ["redis-idempotency", "redis-rate-limiter", "redis-cache"],
      "typescript",
      "esm"
    );
    assert.ok(generated.files.has("src/config/redis.ts"));
    assert.ok(generated.files.has("src/middleware/idempotency.ts"));
    assert.ok(generated.files.has("src/middleware/rate-limiter.ts"));
    assert.ok(generated.files.has("src/utils/cache.ts"));
    assert.ok(generated.dependencies.ioredis);

    const idempContent = generated.files.get("src/middleware/idempotency.ts") ?? "";
    assert.match(idempContent, /export function idempotency/);
    assert.match(idempContent, /X-Cache-Lookup/);

    const rateContent = generated.files.get("src/middleware/rate-limiter.ts") ?? "";
    assert.match(rateContent, /export function rateLimiter/);
    assert.match(rateContent, /X-RateLimit-Limit/);

    const cacheContent = generated.files.get("src/utils/cache.ts") ?? "";
    assert.match(cacheContent, /export async function getOrSet/);
    assert.match(cacheContent, /export async function delByPattern/);

    for (const [file, content] of generated.files.entries()) {
      const transpile = ts.transpileModule(content, {
        compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 }
      });
      assert.deepEqual(transpile.diagnostics, [], `Transpilation failed for ${file}`);
    }
  });

  it("generates CommonJS versions of Redis utilities", () => {
    const generated = buildBackendUtilityFiles(
      ["redis-idempotency", "redis-rate-limiter", "redis-cache"],
      "javascript",
      "commonjs"
    );
    assert.ok(generated.files.has("src/config/redis.js"));
    assert.ok(generated.files.has("src/middleware/idempotency.js"));
    assert.ok(generated.files.has("src/middleware/rate-limiter.js"));
    assert.ok(generated.files.has("src/utils/cache.js"));

    const idempContent = generated.files.get("src/middleware/idempotency.js") ?? "";
    assert.match(idempContent, /module\.exports = \{ idempotency \}/);

    const rateContent = generated.files.get("src/middleware/rate-limiter.js") ?? "";
    assert.match(rateContent, /module\.exports = \{ rateLimiter \}/);

    const cacheContent = generated.files.get("src/utils/cache.js") ?? "";
    assert.match(cacheContent, /module\.exports = \{/);
    assert.match(cacheContent, /getOrSet,/);
  });
});

describe("Component Generator and Auto-Registration", () => {
  it("formats naming helpers properly", () => {
    assert.equal(toPascalCase("user-profile"), "UserProfile");
    assert.equal(toPascalCase("order_item"), "OrderItem");
    assert.equal(toCamelCase("user-profile"), "userProfile");
    assert.equal(toKebabCase("UserProfile"), "user-profile");
    assert.equal(toPlural("category"), "categories");
    assert.equal(toPlural("product"), "products");
    assert.equal(toPlural("bus"), "buses");
  });

  it("generates TypeScript controller and route", () => {
    const controller = generateControllerCode("product", { language: "typescript" });
    assert.match(controller, /export async function listProduct/);
    assert.match(controller, /export async function getProductById/);
    assert.match(controller, /export async function createProduct/);
    assert.match(controller, /export async function updateProduct/);
    assert.match(controller, /export async function deleteProduct/);

    const route = generateRouteCode("product", { language: "typescript" });
    assert.match(route, /import \{ Router \} from "express"/);
    assert.match(route, /router\.get\("\/", listProduct\)/);
    assert.match(route, /router\.delete\("\/:id", deleteProduct\)/);
    assert.match(route, /export default router;/);
  });

  it("generates CommonJS and ESM controllers and middlewares", () => {
    const cjsController = generateControllerCode("user", { language: "javascript", moduleSystem: "commonjs" });
    assert.match(cjsController, /module\.exports = \{/);
    assert.match(cjsController, /listUser,/);

    const esmController = generateControllerCode("user", { language: "javascript", moduleSystem: "esm" });
    assert.match(esmController, /export async function listUser/);

    const tsMw = generateMiddlewareCode("audit-log", { language: "typescript" });
    assert.match(tsMw, /export function auditLogMiddleware/);

    const cjsMw = generateMiddlewareCode("audit-log", { language: "javascript", moduleSystem: "commonjs" });
    assert.match(cjsMw, /module\.exports = \{ auditLogMiddleware \}/);
  });

  it("generates models for Mongoose, Prisma, TypeORM, and Sequelize", () => {
    const mongooseModel = generateModelCode("order", "mongoose", { language: "typescript" });
    assert.match(mongooseModel, /export interface IOrder extends Document/);
    assert.match(mongooseModel, /userId: \{/);
    assert.match(mongooseModel, /ref: "User"/);
    assert.match(mongooseModel, /mongoose\.model<IOrder>\("Order", OrderSchema\)/);

    const prismaModel = generateModelCode("order", "prisma");
    assert.match(prismaModel, /model Order \{/);
    assert.match(prismaModel, /userId\s+String/);
    assert.match(prismaModel, /user\s+User\s+@relation/);
    assert.match(prismaModel, /@@map\("orders"\)/);

    const typeormModel = generateModelCode("order", "typeorm", { language: "typescript" });
    assert.match(typeormModel, /@Entity\("orders"\)/);
    assert.match(typeormModel, /export class Order \{/);
    assert.match(typeormModel, /@PrimaryGeneratedColumn\("uuid"\)/);

    const sequelizeModel = generateModelCode("order", "sequelize", { language: "typescript" });
    assert.match(sequelizeModel, /export class Order extends Model/);
    assert.match(sequelizeModel, /public static initModel/);
    assert.match(sequelizeModel, /public static associate/);
  });

  it("generates a full resource with controller, route, middleware, and model", () => {
    const resource = generateComponent("resource", "payment", {
      language: "typescript",
      orm: "mongoose"
    });
    assert.equal(resource.files.length, 4);
    assert.equal(resource.name, "payment");
    assert.ok(resource.files.some(f => f.relativePath === "src/controllers/payment.controller.ts"));
    assert.ok(resource.files.some(f => f.relativePath === "src/routes/payment.routes.ts"));
    assert.ok(resource.files.some(f => f.relativePath === "src/middleware/payment.middleware.ts"));
    assert.ok(resource.files.some(f => f.relativePath === "src/models/payment.model.ts"));

    assert.equal(resource.registration?.type, "route");
    assert.equal(resource.registration?.importName, "paymentRoutes");
    assert.equal(resource.registration?.mountPath, "/api/payments");
  });

  it("auto-registers generated routes into Express server file", () => {
    const serverSource = `import express from "express";
const app = express();
app.use(express.json());
app.listen(3000);
`;
    const patched = patchExpressServer(
      serverSource,
      "./routes/payments.routes",
      "paymentRoutes",
      "/api/payments",
      true
    );
    assert.equal(patched.changed, true);
    assert.match(patched.content, /import paymentRoutes from "\.\/routes\/payments\.routes";/);
    assert.match(patched.content, /app\.use\("\/api\/payments", paymentRoutes\);/);
    assert.ok(patched.content.indexOf("app.use(\"/api/payments\"") < patched.content.indexOf("app.listen"));
  });

  it("auto-registers generated middleware into Express server file", () => {
    const serverSource = `import express from "express";
const app = express();
app.use(express.json());
app.listen(3000);
`;
    const patched = patchMiddlewareAutoReg(
      serverSource,
      "./middleware/audit-log.middleware",
      "auditLogMiddleware",
      true
    );
    assert.equal(patched.changed, true);
    assert.match(patched.content, /import \{ auditLogMiddleware \} from "\.\/middleware\/audit-log\.middleware";/);
    assert.match(patched.content, /app\.use\(auditLogMiddleware\(\)\);/);
    assert.ok(patched.content.indexOf("app.use(auditLogMiddleware())") < patched.content.indexOf("app.listen"));
  });

  it("parses CLI arguments correctly", () => {
    const args = parseCliArgs(["--type", "resource", "--name", "order", "--orm", "prisma", "--auto-register"]);
    assert.equal(args.type, "resource");
    assert.equal(args.name, "order");
    assert.equal(args.orm, "prisma");
    assert.equal(args.autoRegister, true);
  });
});

describe("Side Menu Tree View Manifest and Configuration", () => {
  it("verifies viewsContainers and views are contributed in package.json", async () => {
    const raw = await readFile(path.join(process.cwd(), "package.json"), "utf8");
    const manifest = JSON.parse(raw);

    // Activity Bar View Container
    assert.ok(manifest.contributes.viewsContainers?.activitybar);
    const container = manifest.contributes.viewsContainers.activitybar.find(
      (c: any) => c.id === "nodejs-snippets-ai-sidebar"
    );
    assert.ok(container, "Activity bar container nodejs-snippets-ai-sidebar must exist");
    assert.equal(container.icon, "resources/icon.svg");

    // Views registered under the container
    const views = manifest.contributes.views?.["nodejs-snippets-ai-sidebar"];
    assert.ok(views, "Views must be defined under nodejs-snippets-ai-sidebar");
    assert.equal(views.length, 3);

    const viewIds = views.map((v: any) => v.id);
    assert.ok(viewIds.includes("nodejs-snippets-ai.generatorsView"));
    assert.ok(viewIds.includes("nodejs-snippets-ai.projectActionsView"));
    assert.ok(viewIds.includes("nodejs-snippets-ai.snippetsExplorerView"));

    // Verify refresh button in view/title menu
    const titleMenu = manifest.contributes.menus?.["view/title"];
    assert.ok(titleMenu, "view/title menu must be contributed");
    assert.ok(titleMenu.some((m: any) => m.command === "nodejs-snippets-ai.refreshSideMenu"));
  });

  it("verifies extension registers all three tree data providers in extension.ts", async () => {
    const extensionSource = await readFile(path.join(process.cwd(), "src/extension.ts"), "utf8");
    assert.match(extensionSource, /registerTreeDataProvider\("nodejs-snippets-ai\.generatorsView"/);
    assert.match(extensionSource, /registerTreeDataProvider\("nodejs-snippets-ai\.projectActionsView"/);
    assert.match(extensionSource, /registerTreeDataProvider\("nodejs-snippets-ai\.snippetsExplorerView"/);
    assert.match(extensionSource, /GeneratorsTreeProvider/);
    assert.match(extensionSource, /ProjectActionsTreeProvider/);
    assert.match(extensionSource, /SnippetsExplorerTreeProvider/);
  });
});

describe("Prisma Model Schema Merging and Preservation", () => {
  const existingPrismaSchema = `generator client {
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

model Product {
  id          String   @id @default(uuid())
  name        String
  price       Float
  createdAt   DateTime @default(now())
}
`;

  it("preserves previous models when adding a new model to schema.prisma", () => {
    const merged = mergePrismaModel(existingPrismaSchema, "order");

    // Must still contain the original generator and datasource
    assert.match(merged, /provider = "prisma-client-js"/);
    assert.match(merged, /datasource db/);

    // MUST preserve existing models (User and Product)
    assert.match(merged, /model User \{/);
    assert.match(merged, /model Product \{/);
    assert.match(merged, /price\s+Float/);

    // MUST add the new Order model
    assert.match(merged, /model Order \{/);
    assert.match(merged, /@@map\("orders"\)/);

    // Order of appearance should have User and Product before Order
    const userIndex = merged.indexOf("model User");
    const productIndex = merged.indexOf("model Product");
    const orderIndex = merged.indexOf("model Order");
    assert.ok(userIndex < productIndex);
    assert.ok(productIndex < orderIndex);
  });

  it("creates a complete valid starter schema if no schema exists yet", () => {
    const fresh = mergePrismaModel("", "customer");
    assert.match(fresh, /generator client/);
    assert.match(fresh, /datasource db/);
    assert.match(fresh, /model User/);
    assert.match(fresh, /model Customer/);
  });

  it("updates existing model in place without duplicating it or altering other models", () => {
    const mergedOnce = mergePrismaModel(existingPrismaSchema, "product");
    // Should still have exactly 1 occurrence of model Product
    const matches = [...mergedOnce.matchAll(/model Product \{/g)];
    assert.equal(matches.length, 1);
    // User must still be present
    assert.match(mergedOnce, /model User \{/);
  });

  it("generateComponent integrates existing schema and preserves all previous models", () => {
    const result = generateComponent("model", "invoice", {
      orm: "prisma",
      existingPrismaSchema
    });

    assert.equal(result.files.length, 1);
    assert.equal(result.files[0].relativePath, "prisma/schema.prisma");

    const content = result.files[0].content;
    // Both previous models must be completely intact
    assert.match(content, /model User \{/);
    assert.match(content, /model Product \{/);
    assert.match(content, /model Invoice \{/);
  });
});

describe("Pagination Snippets and nd- Standardized Prefixes", () => {
  it("validates pagination snippets file contains full and list helpers", async () => {
    const raw = await readFile(path.join(process.cwd(), "snippets/pagination.code-snippets"), "utf8");
    const snippets = JSON.parse(raw);

    assert.ok(snippets["Full Rich Pagination Helper"]);
    assert.ok(snippets["Standard Normal Listing Query"]);

    const fullSnippet = snippets["Full Rich Pagination Helper"];
    const listSnippet = snippets["Standard Normal Listing Query"];

    const fullPrefixes = Array.isArray(fullSnippet.prefix) ? fullSnippet.prefix : [fullSnippet.prefix];
    const listPrefixes = Array.isArray(listSnippet.prefix) ? listSnippet.prefix : [listSnippet.prefix];

    assert.ok(fullPrefixes.some((p: string) => p.startsWith("nd-")));
    assert.ok(listPrefixes.some((p: string) => p.startsWith("nd-")));

    const fullBody = fullSnippet.body.join("\n");
    assert.match(fullBody, /totalPages/);
    assert.match(fullBody, /hasPrevPage/);
    assert.match(fullBody, /hasNextPage/);
    assert.match(fullBody, /hasMore/);
    assert.match(fullBody, /startIndex/);
    assert.match(fullBody, /endIndex/);
  });

  it("verifies package.json command titles start with nd- prefix", async () => {
    const raw = await readFile(path.join(process.cwd(), "package.json"), "utf8");
    const manifest = JSON.parse(raw);
    const commands = manifest.contributes.commands as Array<{ command: string; title: string }>;

    for (const cmd of commands) {
      assert.ok(
        cmd.title.startsWith("nd-"),
        `Command ${cmd.command} title "${cmd.title}" should start with 'nd-'`
      );
    }
  });

  it("verifies standardized nd- prefixes in core snippet files", async () => {
    const snippetFiles = [
      "snippets/pagination.code-snippets",
      "snippets/generators.code-snippets",
      "snippets/orm-odm.code-snippets",
      "snippets/file-upload.code-snippets",
      "snippets/redis-utilities.code-snippets"
    ];

    for (const rel of snippetFiles) {
      const content = await readFile(path.join(process.cwd(), rel), "utf8");
      const snippets = JSON.parse(content);
      for (const [title, snippet] of Object.entries(snippets) as [string, any][]) {
        const prefixes = Array.isArray(snippet.prefix) ? snippet.prefix : [snippet.prefix];
        const hasNd = prefixes.some((p: string) => p.startsWith("nd-"));
        assert.ok(hasNd, `${rel} -> "${title}" should have a prefix starting with 'nd-'`);
      }
    }
  });
});

describe("Controller Styles and Rich Pagination Engine", () => {
  it("generates flat controller with clean action handlers", () => {
    const tsFlat = generateControllerCode("order", { style: "flat", language: "typescript" });
    assert.match(tsFlat, /export async function getOrder/);
    assert.match(tsFlat, /export async function processOrder/);
    assert.doesNotMatch(tsFlat, /listOrder/);

    const jsFlat = generateControllerCode("order", { style: "flat", language: "javascript", moduleSystem: "commonjs" });
    assert.match(jsFlat, /async function getOrder/);
    assert.match(jsFlat, /async function processOrder/);
    assert.match(jsFlat, /module\.exports\s*=\s*\{\s*getOrder,\s*processOrder\s*\}/);
  });

  it("generates CRUD controller with full pagination metadata", () => {
    const tsCrud = generateControllerCode("order", { style: "crud", language: "typescript" });
    assert.match(tsCrud, /export async function listOrder/);
    assert.match(tsCrud, /export async function getOrderById/);
    assert.match(tsCrud, /export async function createOrder/);
    assert.match(tsCrud, /export async function updateOrder/);
    assert.match(tsCrud, /export async function deleteOrder/);

    // Rich pagination calculation
    assert.match(tsCrud, /const totalPages = Math\.ceil\(total \/ limit\) \|\| 1;/);
    assert.match(tsCrud, /const hasPrevPage = page > 1;/);
    assert.match(tsCrud, /const hasNextPage = page < totalPages;/);
    assert.match(tsCrud, /const prevPage = hasPrevPage \? page - 1 : null;/);
    assert.match(tsCrud, /const nextPage = hasNextPage \? page \+ 1 : null;/);
    assert.match(tsCrud, /const hasMore = skip \+ items\.length < total;/);
    assert.match(tsCrud, /const startIndex = total === 0 \? 0 : skip \+ 1;/);
    assert.match(tsCrud, /const endIndex = Math\.min\(skip \+ items\.length, total\);/);
    assert.match(tsCrud, /pagination: \{/);
  });

  it("generates controller with optional Swagger JSDoc and input validation", () => {
    const code = generateControllerCode("product", {
      style: "crud",
      language: "typescript",
      includeSwagger: true,
      includeValidation: true
    });

    assert.match(code, /@openapi/);
    assert.match(code, /\/api\/products:/);
    assert.match(code, /function validateProductInput/);
    assert.match(code, /const validated = validateProductInput\(req\.body\);/);
  });
});

describe("Route Mapping and Controller Binding", () => {
  it("generates route mapped to specific controller", () => {
    const mappedTs = generateRouteCode("order", {
      language: "typescript",
      controllerRelativePath: "../controllers/order.controller"
    });
    assert.match(mappedTs, /import\s*\{\s*listOrder,\s*getOrderById/);
    assert.match(mappedTs, /from "\.\.\/controllers\/order\.controller";/);
    assert.match(mappedTs, /router\.get\("\/", listOrder\);/);
  });

  it("generates standalone route without controller mapping", () => {
    const standalone = generateRouteCode("audit-log", {
      language: "typescript",
      controllerRelativePath: null
    });
    assert.doesNotMatch(standalone, /from "\.\.\/controllers/);
    assert.match(standalone, /router\.get\("\/", \(req: Request, res: Response\)/);
    assert.match(standalone, /AuditLog list endpoint/);
  });

  it("generates flat route with flat controller bindings", () => {
    const flatRoute = generateRouteCode("webhook", {
      language: "typescript",
      style: "flat",
      controllerRelativePath: "../controllers/webhook.controller"
    });
    assert.match(flatRoute, /import \{ getWebhook, processWebhook \} from "\.\.\/controllers\/webhook\.controller";/);
    assert.match(flatRoute, /router\.get\("\/", getWebhook\);/);
    assert.match(flatRoute, /router\.post\("\/process", processWebhook\);/);
  });
});

describe("Automatic Database and ORM Detection", () => {
  it("detects Prisma from @prisma/client or prisma dependency", () => {
    assert.equal(detectProjectOrm({ "@prisma/client": "^5.0.0" }), "prisma");
    assert.equal(detectProjectOrm({ prisma: "^5.0.0" }), "prisma");
  });

  it("detects Mongoose from mongoose dependency", () => {
    assert.equal(detectProjectOrm({ mongoose: "^8.0.0" }), "mongoose");
  });

  it("detects TypeORM from typeorm dependency", () => {
    assert.equal(detectProjectOrm({ typeorm: "^0.3.0" }), "typeorm");
  });

  it("detects Sequelize from sequelize dependency", () => {
    assert.equal(detectProjectOrm({ sequelize: "^6.0.0" }), "sequelize");
  });

  it("detects ORM/ODM from detected database driver fallback", () => {
    assert.equal(detectProjectOrm({}, "mongodb"), "mongoose");
    assert.equal(detectProjectOrm({}, "postgresql"), "prisma");
    assert.equal(detectProjectOrm({}, "mysql"), "prisma");
    assert.equal(detectProjectOrm({}), undefined);
  });
});

describe("Swagger OpenAPI Setup and Server Patching", () => {
  it("generates TypeScript Swagger configuration", () => {
    const tsSwagger = generateSwaggerConfig("typescript", "esm");
    assert.match(tsSwagger, /import swaggerJSDoc from "swagger-jsdoc";/);
    assert.match(tsSwagger, /import swaggerUi from "swagger-ui-express";/);
    assert.match(tsSwagger, /app\.use\("\/api-docs", swaggerUi\.serve, swaggerUi\.setup\(swaggerSpec\)\);/);
  });

  it("generates CommonJS Swagger configuration", () => {
    const cjsSwagger = generateSwaggerConfig("javascript", "commonjs");
    assert.match(cjsSwagger, /require\("swagger-jsdoc"\)/);
    assert.match(cjsSwagger, /require\("swagger-ui-express"\)/);
    assert.match(cjsSwagger, /module\.exports = \{ swaggerSpec, setupSwagger \};/);
  });

  it("patches Express server with Swagger setup idempotently", () => {
    const server = `import express from "express";
const app = express();
app.use(express.json());
app.listen(3000);
`;
    const patched = patchExpressSwagger(server, "./config/swagger", true);
    assert.ok(patched.changed);
    assert.match(patched.content, /import \{ setupSwagger \} from "\.\/config\/swagger";/);
    assert.match(patched.content, /setupSwagger\(app\);/);

    // Idempotent: patching again returns changed = false
    const repatched = patchExpressSwagger(patched.content, "./config/swagger", true);
    assert.equal(repatched.changed, false);
  });

  it("finds existing controllers in workspace", async () => {
    const controllers = await findExistingControllers(process.cwd());
    assert.ok(Array.isArray(controllers));
  });
});

describe("Notification Email Utility & Full Auth Verification Flow", () => {
  it("generates TypeScript email service with notification, verification, and reset helpers", () => {
    const generated = buildBackendUtilityFiles(["email"], "typescript", "esm");
    const emailService = generated.files.get("src/services/email.service.ts") ?? "";

    assert.match(emailService, /async function sendNotificationEmail/);
    assert.match(emailService, /async function sendVerificationEmail/);
    assert.match(emailService, /async function sendPasswordResetEmail/);
    assert.match(emailService, /renderHtmlLayout/);
    assert.match(emailService, /token-box/);
  });

  it("generates CommonJS email service with notification, verification, and reset helpers", () => {
    const generated = buildBackendUtilityFiles(["email"], "javascript", "commonjs");
    const emailService = generated.files.get("src/services/email.service.js") ?? "";

    assert.match(emailService, /async function sendNotificationEmail/);
    assert.match(emailService, /async function sendVerificationEmail/);
    assert.match(emailService, /async function sendPasswordResetEmail/);
    assert.match(emailService, /sendNotificationEmail,/);
    assert.match(emailService, /sendVerificationEmail,/);
    assert.match(emailService, /sendPasswordResetEmail/);
  });

  it("generates full auth flow with signup, email verification, forgot & reset password", () => {
    const files = buildFullProjectFiles({
      architecture: "mvc",
      database: "mongoose",
      language: "typescript"
    });

    const controller = files.get("src/controllers/auth.controller.ts") ?? "";
    assert.match(controller, /async function register/);
    assert.match(controller, /async function verifyEmail/);
    assert.match(controller, /async function resendVerification/);
    assert.match(controller, /async function login/);
    assert.match(controller, /async function forgotPassword/);
    assert.match(controller, /async function resetPassword/);
    assert.match(controller, /export \{ register, login, verifyEmail/);

    const routes = files.get("src/routes/auth.routes.ts") ?? "";
    assert.match(routes, /router\.post\("\/register"/);
    assert.match(routes, /router\.get\("\/verify-email"/);
    assert.match(routes, /router\.post\("\/verify-email"/);
    assert.match(routes, /router\.post\("\/resend-verification"/);
    assert.match(routes, /router\.post\("\/forgot-password"/);
    assert.match(routes, /router\.post\("\/reset-password"/);

    const service = files.get("src/services/auth.service.ts") ?? "";
    assert.match(service, /verificationToken/);
    assert.match(service, /async function verifyEmail/);
    assert.match(service, /async function resendVerification/);
    assert.match(service, /async function forgotPassword/);
    assert.match(service, /async function resetPassword/);
    assert.match(service, /resetPasswordToken/);

    const userModel = files.get("src/models/user.model.ts") ?? "";
    assert.match(userModel, /isVerified/);
    assert.match(userModel, /verificationToken/);
    assert.match(userModel, /resetPasswordToken/);
  });

  it("contains new email and auth snippets in generators.code-snippets", async () => {
    const raw = await readFile(path.join(process.cwd(), "snippets/generators.code-snippets"), "utf8");
    const snippets = JSON.parse(raw);

    assert.ok(snippets["Notification Email Sender"]);
    assert.ok(snippets["Signup Email Verification Confirmation Helper"]);
    assert.ok(snippets["Password Reset Email Helper"]);
    assert.ok(snippets["Complete Auth Controller with Email Verification & Password Reset"]);

    const notifyPrefixes = snippets["Notification Email Sender"].prefix;
    assert.ok(notifyPrefixes.includes("nd-email-notify"));

    const verifyPrefixes = snippets["Signup Email Verification Confirmation Helper"].prefix;
    assert.ok(verifyPrefixes.includes("nd-email-verify"));

    const resetPrefixes = snippets["Password Reset Email Helper"].prefix;
    assert.ok(resetPrefixes.includes("nd-email-reset"));

    const authFullPrefixes = snippets["Complete Auth Controller with Email Verification & Password Reset"].prefix;
    assert.ok(authFullPrefixes.includes("nd-auth-full"));
  });
});

describe("All Backend Utilities & Left Menu Generation", () => {
  it("defines all 11 backend utilities and builds full suite in TypeScript", () => {
    const { ALL_BACKEND_UTILITIES } = require("../generator/backend-utilities");
    assert.equal(ALL_BACKEND_UTILITIES.length, 11);
    assert.ok(ALL_BACKEND_UTILITIES.includes("redis"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("redis-idempotency"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("redis-rate-limiter"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("redis-cache"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("upload"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("upload-s3"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("email"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("logger"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("slow-query"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("error-handler"));
    assert.ok(ALL_BACKEND_UTILITIES.includes("swagger"));

    const generated = buildBackendUtilityFiles(ALL_BACKEND_UTILITIES, "typescript", "esm");
    assert.ok(generated.files.has("src/config/redis.ts"));
    assert.ok(generated.files.has("src/middleware/idempotency.ts"));
    assert.ok(generated.files.has("src/middleware/rate-limiter.ts"));
    assert.ok(generated.files.has("src/utils/cache.ts"));
    assert.ok(generated.files.has("src/middleware/upload.ts"));
    assert.ok(generated.files.has("src/utils/s3-upload.ts"));
    assert.ok(generated.files.has("src/services/email.service.ts"));
    assert.ok(generated.files.has("src/config/logger.ts"));
    assert.ok(generated.files.has("src/utils/slow-query.ts"));
    assert.ok(generated.files.has("src/middleware/Node-error-handler.ts"));
    assert.ok(generated.files.has("src/config/swagger.ts"));

    for (const [file, content] of generated.files.entries()) {
      const transpile = ts.transpileModule(content, {
        compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 }
      });
      assert.deepEqual(transpile.diagnostics, [], `Transpile diagnostic failed for ${file}`);
    }
  });

  it("builds all 11 backend utilities in CommonJS JavaScript", () => {
    const { ALL_BACKEND_UTILITIES } = require("../generator/backend-utilities");
    const generated = buildBackendUtilityFiles(ALL_BACKEND_UTILITIES, "javascript", "commonjs");
    assert.ok(generated.files.has("src/config/redis.js"));
    assert.ok(generated.files.has("src/middleware/idempotency.js"));
    assert.ok(generated.files.has("src/middleware/rate-limiter.js"));
    assert.ok(generated.files.has("src/utils/cache.js"));
    assert.ok(generated.files.has("src/middleware/upload.js"));
    assert.ok(generated.files.has("src/utils/s3-upload.js"));
    assert.ok(generated.files.has("src/services/email.service.js"));
    assert.ok(generated.files.has("src/config/logger.js"));
    assert.ok(generated.files.has("src/utils/slow-query.js"));
    assert.ok(generated.files.has("src/middleware/Node-error-handler.js"));
    assert.ok(generated.files.has("src/config/swagger.js"));
  });

  it("safely patches TypeScript servers declaring app with explicit types", () => {
    const { patchExpressMiddleware, patchExpressSwagger } = require("../generator/patch-server");
    const typedServer = [
      'import express, { type Express, type Application } from "express";',
      'const app: Express = express();',
      'app.use(express.json());',
      'app.listen(3000);'
    ].join("\n");

    const withLogger = patchExpressMiddleware(typedServer, "./config/logger", "httpLogger", "first", true);
    assert.equal(withLogger.changed, true);
    assert.match(withLogger.content, /import \{ httpLogger \} from "\.\/config\/logger";/);
    assert.match(withLogger.content, /app\.use\(httpLogger\);/);

    const withSwagger = patchExpressSwagger(typedServer, "./config/swagger", true);
    assert.equal(withSwagger.changed, true);
    assert.match(withSwagger.content, /setupSwagger\(app\);/);

    const appServer = [
      'import express, { type Application } from "express";',
      'const app: Application = express();',
      'app.listen(3000);'
    ].join("\n");
    const withRoute = patchExpressServer(appServer, "./routes/user.routes", "userRoutes", "/api/users", true);
    assert.equal(withRoute.changed, true);
    assert.match(withRoute.content, /app\.use\("\/api\/users", userRoutes\);/);
  });

  it("provides direct utility generator actions in left menu tree provider and package.json", async () => {
    const sidebarContent = await readFile(path.join(process.cwd(), "src/views/sidebar-provider.ts"), "utf8");
    assert.match(sidebarContent, /Generate All Utilities \(11-in-1\)/);
    assert.match(sidebarContent, /Add Backend Utilities \(Selective\)/);
    assert.match(sidebarContent, /nodejs-snippets-ai\.addAllUtilities/);

    const manifestRaw = await readFile(path.join(process.cwd(), "package.json"), "utf8");
    const manifest = JSON.parse(manifestRaw);
    const commandIds = manifest.contributes.commands.map((c: any) => c.command);
    assert.ok(commandIds.includes("nodejs-snippets-ai.addAllUtilities"));
    assert.ok(commandIds.includes("nodejs-snippets-ai.addUtilities"));
  });
});

describe("Service Component Generator", () => {
  it("generates TypeScript service class with CRUD methods", () => {
    const res = generateComponent("service", "billing-invoice", { language: "typescript" });
    assert.equal(res.componentType, "service");
    assert.equal(res.files[0].relativePath, "src/services/billing-invoice.service.ts");
    assert.match(res.files[0].content, /export class BillingInvoiceService/);
    assert.match(res.files[0].content, /export const billingInvoiceService = new BillingInvoiceService\(\);/);
    assert.match(res.files[0].content, /async findAll\(/);
    assert.match(res.files[0].content, /async create\(/);
  });

  it("generates JavaScript CommonJS and ESM service modules", () => {
    const cjs = generateComponent("service", "payment", { language: "javascript", moduleSystem: "commonjs" });
    assert.equal(cjs.files[0].relativePath, "src/services/payment.service.js");
    assert.match(cjs.files[0].content, /module\.exports = \{ PaymentService, paymentService \};/);

    const esm = generateComponent("service", "payment", { language: "javascript", moduleSystem: "esm" });
    assert.match(esm.files[0].content, /export \{ PaymentService, paymentService \};/);
    assert.match(esm.files[0].content, /export default paymentService;/);
  });
});

describe("CLI bin/generate.js End-to-End", () => {
  it("prints help and generates all component types via CLI", async () => {
    const { execFileSync } = await import("node:child_process");
    const { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } = await import("node:fs");
    const os = await import("node:os");

    const cliPath = path.join(process.cwd(), "bin", "generate.js");
    const helpOut = execFileSync(process.execPath, [cliPath, "--help"], { encoding: "utf8" });
    assert.match(helpOut, /Node\.js Backend Component Generator/);
    assert.match(helpOut, /service/);

    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "node-gen-cli-"));
    try {
      writeFileSync(
        path.join(tmpDir, "package.json"),
        JSON.stringify({ name: "cli-test", type: "commonjs", dependencies: { express: "^4.18.0" } })
      );
      writeFileSync(
        path.join(tmpDir, "app.js"),
        'const express = require("express");\nconst app = express();\napp.use(express.json());\napp.listen(3000);\n'
      );

      execFileSync(process.execPath, [cliPath, "--type", "controller", "--name", "product"], { cwd: tmpDir });
      assert.ok(existsSync(path.join(tmpDir, "src/controllers/product.controller.js")));

      execFileSync(process.execPath, [cliPath, "--type", "model", "--name", "order", "--orm", "prisma"], { cwd: tmpDir });
      assert.ok(existsSync(path.join(tmpDir, "prisma/schema.prisma")));

      execFileSync(process.execPath, [cliPath, "--type", "service", "--name", "billing"], { cwd: tmpDir });
      assert.ok(existsSync(path.join(tmpDir, "src/services/billing.service.js")));

      execFileSync(process.execPath, [cliPath, "--type", "route", "--name", "product", "--auto-register"], { cwd: tmpDir });
      assert.ok(existsSync(path.join(tmpDir, "src/routes/product.routes.js")));

      execFileSync(process.execPath, [cliPath, "--type", "middleware", "--name", "request-logger", "--auto-register"], { cwd: tmpDir });
      assert.ok(existsSync(path.join(tmpDir, "src/middleware/request-logger.middleware.js")));

      execFileSync(process.execPath, [cliPath, "--type", "resource", "--name", "payment", "--orm", "mongoose", "--auto-register"], { cwd: tmpDir });
      assert.ok(existsSync(path.join(tmpDir, "src/controllers/payment.controller.js")));
      assert.ok(existsSync(path.join(tmpDir, "src/models/payment.model.js")));
      assert.ok(existsSync(path.join(tmpDir, "src/routes/payment.routes.js")));

      const appContent = readFileSync(path.join(tmpDir, "app.js"), "utf8");
      assert.match(appContent, /productRoutes/);
      assert.match(appContent, /requestLoggerMiddleware/);
      assert.match(appContent, /paymentRoutes/);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("All Snippet Files Integrity", () => {
  it("verifies every snippet in every .code-snippets file has valid prefix, body, and description", async () => {
    const { readdirSync } = await import("node:fs");
    const snippetsDir = path.join(process.cwd(), "snippets");
    const files = readdirSync(snippetsDir).filter((f) => f.endsWith(".code-snippets"));
    assert.ok(files.length >= 8);

    for (const file of files) {
      const raw = await readFile(path.join(snippetsDir, file), "utf8");
      const parsed = JSON.parse(raw) as Record<string, { prefix?: string | string[]; body?: string | string[]; description?: string }>;
      const entries = Object.entries(parsed);
      assert.ok(entries.length > 0, `${file} should not be empty`);

      for (const [name, snippet] of entries) {
        assert.ok(snippet.prefix, `${file} -> ${name} missing prefix`);
        assert.ok(snippet.body && (Array.isArray(snippet.body) ? snippet.body.length > 0 : snippet.body.length > 0), `${file} -> ${name} missing body`);
        assert.ok(snippet.description, `${file} -> ${name} missing description`);
      }
    }
  });
});

describe("Marketplace & Extension Manifest Readiness", () => {
  it("verifies package.json has required marketplace metadata and valid contributes", async () => {
    const raw = await readFile(path.join(process.cwd(), "package.json"), "utf8");
    const pkg = JSON.parse(raw);

    assert.ok(pkg.name && pkg.displayName && pkg.description && pkg.version);
    assert.ok(pkg.publisher && pkg.license);
    assert.ok(pkg.repository?.url && pkg.homepage && pkg.bugs?.url);
    assert.ok(pkg.galleryBanner?.color && pkg.galleryBanner?.theme);
    assert.ok(Array.isArray(pkg.keywords) && pkg.keywords.length >= 10);
    assert.ok(Array.isArray(pkg.categories) && pkg.categories.includes("Snippets"));
    assert.ok(pkg.engines?.vscode && pkg.main);
    assert.ok(Array.isArray(pkg.activationEvents) && pkg.activationEvents.length > 0);
  });
});
