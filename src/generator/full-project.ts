import * as path from "node:path";

export type ProjectLanguage = "javascript" | "typescript";
export type ProjectArchitecture = "mvc" | "feature" | "layered";
export type ProjectDatabase = "mongoose" | "mysql2" | "pg" | "typeorm" | "typeorm-mysql" | "prisma";

export interface ProjectOptions {
  architecture: ProjectArchitecture;
  database: ProjectDatabase;
  language: ProjectLanguage;
  moduleSystem?: "commonjs" | "esm";
}

export interface GeneratedModule {
  files: Map<string, string>;
  mountPath: string;
  routeFile: string;
  routeName: string;
}

export interface GeneratedAuth {
  files: Map<string, string>;
  routeFile: string;
  routeName: string;
  mountPath: string;
}

export function buildEnvironmentFile(
  database: ProjectDatabase,
  port: number,
  databaseUrl: string,
  corsOrigin: string,
  jwtSecret: string
): string {
  return `PORT=${port}\nCORS_ORIGIN=${corsOrigin}\nJWT_SECRET=${jwtSecret}\nJWT_EXPIRES_IN=15m\nDATABASE_URL=${databaseUrl}\n`;
}

interface Layout {
  itemController: string;
  itemRepository: string;
  itemRoutes: string;
  itemService: string;
  authController: string;
  authRepository: string;
  authRoutes: string;
  authService: string;
  authMiddleware: string;
}

export function buildFullProjectFiles(options: ProjectOptions): Map<string, string> {
  const extension = options.language === "typescript" ? "ts" : "js";
  const layout = getLayout(options.architecture, extension);
  const files = new Map<string, string>();

  files.set("package.json", json(packageManifest(options)));
  files.set(".gitignore", ".env\nnode_modules/\ndist/\n");
  files.set(".env.example", envExample(options.database));
  files.set("README.md", readme(options));
  files.set("src/server." + extension, serverFile(extension));
  files.set("src/app." + extension, appFile(extension, layout));
  files.set("src/config/database." + extension, databaseFile(options.database, extension));
  files.set("src/utils/async-handler." + extension, asyncHandlerFile(extension));
  files.set("src/middleware/error-handler." + extension, errorHandlerFile(extension));
  files.set(layout.itemController, itemControllerFile(extension, layout));
  files.set(layout.itemService, itemServiceFile(extension, layout));
  files.set(layout.itemRepository, itemRepositoryFile(options.database, extension, layout));
  files.set(layout.itemRoutes, itemRoutesFile(extension, layout));
  files.set(layout.authController, authControllerFile(extension, layout));
  files.set(layout.authService, authServiceFile(extension, layout));
  files.set(layout.authRepository, authRepositoryFile(options.database, extension, layout));
  files.set(layout.authRoutes, authRoutesFile(extension, layout));
  files.set(layout.authMiddleware, authMiddlewareFile(extension));

  if (options.database === "mongoose") {
    files.set("src/models/item.model." + extension, mongooseItemModel(extension));
    files.set("src/models/user.model." + extension, mongooseUserModel(extension));
  } else if (isTypeormDatabase(options.database)) {
    files.set("src/models/item.entity." + extension, typeormItemEntity(options.database));
    files.set("src/models/user.entity." + extension, typeormUserEntity(options.database));
    files.set("src/migrations/InitialSchema." + extension, typeormInitialMigration(options.database));
  } else if (options.database === "prisma") {
    files.set("prisma/schema.prisma", prismaSchema);
  }

  if (options.language === "typescript") {
    files.set("tsconfig.json", tsconfig);
    for (const [file, contents] of files) {
      if (file.endsWith(".ts")) files.set(file, toTypeScriptFile(file, contents, options.database));
    }
  }
  return files;
}

export function buildCrudModuleFiles(rawName: string, options: ProjectOptions): GeneratedModule {
  const name = normalizeModuleName(rawName);
  const plural = name.endsWith("s") ? name : name + "s";
  const pascal = name.split(/[-_]/).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join("");
  const extension = options.language === "typescript" ? "ts" : "js";
  const layout = getLayout(options.architecture, extension);
  const allFiles = buildFullProjectFiles(options);
  const itemPaths = [layout.itemController, layout.itemService, layout.itemRepository, layout.itemRoutes];
  if (options.database === "mongoose") itemPaths.push("src/models/item.model." + extension);
  if (isTypeormDatabase(options.database)) itemPaths.push("src/models/item.entity." + extension);

  const files = new Map<string, string>();
  for (const itemPath of itemPaths) {
    const contents = allFiles.get(itemPath);
    if (contents === undefined) throw new Error(`Missing template file: ${itemPath}`);
    const targetPath = itemPath
      .replace(/items/g, plural)
      .replace(/item(?=\.)/g, name);
    let targetContents = contents
      .replace(/ItemModel/g, `${pascal}Model`)
      .replace(/\bItemDocument\b/g, `${pascal}Document`)
      .replace(/\bItemEntity\b/g, `${pascal}Entity`)
      .replace(/\bItem\b/g, pascal)
      .replace(/\bitems\b/g, plural)
      .replace(/\bitem\b/g, name);
    if (options.moduleSystem === "esm") targetContents = toEsm(targetContents);
    if (options.database === "mysql2" || options.database === "pg" || isTypeormDatabase(options.database)) {
      targetContents = addModuleTableInitialization(targetContents, options.database, plural);
    }
    files.set(targetPath, targetContents);
  }

  return {
    files,
    routeFile: layout.itemRoutes.replace(/items/g, plural),
    routeName: `${plural.split(/[-_]/).map((part, index) =>
      index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
    ).join("")}Routes`,
    mountPath: `/api/${plural}`
  };
}

export function buildAuthFiles(options: ProjectOptions): GeneratedAuth {
  const extension = options.language === "typescript" ? "ts" : "js";
  const layout = getLayout(options.architecture, extension);
  const allFiles = buildFullProjectFiles(options);
  const paths = [
    layout.authController,
    layout.authService,
    layout.authRepository,
    layout.authRoutes,
    layout.authMiddleware
  ];
  if (options.database === "mongoose") paths.push("src/models/user.model." + extension);
  if (isTypeormDatabase(options.database)) paths.push("src/models/user.entity." + extension);
  const files = new Map<string, string>();
  for (const filePath of paths) {
    const contents = allFiles.get(filePath);
    if (contents === undefined) throw new Error(`Missing auth template file: ${filePath}`);
    files.set(filePath, options.moduleSystem === "esm" ? toEsm(contents) : contents);
  }
  return {
    files,
    routeFile: layout.authRoutes,
    routeName: "authRoutes",
    mountPath: "/api/auth"
  };
}

function addModuleTableInitialization(
  contents: string,
  database: ProjectDatabase,
  tableName: string
): string {
  const isMysql = isMysqlDatabase(database);
  const idType = isMysql ? "CHAR(36)" : "UUID";
  const createTable = `let moduleTableReady;
async function ensureModuleTable() {
  if (!moduleTableReady) {
    moduleTableReady = database.query(\`CREATE TABLE IF NOT EXISTS ${tableName} (
      id ${idType} PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status VARCHAR(20) NOT NULL DEFAULT 'active',
      owner_id ${idType} NOT NULL,
      created_at ${isMysql ? "TIMESTAMP DEFAULT CURRENT_TIMESTAMP" : "TIMESTAMPTZ NOT NULL DEFAULT NOW()"},
      updated_at ${isMysql ? "TIMESTAMP DEFAULT CURRENT_TIMESTAMP" : "TIMESTAMPTZ NOT NULL DEFAULT NOW()"}
    )\`);
  }
  await moduleTableReady;
}

`;
  const marker = /async function query\([^\n]*\)(?:\s*:\s*Promise<Record<string, unknown>\[\]>)?\s*\{/;
  const queryFunction = marker.exec(contents)?.[0];
  if (!queryFunction) return contents;
  let updated = contents.replace(marker, createTable + queryFunction);
  updated = updated.replace(
    /async function (listItems|findItemById|createItem|updateItem|deleteItem)\(([^)]*)\) \{/g,
    "async function $1($2) {\n  await ensureModuleTable();"
  );
  return updated;
}

export function normalizeModuleName(rawName: string): string {
  const normalized = rawName.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(normalized)) {
    throw new Error("Module names must be 2-40 characters, start with a letter, and contain only letters, numbers, or hyphens.");
  }
  return normalized;
}

function isMysqlDatabase(database: ProjectDatabase): boolean {
  return database === "mysql2" || database === "typeorm-mysql";
}

function isTypeormDatabase(database: ProjectDatabase): boolean {
  return database === "typeorm" || database === "typeorm-mysql";
}

function toEsm(source: string): string {
  let output = source.replace(/require\("dotenv"\)\.config\(\);/, 'import "dotenv/config";');
  output = output.replace(
    /^\s*const \{\s*([^}]+)\s*\} = require\("([^"]+)"\);$/gm,
    (_match, imports: string, specifier: string) =>
      `import { ${imports.trim().split(/\s*,\s*/).filter(Boolean).join(", ")} } from "${specifier}";`
  );
  output = output.replace(
    /^\s*const ([A-Za-z_$][\w$]*) = require\("([^"]+)"\);$/gm,
    (_match, name: string, specifier: string) => moduleImport(name, specifier)
  );
  output = output.replace(/module\.exports = \{\s*([^}]+)\s*\};/g, (_match, exports: string) => {
    const entries = splitTopLevelComma(exports);
    if (entries.length === 1 && /^[A-Za-z_$][\w$]*\s*:/.test(entries[0])) {
      const [name, ...value] = entries[0].split(":");
      return `export const ${name.trim()} = ${value.join(":").trim()};`;
    }
    return `export { ${entries.map(entry => {
      const alias = /^([A-Za-z_$][\w$]*)\s*:\s*([A-Za-z_$][\w$]*)$/.exec(entry);
      return alias ? `${alias[2]} as ${alias[1]}` : entry;
    }).join(", ")} };`;
  });
  output = output.replace(/module\.exports = ([A-Za-z_$][\w$]*);/g, "export default $1;");
  output = output.replace(/from "(\.\.?\/[^"]+)"/g, (_match, specifier: string) =>
    `from "${/\.(?:js|mjs|cjs|json|node)$/i.test(specifier) ? specifier : specifier + ".js"}"`
  );
  return output;
}

function toTypeScriptFile(file: string, source: string, database: ProjectDatabase): string {
  let output = source.replace(/require\("dotenv"\)\.config\(\);/, 'import "dotenv/config";');
  output = output.replace(/^require\("([^"]+)"\);$/gm, 'import "$1";');
  output = output.replace(
    /^\s*const \{\s*([^}]+)\s*\} = require\("([^"]+)"\);$/gm,
    'import { $1 } from "$2";'
  );
  output = output.replace(
    /^\s*const ([A-Za-z_$][\w$]*) = require\("([^"]+)"\);$/gm,
    (_match, name: string, specifier: string) => moduleImport(name, specifier)
  );
  output = output.replace(/module\.exports = \{\s*([^}]+)\s*\};/g, (_match, exports: string) => {
    const entries = splitTopLevelComma(exports);
    if (entries.length === 1 && /^[A-Za-z_$][\w$]*\s*:/.test(entries[0])) {
      const [name, ...value] = entries[0].split(":");
      return `export const ${name.trim()} = ${value.join(":").trim()};`;
    }
    return `export { ${entries.map(entry => {
      const alias = /^([A-Za-z_$][\w$]*)\s*:\s*([A-Za-z_$][\w$]*)$/.exec(entry);
      return alias ? `${alias[2]} as ${alias[1]}` : entry;
    }).join(", ")} };`;
  });
  output = output.replace(/module\.exports = ([A-Za-z_$][\w$]*);/g, "export default $1;");

  if (/\/(?:controllers|features\/[^/]+)\/[^/]*controller\.ts$/.test(file)) {
    output = 'import type { Request, Response, NextFunction } from "express";\n' + output;
    output = output.replace(
      /async function (list|getById|create|update|remove|register|login|verifyEmail|resendVerification|forgotPassword|resetPassword)\(req, res, next\) \{/g,
      "async function $1(req: Request, res: Response, next: NextFunction): Promise<void> {"
    );
    output = output.replace(
      /async function (list|getById|create|update|remove|register|login|verifyEmail|resendVerification|forgotPassword|resetPassword)\(req, res\) \{/g,
      "async function $1(req: Request, res: Response): Promise<void> {"
    );
  }
  if (file.endsWith("/auth.middleware.ts")) {
    output = 'import type { Request, Response, NextFunction } from "express";\n' + output;
    output = output.replace(
      "function requireAuth(req, res, next) {",
      "function requireAuth(req: Request, res: Response, next: NextFunction): void {"
    );
    output = output.replace(
      "return function roleGuard(req, res, next) {",
      "return function roleGuard(req: Request, res: Response, next: NextFunction): void {"
    );
    output = output.replace(
      "return (req, res, next) =>",
      "return (req: Request, res: Response, next: NextFunction): void =>"
    );
  }
  if (file.endsWith("/error-handler.ts")) {
    output = 'import type { Request, Response, NextFunction } from "express";\n' + output;
    output = output.replace(
      "function errorHandler(error, req, res, next) {",
      "function errorHandler(error: Error & { statusCode?: number; status?: number }, req: Request, res: Response, next: NextFunction): void {"
    );
  }
  if (file.endsWith("/app.ts")) {
    output = output.replace('import express from "express";', 'import express, { type Express } from "express";');
    output = output.replace("function createApp() {", "function createApp(): Express {");
  }
  if (file.endsWith(".repository.ts") && source.includes("function accessFilter(auth) {")) {
    output = output.replace(
      "function accessFilter(auth) {",
      "function accessFilter(auth: { id: string; role: string }): { ownerId?: string; status?: string; $or?: Array<{ name?: RegExp; description?: RegExp }> } {"
    );
  }
  if (file.endsWith(".repository.ts") && (database === "mysql2" || database === "pg")) {
    output = output.replace(
      "async function query(sql, params) {",
      "async function query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]> {"
    );
    if (database === "mysql2") {
      output = output.replace(
        "return result[0];",
        "return Array.isArray(result[0]) ? result[0] : [];"
      );
      output = output.replace(
        "return result.affectedRows > 0;",
        "return !Array.isArray(result) && result.affectedRows > 0;"
      );
    }
  }
  if (file.endsWith("/item.entity.ts")) {
    output = output.replace(
      'import { EntitySchema } from "typeorm";',
      `import { EntitySchema } from "typeorm";

export interface ItemEntity {
  id: string;
  name: string;
  description: string;
  status: "active" | "archived";
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}`
    );
    output = output.replace("new EntitySchema({", "new EntitySchema<ItemEntity>({");
  }
  if (file.endsWith("/user.entity.ts")) {
    output = output.replace(
      'import { EntitySchema } from "typeorm";',
      `import { EntitySchema } from "typeorm";

export interface UserEntity {
  id: string;
  email: string;
  passwordHash: string;
  role: "user" | "admin";
  isVerified?: boolean;
  verificationToken?: string | null;
  verificationTokenExpires?: Date | null;
  resetPasswordToken?: string | null;
  resetPasswordExpires?: Date | null;
  createdAt: Date;
}`
    );
    output = output.replace("new EntitySchema({", "new EntitySchema<UserEntity>({");
  }
  if (file.endsWith("/item.model.ts")) {
    output = output.replace(
      'import mongoose from "mongoose";',
      'import mongoose from "mongoose";\n\nexport interface ItemDocument {\n  name: string;\n  description: string;\n  status: "active" | "archived";\n  ownerId: mongoose.Types.ObjectId;\n  createdAt: Date;\n  updatedAt: Date;\n}'
    );
    output = output.replace("new mongoose.Schema({", "new mongoose.Schema<ItemDocument>({");
  }
  if (file.endsWith("/user.model.ts")) {
    output = output.replace(
      'import mongoose from "mongoose";',
      'import mongoose from "mongoose";\n\nexport interface UserDocument {\n  email: string;\n  passwordHash: string;\n  role: "user" | "admin";\n  isVerified?: boolean;\n  verificationToken?: string | null;\n  verificationTokenExpires?: Date | null;\n  resetPasswordToken?: string | null;\n  resetPasswordExpires?: Date | null;\n  createdAt: Date;\n  updatedAt: Date;\n}'
    );
    output = output.replace("new mongoose.Schema({", "new mongoose.Schema<UserDocument>({");
  }
  if (file.endsWith("/async-handler.ts")) {
    output = 'import type { Request, Response, NextFunction, RequestHandler } from "express";\n' + output;
    output = output.replace(
      "function asyncHandler(handler) {",
      "function asyncHandler(handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {"
    );
    output = output.replace(
      "return function wrappedHandler(req, res, next) {",
      "return function wrappedHandler(req: Request, res: Response, next: NextFunction): void {"
    );
  }
  if (/\/migrations\/[^/]+\.ts$/.test(file)) {
    output = 'import type { QueryRunner } from "typeorm";\n' + output;
    output = output.replace("async up(queryRunner) {", "async up(queryRunner: QueryRunner): Promise<void> {");
    output = output.replace("async down(queryRunner) {", "async down(queryRunner: QueryRunner): Promise<void> {");
  }
  output = output.replace(/from "(\.\.?\/[^"]+)"/g, (_match, specifier: string) =>
    `from "${/\.(?:js|mjs|cjs|json|node)$/i.test(specifier) ? specifier : specifier + ".js"}"`
  );
  return output;
}

function splitTopLevelComma(source: string): string[] {
  const entries: string[] = [];
  let start = 0;
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = "";
      continue;
    }
    if (character === "'" || character === '"' || character === "`") {
      quote = character;
    } else if (character === "(" || character === "[" || character === "{") {
      depth += 1;
    } else if (character === ")" || character === "]" || character === "}") {
      depth -= 1;
    } else if (character === "," && depth === 0) {
      entries.push(source.slice(start, index).trim());
      start = index + 1;
    }
  }
  const tail = source.slice(start).trim();
  if (tail) entries.push(tail);
  return entries;
}

function moduleImport(name: string, specifier: string): string {
  const isDefaultExport = name === "itemRoutes" || name === "authRoutes";
  const binding = specifier.startsWith(".") && !isDefaultExport ? `* as ${name}` : name;
  return `import ${binding} from "${specifier}";`;
}

export function getLayout(architecture: ProjectArchitecture, extension: string): Layout {
  if (architecture === "mvc") {
    return {
      itemController: `src/controllers/items.controller.${extension}`,
      itemService: `src/services/items.service.${extension}`,
      itemRepository: `src/repositories/items.repository.${extension}`,
      itemRoutes: `src/routes/items.routes.${extension}`,
      authController: `src/controllers/auth.controller.${extension}`,
      authService: `src/services/auth.service.${extension}`,
      authRepository: `src/repositories/auth.repository.${extension}`,
      authRoutes: `src/routes/auth.routes.${extension}`,
      authMiddleware: `src/middleware/auth.middleware.${extension}`
    };
  }
  const root = architecture === "feature" ? "src/features" : "src/modules";
  const itemRoot = `${root}/items`;
  const authRoot = `${root}/auth`;
  const directory = architecture === "feature" ? itemRoot : itemRoot + "/controllers";
  const sibling = architecture === "feature" ? itemRoot : itemRoot + "/services";
  const repository = architecture === "feature" ? itemRoot : itemRoot + "/repositories";
  const routes = architecture === "feature" ? itemRoot : itemRoot + "/routes";
  const authDirectory = architecture === "feature" ? authRoot : authRoot + "/controllers";
  const authSibling = architecture === "feature" ? authRoot : authRoot + "/services";
  const authRepo = architecture === "feature" ? authRoot : authRoot + "/repositories";
  const authRouteDirectory = architecture === "feature" ? authRoot : authRoot + "/routes";
  const authMiddleware = architecture === "feature"
    ? `${authRoot}/auth.middleware.${extension}`
    : `src/middleware/auth.middleware.${extension}`;
  return {
    itemController: `${directory}/items.controller.${extension}`,
    itemService: `${sibling}/items.service.${extension}`,
    itemRepository: `${repository}/items.repository.${extension}`,
    itemRoutes: `${routes}/items.routes.${extension}`,
    authController: `${authDirectory}/auth.controller.${extension}`,
    authService: `${authSibling}/auth.service.${extension}`,
    authRepository: `${authRepo}/auth.repository.${extension}`,
    authRoutes: `${authRouteDirectory}/auth.routes.${extension}`,
    authMiddleware
  };
}

function packageManifest(options: ProjectOptions): object {
  const dependencies: Record<string, string> = {
    bcryptjs: "^2.4.3",
    cors: "^2.8.5",
    dotenv: "^16.4.7",
    express: "^4.21.2",
    "express-rate-limit": "^7.5.0",
    helmet: "^8.1.0",
    jsonwebtoken: "^9.0.2"
  };
  const devDependencies: Record<string, string> = {};
  const scripts: Record<string, string> = {
    start: options.language === "typescript" ? "node dist/server.js" : "node src/server.js",
    dev: options.language === "typescript" ? "tsx watch src/server.ts" : "node --watch src/server.js"
  };
  if (options.database === "mongoose") {
    dependencies.mongoose = "^8.13.2";
  } else if (options.database === "mysql2") {
    dependencies.mysql2 = "^3.14.0";
  } else if (options.database === "pg") {
    dependencies.pg = "^8.14.1";
  } else if (isTypeormDatabase(options.database)) {
    dependencies["reflect-metadata"] = "^0.2.2";
    dependencies.typeorm = "^0.3.22";
    if (options.database === "typeorm-mysql") dependencies.mysql2 = "^3.14.0";
    else dependencies.pg = "^8.14.1";
  } else {
    dependencies["@prisma/client"] = "^6.6.0";
    devDependencies.prisma = "^6.6.0";
    scripts["db:generate"] = "prisma generate";
    scripts["db:push"] = "prisma db push";
    scripts.postinstall = "prisma generate";
  }
  if (options.language === "typescript") {
    devDependencies["@types/cors"] = "^2.8.17";
    devDependencies["@types/express"] = "^4.17.21";
    devDependencies["@types/jsonwebtoken"] = "^9.0.9";
    devDependencies["@types/node"] = "^22.15.30";
    devDependencies.tsx = "^4.19.3";
    devDependencies.typescript = "^5.8.3";
    scripts.build = "tsc -p tsconfig.json";
    scripts["build:watch"] = "tsc --watch -p tsconfig.json";
  }
  return {
    name: "nodejs-backend",
    version: "1.0.0",
    private: true,
    type: "commonjs",
    scripts,
    dependencies,
    devDependencies
  };
}

function json(value: object): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function envExample(database: ProjectDatabase): string {
  const databaseLine = database === "mongoose"
    ? "DATABASE_URL=mongodb://127.0.0.1:27017/nodejs_backend"
    : isMysqlDatabase(database)
      ? "DATABASE_URL=mysql://root:password@localhost:3306/nodejs_backend"
      : "DATABASE_URL=postgresql://postgres:password@localhost:5432/nodejs_backend";
  return `PORT=3000\nCORS_ORIGIN=http://localhost:5173\nJWT_SECRET=replace-this-with-a-random-secret-at-least-32-characters-long\nJWT_EXPIRES_IN=15m\n${databaseLine}\n`;
}

function readme(options: ProjectOptions): string {
  const architecture = options.architecture === "mvc"
    ? "MVC"
    : options.architecture === "feature"
      ? "feature-based MVC"
      : "layered";
  const database = {
    mongoose: "MongoDB with Mongoose",
    mysql2: "MySQL with mysql2",
    pg: "PostgreSQL with pg",
    typeorm: "PostgreSQL with TypeORM",
    "typeorm-mysql": "MySQL with TypeORM",
    prisma: "PostgreSQL with Prisma"
  }[options.database];
  const buildInstructions = options.language === "typescript"
    ? "For a production build, run `npm run build`; use `npm run build:watch` to compile on changes or `npm run dev` to run with hot reload.\n"
    : "";
  const prisma = options.database === "prisma"
    ? "Run `npm run db:push` for a local development schema, or use reviewed migrations in production.\n"
    : "";
  return `# Node.js backend

Generated as a ${options.language === "typescript" ? "TypeScript" : "JavaScript"} ${architecture} backend using ${database}.

## Setup

1. Install dependencies with \`npm install\`.
2. The generator creates an ignored \`.env\` with the selected connection string and a random JWT secret. Review it before starting; never commit it.
3. Ensure the database is running.
${buildInstructions}${prisma}4. Run \`npm run dev\`.

The API includes \`POST /api/auth/register\`, \`POST /api/auth/login\`, and protected \`/api/items\` CRUD endpoints. Item listing accepts \`page\`, \`limit\` (maximum 100), \`q\`, \`status\`, \`sortBy\`, and \`order\`. Registration always assigns the \`user\` role; item deletion requires the \`admin\` role. Set roles through a trusted administrative process, never from an unauthenticated request.

## Production notes

Use TLS, a managed secret store, database migrations, logging/monitoring, and a production-grade rate-limit store. TypeORM synchronization is disabled in production; review and run migrations before deploying. Prisma projects should use checked-in migrations rather than \`db push\` in production.
`;
}

function tsconfigContent(): string {
  return `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "moduleResolution": "node",
    "rootDir": "src",
    "outDir": "dist",
    "strict": false,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "types": ["node"]
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules", "dist"]
}
`;
}

const tsconfig = tsconfigContent();

function serverFile(extension: string): string {
  return `require("dotenv").config();
const { createApp } = require("./app");
const { connectDatabase } = require("./config/database");

const port = Number(process.env.PORT || 3000);

async function start() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");
  }
  await connectDatabase();
  const app = createApp();
  app.listen(port, () => console.log(\`API listening on port \${port}\`));
}

start().catch((error) => {
  console.error("Server startup failed.", error);
  process.exitCode = 1;
});
`;
}

function appFile(extension: string, layout: Layout): string {
  const itemRoutes = relativeImport("src/app." + extension, layout.itemRoutes);
  const authRoutes = relativeImport("src/app." + extension, layout.authRoutes);
  const errorHandler = relativeImport("src/app." + extension, "src/middleware/error-handler." + extension);
  return `const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const { rateLimit } = require("express-rate-limit");
const itemRoutes = require("${itemRoutes}");
const authRoutes = require("${authRoutes}");
const { errorHandler } = require("${errorHandler}");

function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: process.env.CORS_ORIGIN || false }));
  app.use(express.json({ limit: "1mb" }));
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
  app.use("/api/auth", authRoutes);
  app.use("/api/items", itemRoutes);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
`;
}

function asyncHandlerFile(extension: string): string {
  return `function asyncHandler(handler) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

module.exports = { asyncHandler };
`;
}

function errorHandlerFile(extension: string): string {
  return `function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = Number(error.statusCode || error.status || 500);
  if (status >= 500) console.error(error);
  res.status(status).json({
    error: status >= 500 ? "Internal server error" : error.message
  });
}

module.exports = { errorHandler };
`;
}

export function relativeImport(fromFile: string, toFile: string): string {
  const from = path.posix.dirname(fromFile);
  let result = path.posix.relative(from, toFile.replace(/\.[^.]+$/, ""));
  if (!result.startsWith(".")) result = "./" + result;
  return result;
}

function databaseFile(database: ProjectDatabase, extension: string): string {
  if (database === "mongoose") {
    return `const mongoose = require("mongoose");

async function connectDatabase() {
  const uri = process.env.DATABASE_URL;
  if (!uri) throw new Error("DATABASE_URL is required.");
  await mongoose.connect(uri);
}

module.exports = { database: mongoose, connectDatabase };
`;
  }
  if (database === "mysql2") {
    return `const mysql = require("mysql2/promise");
const databaseUrl = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : undefined;
const database = databaseUrl && mysql.createPool({
  host: databaseUrl.hostname,
  port: Number(databaseUrl.port || 3306),
  user: decodeURIComponent(databaseUrl.username),
  password: decodeURIComponent(databaseUrl.password),
  database: decodeURIComponent(databaseUrl.pathname.slice(1)),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

async function connectDatabase() {
  if (!database) throw new Error("DATABASE_URL must be a valid MySQL URL.");
  await database.query(\`CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    verification_token VARCHAR(255) NULL,
    verification_token_expires TIMESTAMP NULL,
    reset_password_token VARCHAR(255) NULL,
    reset_password_expires TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )\`);
  await database.query(\`CREATE TABLE IF NOT EXISTS items (
    id CHAR(36) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    owner_id CHAR(36) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX items_owner_idx (owner_id)
  )\`);
}

module.exports = { database, connectDatabase };
`;
  }
  if (database === "pg") {
    return `const { Pool } = require("pg");
const database = new Pool({ connectionString: process.env.DATABASE_URL });

async function connectDatabase() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  await database.query(\`CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    verification_token VARCHAR(255) NULL,
    verification_token_expires TIMESTAMPTZ NULL,
    reset_password_token VARCHAR(255) NULL,
    reset_password_expires TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )\`);
  await database.query(\`CREATE TABLE IF NOT EXISTS items (
    id UUID PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )\`);
  await database.query("CREATE INDEX IF NOT EXISTS items_owner_idx ON items(owner_id)");
}

module.exports = { database, connectDatabase };
`;
  }
  if (database === "typeorm") {
    const itemModel = relativeImport("src/config/database." + extension, "src/models/item.entity." + extension);
    const userModel = relativeImport("src/config/database." + extension, "src/models/user.entity." + extension);
    const migration = relativeImport("src/config/database." + extension, "src/migrations/InitialSchema." + extension);
    return `require("reflect-metadata");
const { DataSource } = require("typeorm");
const { Item } = require("${itemModel}");
const { User } = require("${userModel}");
const { InitialSchema } = require("${migration}");

const database = new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  entities: [Item, User],
  synchronize: false,
  migrationsRun: true,
  migrations: [InitialSchema]
});

async function connectDatabase() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  await database.initialize();
}

module.exports = { database, connectDatabase };
`;
  }
  if (database === "typeorm-mysql") {
    const itemModel = relativeImport("src/config/database." + extension, "src/models/item.entity." + extension);
    const userModel = relativeImport("src/config/database." + extension, "src/models/user.entity." + extension);
    const migration = relativeImport("src/config/database." + extension, "src/migrations/InitialSchema." + extension);
    return `require("reflect-metadata");
const { DataSource } = require("typeorm");
const { Item } = require("${itemModel}");
const { User } = require("${userModel}");
const { InitialSchema } = require("${migration}");

const database = new DataSource({
  type: "mysql",
  url: process.env.DATABASE_URL,
  entities: [Item, User],
  synchronize: false,
  migrationsRun: true,
  migrations: [InitialSchema]
});

async function connectDatabase() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  await database.initialize();
}

module.exports = { database, connectDatabase };
`;
  }
  return `const { PrismaClient } = require("@prisma/client");
const database = new PrismaClient();

async function connectDatabase() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  await database.$connect();
}

module.exports = { database, connectDatabase };
`;
}

function prismaSchemaContent(): string {
  return `generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id                        String    @id @default(uuid()) @db.Uuid
  email                     String    @unique
  passwordHash              String    @map("password_hash")
  role                      String    @default("user")
  isVerified                Boolean   @default(false) @map("is_verified")
  verificationToken         String?   @map("verification_token")
  verificationTokenExpires  DateTime? @map("verification_token_expires")
  resetPasswordToken        String?   @map("reset_password_token")
  resetPasswordExpires      DateTime? @map("reset_password_expires")
  createdAt                 DateTime  @default(now()) @map("created_at")
  items                     Item[]
  @@map("users")
}

model Item {
  id          String   @id @default(uuid()) @db.Uuid
  name        String   @db.VarChar(120)
  description String   @default("")
  status      String   @default("active")
  ownerId     String   @db.Uuid @map("owner_id")
  owner       User     @relation(fields: [ownerId], references: [id], onDelete: Cascade)
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")
  @@index([ownerId])
  @@map("items")
}
`;
}

const prismaSchema = prismaSchemaContent();

function mongooseItemModel(extension: string): string {
  return `const mongoose = require("mongoose");
const itemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: "", maxlength: 2000 },
  status: { type: String, enum: ["active", "archived"], default: "active" },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });

module.exports = { ItemModel: mongoose.models.Item || mongoose.model("Item", itemSchema) };
`;
}

function mongooseUserModel(extension: string): string {
  return `const mongoose = require("mongoose");
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["user", "admin"], default: "user" },
  isVerified: { type: Boolean, default: false },
  verificationToken: { type: String, default: null },
  verificationTokenExpires: { type: Date, default: null },
  resetPasswordToken: { type: String, default: null },
  resetPasswordExpires: { type: Date, default: null }
}, { timestamps: true });

module.exports = { UserModel: mongoose.models.User || mongoose.model("User", userSchema) };
`;
}

function typeormItemEntity(database: ProjectDatabase): string {
  const isMysql = database === "typeorm-mysql";
  return `const { EntitySchema } = require("typeorm");
const Item = new EntitySchema({
  name: "Item",
  tableName: "items",
  columns: {
    id: { type: "${isMysql ? "char" : "uuid"}", ${isMysql ? "length: 36, " : ""}primary: true },
    name: { type: "varchar", length: 120 },
    description: { type: "text", default: "" },
    status: { type: "varchar", length: 20, default: "active" },
    ownerId: { name: "owner_id", type: "${isMysql ? "char" : "uuid"}"${isMysql ? ", length: 36" : ""} },
    createdAt: { name: "created_at", type: "${isMysql ? "timestamp" : "timestamptz"}", createDate: true },
    updatedAt: { name: "updated_at", type: "${isMysql ? "timestamp" : "timestamptz"}", updateDate: true }
  }
});

module.exports = { Item };
`;
}

function typeormUserEntity(database: ProjectDatabase): string {
  const isMysql = database === "typeorm-mysql";
  return `const { EntitySchema } = require("typeorm");
const User = new EntitySchema({
  name: "User",
  tableName: "users",
  columns: {
    id: { type: "${isMysql ? "char" : "uuid"}", ${isMysql ? "length: 36, " : ""}primary: true },
    email: { type: "varchar", length: 255, unique: true },
    passwordHash: { name: "password_hash", type: "varchar", length: 255 },
    role: { type: "varchar", length: 20, default: "user" },
    isVerified: { name: "is_verified", type: "boolean", default: false },
    verificationToken: { name: "verification_token", type: "varchar", length: 255, nullable: true },
    verificationTokenExpires: { name: "verification_token_expires", type: ${isMysql ? '"timestamp"' : '"timestamptz"'}, nullable: true },
    resetPasswordToken: { name: "reset_password_token", type: "varchar", length: 255, nullable: true },
    resetPasswordExpires: { name: "reset_password_expires", type: ${isMysql ? '"timestamp"' : '"timestamptz"'}, nullable: true },
    createdAt: { name: "created_at", type: "${isMysql ? "timestamp" : "timestamptz"}", createDate: true }
  }
});

module.exports = { User };
`;
}

function typeormInitialMigration(database: ProjectDatabase): string {
  const isMysql = database === "typeorm-mysql";
  return `class InitialSchema1700000000000 {
  name = "InitialSchema1700000000000";

  async up(queryRunner) {
    await queryRunner.query(\`CREATE TABLE IF NOT EXISTS users (
      id ${isMysql ? "char(36)" : "uuid"} PRIMARY KEY${isMysql ? "" : " DEFAULT gen_random_uuid()"},
      email varchar(255) NOT NULL UNIQUE,
      password_hash varchar(255) NOT NULL,
      role varchar(20) NOT NULL DEFAULT 'user',
      is_verified boolean NOT NULL DEFAULT false,
      verification_token varchar(255),
      verification_token_expires ${isMysql ? "timestamp NULL" : "timestamptz NULL"},
      reset_password_token varchar(255),
      reset_password_expires ${isMysql ? "timestamp NULL" : "timestamptz NULL"},
      created_at ${isMysql ? "timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP" : "timestamptz NOT NULL DEFAULT NOW()"}
    )\`);
    await queryRunner.query(\`CREATE TABLE IF NOT EXISTS items (
      id ${isMysql ? "char(36)" : "uuid"} PRIMARY KEY${isMysql ? "" : " DEFAULT gen_random_uuid()"},
      name varchar(120) NOT NULL,
      description text NOT NULL DEFAULT '',
      status varchar(20) NOT NULL DEFAULT 'active',
      owner_id ${isMysql ? "char(36)" : "uuid"} NOT NULL${isMysql ? ", CONSTRAINT items_owner_fk FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE" : " REFERENCES users(id) ON DELETE CASCADE"},
      created_at ${isMysql ? "timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP" : "timestamptz NOT NULL DEFAULT NOW()"},
      updated_at ${isMysql ? "timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP" : "timestamptz NOT NULL DEFAULT NOW()"}
    )\`);
    await queryRunner.query("${isMysql ? "CREATE INDEX items_owner_idx ON items(owner_id)" : "CREATE INDEX IF NOT EXISTS items_owner_idx ON items(owner_id)"}");
  }

  async down(queryRunner) {
    await queryRunner.query("DROP TABLE IF EXISTS items");
    await queryRunner.query("DROP TABLE IF EXISTS users");
  }
}

module.exports = { InitialSchema: InitialSchema1700000000000 };
`;
}

function itemControllerFile(extension: string, layout: Layout): string {
  const service = relativeImport(layout.itemController, layout.itemService);
  return `const itemService = require("${service}");

async function list(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? "20"), 10) || 20));
    const sortByInput = typeof req.query.sortBy === "string" ? req.query.sortBy : "";
    const sortBy = ["name", "createdAt", "updatedAt"].includes(sortByInput) ? sortByInput : "createdAt";
    const order = req.query.order === "asc" ? "asc" : "desc";
    const result = await itemService.list({
      page,
      limit,
      sortBy,
      order,
      search: typeof req.query.q === "string" ? req.query.q.slice(0, 100) : "",
      status: typeof req.query.status === "string" ? req.query.status : ""
    }, res.locals.auth);
    res.json({
      data: result.data,
      pagination: { page, limit, total: result.total, totalPages: Math.ceil(result.total / limit) }
    });
  } catch (error) {
    next(error);
  }
}

async function getById(req, res, next) {
  try {
    const item = await itemService.getById(req.params.id, res.locals.auth);
    res.json({ data: item });
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  try {
    const item = await itemService.create(req.body, res.locals.auth);
    res.status(201).json({ data: item });
  } catch (error) {
    next(error);
  }
}

async function update(req, res, next) {
  try {
    const item = await itemService.update(req.params.id, req.body, res.locals.auth);
    res.json({ data: item });
  } catch (error) {
    next(error);
  }
}

async function remove(req, res, next) {
  try {
    await itemService.remove(req.params.id, res.locals.auth);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

module.exports = { list, getById, create, update, remove };
`;
}

function itemServiceFile(extension: string, layout: Layout): string {
  const repository = relativeImport(layout.itemService, layout.itemRepository);
  return `const items = require("${repository}");

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function validateInput(input, partial) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw httpError(400, "A JSON object is required.");
  }
  if (partial && Object.keys(input).some((key) => !["name", "description", "status"].includes(key))) {
    throw httpError(400, "Only name, description, and status may be updated.");
  }
  if (!partial || Object.hasOwn(input, "name")) {
    if (typeof input.name !== "string" || input.name.trim().length < 1 || input.name.trim().length > 120) {
      throw httpError(400, "name must contain 1 to 120 characters.");
    }
  }
  if (Object.hasOwn(input, "description") &&
      (typeof input.description !== "string" || input.description.length > 2000)) {
    throw httpError(400, "description must be a string of at most 2000 characters.");
  }
  if (Object.hasOwn(input, "status") && !["active", "archived"].includes(input.status)) {
    throw httpError(400, "status must be active or archived.");
  }
}

async function list(filters, auth) {
  if (filters.status && !["active", "archived"].includes(filters.status)) {
    throw httpError(400, "status must be active or archived.");
  }
  return items.listItems(filters, auth);
}

async function getById(id, auth) {
  const item = await items.findItemById(id, auth);
  if (!item) throw httpError(404, "Item not found.");
  return item;
}

async function create(input, auth) {
  validateInput(input, false);
  return items.createItem({
    name: input.name.trim(),
    description: typeof input.description === "string" ? input.description.trim() : "",
    status: input.status || "active",
    ownerId: auth.id
  });
}

async function update(id, input, auth) {
  validateInput(input, true);
  const updates = {};
  if (Object.hasOwn(input, "name")) updates.name = input.name.trim();
  if (Object.hasOwn(input, "description")) updates.description = input.description.trim();
  if (Object.hasOwn(input, "status")) updates.status = input.status;
  const item = await items.updateItem(id, updates, auth);
  if (!item) throw httpError(404, "Item not found.");
  return item;
}

async function remove(id, auth) {
  if (auth.role !== "admin") throw httpError(403, "Administrator role required.");
  const removed = await items.deleteItem(id, auth);
  if (!removed) throw httpError(404, "Item not found.");
}

module.exports = { list, getById, create, update, remove };
`;
}

function itemRepositoryFile(database: ProjectDatabase, extension: string, layout: Layout): string {
  const databaseImport = relativeImport(layout.itemRepository, "src/config/database." + extension);
  const itemModelImport = relativeImport(layout.itemRepository, "src/models/item.model." + extension);
  if (database === "mongoose") {
    return `const { ItemModel } = require("${itemModelImport}");

function accessFilter(auth) {
  return auth.role === "admin" ? {} : { ownerId: auth.id };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^\${}()|[\\]\\\\]/g, "\\\\$&");
}

async function listItems(filters, auth) {
  const query = accessFilter(auth);
  if (filters.status) query.status = filters.status;
  if (filters.search) {
    const expression = new RegExp(escapeRegex(filters.search), "i");
    query.$or = [{ name: expression }, { description: expression }];
  }
  const sort = { [filters.sortBy]: filters.order === "asc" ? 1 : -1 };
  const [data, total] = await Promise.all([
    ItemModel.find(query).sort(sort).skip((filters.page - 1) * filters.limit).limit(filters.limit).lean(),
    ItemModel.countDocuments(query)
  ]);
  return { data, total };
}

async function findItemById(id, auth) {
  return ItemModel.findOne({ _id: id, ...accessFilter(auth) }).lean();
}

async function createItem(input) {
  return ItemModel.create(input);
}

async function updateItem(id, input, auth) {
  return ItemModel.findOneAndUpdate(
    { _id: id, ...accessFilter(auth) },
    { $set: input },
    { new: true, runValidators: true }
  ).lean();
}

async function deleteItem(id, auth) {
  const result = await ItemModel.deleteOne({ _id: id, ...accessFilter(auth) });
  return result.deletedCount > 0;
}

module.exports = { listItems, findItemById, createItem, updateItem, deleteItem };
`;
  }
  if (isTypeormDatabase(database)) {
    const model = relativeImport(layout.itemRepository, "src/models/item.entity." + extension);
    const isMysql = database === "typeorm-mysql";
    return `const { Item } = require("${model}");
const { database } = require("${databaseImport}");
const { randomUUID } = require("node:crypto");

let schemaReady;
async function ensureModuleTable() {
  if (!schemaReady) {
    schemaReady = database.query(\`CREATE TABLE IF NOT EXISTS items (
      id ${isMysql ? "char(36)" : "uuid"} PRIMARY KEY,
      name varchar(120) NOT NULL,
      description text NOT NULL DEFAULT '',
      status varchar(20) NOT NULL DEFAULT 'active',
      owner_id ${isMysql ? "char(36)" : "uuid"} NOT NULL,
      created_at ${isMysql ? "timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP" : "timestamptz NOT NULL DEFAULT NOW()"},
      updated_at ${isMysql ? "timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP" : "timestamptz NOT NULL DEFAULT NOW()"}
    )\`);
  }
  await schemaReady;
}

function repository() {
  return database.getRepository(Item);
}

async function listItems(filters, auth) {
  await ensureModuleTable();
  const query = repository().createQueryBuilder("item");
  if (auth.role !== "admin") query.andWhere("item.ownerId = :ownerId", { ownerId: auth.id });
  if (filters.status) query.andWhere("item.status = :status", { status: filters.status });
  if (filters.search) query.andWhere("(item.name ${isMysql ? "LIKE" : "ILIKE"} :search OR item.description ${isMysql ? "LIKE" : "ILIKE"} :search)", { search: \`%\${filters.search}%\` });
  const [data, total] = await query
    .orderBy(\`item.\${filters.sortBy}\`, filters.order.toUpperCase())
    .skip((filters.page - 1) * filters.limit)
    .take(filters.limit)
    .getManyAndCount();
  return { data, total };
}

async function findItemById(id, auth) {
  await ensureModuleTable();
  const query = repository().createQueryBuilder("item").where("item.id = :id", { id });
  if (auth.role !== "admin") query.andWhere("item.ownerId = :ownerId", { ownerId: auth.id });
  return query.getOne();
}

async function createItem(input) {
  await ensureModuleTable();
  return repository().save(repository().create({ id: randomUUID(), ...input }));
}

async function updateItem(id, input, auth) {
  await ensureModuleTable();
  const current = await findItemById(id, auth);
  if (!current) return null;
  return repository().save(repository().merge(current, input));
}

async function deleteItem(id, auth) {
  await ensureModuleTable();
  const item = await findItemById(id, auth);
  if (!item) return false;
  await repository().delete(id);
  return true;
}

module.exports = { listItems, findItemById, createItem, updateItem, deleteItem };
`;
  }
  if (database === "prisma") {
    return `const { database } = require("${databaseImport}");

function whereFor(auth, filters) {
  const where = {};
  if (auth.role !== "admin") where.ownerId = auth.id;
  if (filters.status) where.status = filters.status;
  if (filters.search) {
    where.OR = [
      { name: { contains: filters.search, mode: "insensitive" } },
      { description: { contains: filters.search, mode: "insensitive" } }
    ];
  }
  return where;
}

async function listItems(filters, auth) {
  const where = whereFor(auth, filters);
  const [data, total] = await Promise.all([
    database.item.findMany({
      where,
      orderBy: { [filters.sortBy]: filters.order },
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit
    }),
    database.item.count({ where })
  ]);
  return { data, total };
}

async function findItemById(id, auth) {
  return database.item.findFirst({ where: { id, ...whereFor(auth, {}) } });
}

async function createItem(input) {
  return database.item.create({ data: input });
}

async function updateItem(id, input, auth) {
  const current = await findItemById(id, auth);
  if (!current) return null;
  return database.item.update({ where: { id }, data: input });
}

async function deleteItem(id, auth) {
  const current = await findItemById(id, auth);
  if (!current) return false;
  await database.item.delete({ where: { id } });
  return true;
}

module.exports = { listItems, findItemById, createItem, updateItem, deleteItem };
`;
  }

  const isMysql = database === "mysql2";
  const placeholder = isMysql ? "?" : "$";
  const insertQuery = isMysql
    ? "INSERT INTO items (id, name, description, status, owner_id) VALUES (?, ?, ?, ?, ?)"
      : "INSERT INTO items (id, name, description, status, owner_id) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, description, status, owner_id, created_at, updated_at";
  const queryFunction = isMysql
    ? `async function query(sql, params) {
  const result = await database.query(sql, params);
  return result[0];
}`
    : `async function query(sql, params) {
  const result = await database.query(sql, params);
  return result.rows;
}`;
  const createItemStatement = isMysql
    ? `  await database.execute(${JSON.stringify(insertQuery)}, [id, input.name, input.description, input.status, input.ownerId]);
  return findItemById(id, { id: input.ownerId, role: "user" });`
    : `  const rows = await query(${JSON.stringify(insertQuery)}, [id, input.name, input.description, input.status, input.ownerId]);
  return mapItem(rows[0]);`;
  const updateItemStatement = isMysql
    ? `  await database.execute("UPDATE items SET " + fields.join(", ") + ", updated_at = CURRENT_TIMESTAMP WHERE id = ?" + ownerClause, params);`
    : `  await database.query("UPDATE items SET " + fields.join(", ") + ", updated_at = NOW() WHERE id = " + idPlaceholder + ownerClause, params);`;
  const deleteItemStatement = isMysql
    ? `  const [result] = await database.execute("DELETE FROM items WHERE id = ?" +
    (auth.role === "admin" ? "" : " AND owner_id = ?"), auth.role === "admin" ? [id] : [id, auth.id]);
  return result.affectedRows > 0;`
    : `  const params = auth.role === "admin" ? [id] : [id, auth.id];
  const result = await database.query("DELETE FROM items WHERE id = $1" +
    (auth.role === "admin" ? "" : " AND owner_id = $2"), params);
  return result.rowCount > 0;`;
  return `const { randomUUID } = require("node:crypto");
  const { database } = require("${databaseImport}");

${queryFunction}

function mapItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    ownerId: row.owner_id ?? row.ownerId,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt
  };
}

function filtersFor(filters, auth) {
  const clauses = [];
  const params = [];
  const add = (value) => {
    params.push(value);
    return ${JSON.stringify(placeholder)} === "?" ? "?" : "$" + params.length;
  };
  if (auth.role !== "admin") clauses.push("owner_id = " + add(auth.id));
  if (filters.status) clauses.push("status = " + add(filters.status));
  if (filters.search) {
    const search = "%" + filters.search + "%";
    const nameTerm = add(search);
    const descriptionTerm = ${isMysql} ? add(search) : nameTerm;
    clauses.push("(name LIKE " + nameTerm + " OR description LIKE " + descriptionTerm + ")");
  }
  return { where: clauses.length ? " WHERE " + clauses.join(" AND ") : "", params };
}

async function listItems(filters, auth) {
  const queryParts = filtersFor(filters, auth);
  const countRows = await query("SELECT COUNT(*) AS total FROM items" + queryParts.where, queryParts.params);
  const limitPlaceholder = ${JSON.stringify(placeholder)} === "?" ? "?" : "$" + (queryParts.params.length + 1);
  const offsetPlaceholder = ${JSON.stringify(placeholder)} === "?" ? "?" : "$" + (queryParts.params.length + 2);
  const params = [...queryParts.params, filters.limit, (filters.page - 1) * filters.limit];
  const sort = filters.sortBy === "name" ? "name" : filters.sortBy === "updatedAt" ? "updated_at" : "created_at";
  const rows = await query(
    "SELECT id, name, description, status, owner_id, created_at, updated_at FROM items" +
      queryParts.where + " ORDER BY " + sort + " " + (filters.order === "asc" ? "ASC" : "DESC") +
      " LIMIT " + limitPlaceholder + " OFFSET " + offsetPlaceholder,
    params
  );
  return { data: rows.map(mapItem), total: Number(countRows[0].total) };
}

async function findItemById(id, auth) {
  const params = [id];
  let where = ${JSON.stringify(placeholder)} === "?" ? "id = ?" : "id = $1";
  if (auth.role !== "admin") {
    params.push(auth.id);
    where += " AND owner_id = " + (${JSON.stringify(placeholder)} === "?" ? "?" : "$2");
  }
  const rows = await query(
    "SELECT id, name, description, status, owner_id, created_at, updated_at FROM items WHERE " + where,
    params
  );
  return mapItem(rows[0]);
}

async function createItem(input) {
  const id = randomUUID();
${createItemStatement}
}

async function updateItem(id, input, auth) {
  const current = await findItemById(id, auth);
  if (!current) return null;
  const fields = [];
  const params = [];
  for (const key of ["name", "description", "status"]) {
    if (Object.hasOwn(input, key)) {
      params.push(input[key]);
      fields.push((key === "name" ? "name" : key) + " = " +
        (${JSON.stringify(placeholder)} === "?" ? "?" : "$" + params.length));
    }
  }
  if (!fields.length) return current;
  params.push(id);
  const idPlaceholder = ${JSON.stringify(placeholder)} === "?" ? "?" : "$" + params.length;
  if (auth.role !== "admin") {
    params.push(auth.id);
  }
  const ownerClause = auth.role === "admin" ? "" :
    " AND owner_id = " + (${JSON.stringify(placeholder)} === "?" ? "?" : "$" + params.length);
${updateItemStatement}
  return findItemById(id, auth);
}

async function deleteItem(id, auth) {
  const current = await findItemById(id, auth);
  if (!current) return false;
${deleteItemStatement}
}

module.exports = { listItems, findItemById, createItem, updateItem, deleteItem };
`;
}

function itemRoutesFile(extension: string, layout: Layout): string {
  const controller = relativeImport(layout.itemRoutes, layout.itemController);
  const middleware = relativeImport(layout.itemRoutes, layout.authMiddleware);
  const asyncHandler = relativeImport(layout.itemRoutes, "src/utils/async-handler." + extension);
  return `const express = require("express");
const controller = require("${controller}");
const { requireAuth, requireRole } = require("${middleware}");
const { asyncHandler } = require("${asyncHandler}");

const router = express.Router();
router.use(requireAuth);
router.get("/", asyncHandler(controller.list));
router.post("/", asyncHandler(controller.create));
router.get("/:id", asyncHandler(controller.getById));
router.put("/:id", asyncHandler(controller.update));
router.delete("/:id", requireRole("admin"), asyncHandler(controller.remove));

module.exports = router;
`;
}

function authControllerFile(extension: string, layout: Layout): string {
  const service = relativeImport(layout.authController, layout.authService);
  return `const authService = require("${service}");

async function register(req, res, next) {
  try {
    const result = await authService.register(req.body);
    res.status(201).json({
      success: true,
      message: "Registration successful. Please verify your email with the confirmation token or link.",
      data: result
    });
  } catch (error) {
    next(error);
  }
}

async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

async function verifyEmail(req, res, next) {
  try {
    const token = typeof req.query.token === "string" ? req.query.token : req.body.token;
    await authService.verifyEmail(token);
    res.json({ success: true, message: "Email verified successfully. You can now log in." });
  } catch (error) {
    next(error);
  }
}

async function resendVerification(req, res, next) {
  try {
    await authService.resendVerification(req.body.email);
    res.json({
      success: true,
      message: "If an unverified account exists with that email, a verification link has been sent."
    });
  } catch (error) {
    next(error);
  }
}

async function forgotPassword(req, res, next) {
  try {
    await authService.forgotPassword(req.body.email);
    res.json({
      success: true,
      message: "If an account exists with that email, a password reset link has been sent."
    });
  } catch (error) {
    next(error);
  }
}

async function resetPassword(req, res, next) {
  try {
    await authService.resetPassword(req.body.token, req.body.password);
    res.json({
      success: true,
      message: "Password has been reset successfully. You can now log in with your new password."
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  register,
  login,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword
};
`;
}

function authServiceFile(extension: string, layout: Layout): string {
  const repository = relativeImport(layout.authService, layout.authRepository);
  return `const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomBytes } = require("node:crypto");
const users = require("${repository}");

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function normalizeEmail(value) {
  if (typeof value !== "string" || value.length > 255) throw httpError(400, "A valid email is required.");
  const email = value.trim().toLowerCase();
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw httpError(400, "A valid email is required.");
  return email;
}

function tokenFor(user) {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters.");
  return jwt.sign({ role: user.role }, secret, {
    algorithm: "HS256",
    subject: String(user.id),
    expiresIn: process.env.JWT_EXPIRES_IN || "15m"
  });
}

function publicUser(user) {
  return {
    id: String(user.id),
    email: user.email,
    role: user.role,
    isVerified: Boolean(user.isVerified)
  };
}

async function register(input) {
  if (!input || typeof input !== "object") throw httpError(400, "A JSON object is required.");
  const email = normalizeEmail(input.email);
  if (typeof input.password !== "string" || input.password.length < 12 || input.password.length > 128) {
    throw httpError(400, "password must contain 12 to 128 characters.");
  }
  const passwordHash = await bcrypt.hash(input.password, 12);
  const verificationToken = randomBytes(32).toString("hex");
  const verificationTokenExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

  let user;
  try {
    user = await users.createUser({
      email,
      passwordHash,
      isVerified: false,
      verificationToken,
      verificationTokenExpires
    });
  } catch (error) {
    if (error.code === "23505" || error.code === "ER_DUP_ENTRY" || error.code === 11000) {
      throw httpError(409, "An account with that email already exists.");
    }
    throw error;
  }

  const verifyUrl = (process.env.APP_URL || "http://localhost:3000") + "/api/auth/verify-email?token=" + verificationToken;
  console.log("[Auth] Signup confirmation email dispatched to " + email + ". Verification link: " + verifyUrl);

  return {
    user: publicUser(user),
    verificationToken,
    token: tokenFor(user)
  };
}

async function verifyEmail(token) {
  if (!token || typeof token !== "string") {
    throw httpError(400, "Verification token is required.");
  }
  const user = await users.findUserByVerificationToken(token);
  if (!user) {
    throw httpError(400, "Invalid or expired verification token.");
  }
  if (user.verificationTokenExpires && new Date(user.verificationTokenExpires) < new Date()) {
    throw httpError(400, "Verification token has expired. Please request a new one.");
  }
  await users.updateUser(user.id, {
    isVerified: true,
    verificationToken: null,
    verificationTokenExpires: null
  });
  return { verified: true };
}

async function resendVerification(emailInput) {
  const email = normalizeEmail(emailInput);
  const user = await users.findUserByEmail(email);
  if (user && !user.isVerified) {
    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await users.updateUser(user.id, {
      verificationToken: token,
      verificationTokenExpires: expires
    });
    const verifyUrl = (process.env.APP_URL || "http://localhost:3000") + "/api/auth/verify-email?token=" + token;
    console.log("[Auth] Resent verification email to " + email + ". Verification link: " + verifyUrl);
  }
  return true;
}

async function login(input) {
  if (!input || typeof input !== "object" || typeof input.password !== "string") {
    throw httpError(400, "Email and password are required.");
  }
  const email = normalizeEmail(input.email);
  const user = await users.findUserByEmail(email);
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw httpError(401, "Invalid email or password.");
  }
  return { user: publicUser(user), token: tokenFor(user) };
}

async function forgotPassword(emailInput) {
  const email = normalizeEmail(emailInput);
  const user = await users.findUserByEmail(email);
  if (user) {
    const resetToken = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 60 * 60 * 1000);
    await users.updateUser(user.id, {
      resetPasswordToken: resetToken,
      resetPasswordExpires: expires
    });
    const resetUrl = (process.env.APP_URL || "http://localhost:3000") + "/api/auth/reset-password?token=" + resetToken;
    console.log("[Auth] Password reset email dispatched to " + email + ". Reset link: " + resetUrl);
  }
  return true;
}

async function resetPassword(token, newPassword) {
  if (!token || typeof token !== "string") {
    throw httpError(400, "Reset token is required.");
  }
  if (!newPassword || typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 128) {
    throw httpError(400, "password must contain 12 to 128 characters.");
  }
  const user = await users.findUserByResetToken(token);
  if (!user) {
    throw httpError(400, "Invalid or expired password reset token.");
  }
  if (user.resetPasswordExpires && new Date(user.resetPasswordExpires) < new Date()) {
    throw httpError(400, "Password reset token has expired.");
  }
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await users.updateUser(user.id, {
    passwordHash,
    resetPasswordToken: null,
    resetPasswordExpires: null
  });
  return true;
}

module.exports = {
  register,
  login,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword
};
`;
}

function authRepositoryFile(database: ProjectDatabase, extension: string, layout: Layout): string {
  const databaseImport = relativeImport(layout.authRepository, "src/config/database." + extension);
  const userModelImport = relativeImport(layout.authRepository, "src/models/user.model." + extension);
  if (database === "mongoose") {
    return `const { UserModel } = require("${userModelImport}");

function mapUser(user) {
  if (!user) return null;
  return {
    id: String(user._id || user.id),
    email: user.email,
    passwordHash: user.passwordHash,
    role: user.role,
    isVerified: Boolean(user.isVerified),
    verificationToken: user.verificationToken || null,
    verificationTokenExpires: user.verificationTokenExpires || null,
    resetPasswordToken: user.resetPasswordToken || null,
    resetPasswordExpires: user.resetPasswordExpires || null
  };
}

async function createUser(input) {
  const user = await UserModel.create({ ...input, role: "user" });
  return mapUser(user);
}

async function findUserByEmail(email) {
  const user = await UserModel.findOne({ email }).lean();
  return mapUser(user);
}

async function findUserById(id) {
  const user = await UserModel.findById(id).lean();
  return mapUser(user);
}

async function findUserByVerificationToken(token) {
  const user = await UserModel.findOne({ verificationToken: token }).lean();
  return mapUser(user);
}

async function findUserByResetToken(token) {
  const user = await UserModel.findOne({ resetPasswordToken: token }).lean();
  return mapUser(user);
}

async function updateUser(id, updates) {
  const user = await UserModel.findByIdAndUpdate(id, { $set: updates }, { new: true }).lean();
  return mapUser(user);
}

module.exports = {
  createUser,
  findUserByEmail,
  findUserById,
  findUserByVerificationToken,
  findUserByResetToken,
  updateUser
};
`;
  }
  if (isTypeormDatabase(database)) {
    const model = relativeImport(layout.authRepository, "src/models/user.entity." + extension);
    const isMysql = database === "typeorm-mysql";
    return `const { User } = require("${model}");
const { database } = require("${databaseImport}");
const { randomUUID } = require("node:crypto");
const repository = () => database.getRepository(User);

let schemaReady;
async function ensureUsersTable() {
  if (!schemaReady) {
    schemaReady = database.query(\`CREATE TABLE IF NOT EXISTS users (
      id ${isMysql ? "char(36)" : "uuid"} PRIMARY KEY,
      email varchar(255) NOT NULL UNIQUE,
      password_hash varchar(255) NOT NULL,
      role varchar(20) NOT NULL DEFAULT 'user',
      is_verified boolean NOT NULL DEFAULT false,
      verification_token varchar(255),
      verification_token_expires ${isMysql ? "timestamp NULL" : "timestamptz NULL"},
      reset_password_token varchar(255),
      reset_password_expires ${isMysql ? "timestamp NULL" : "timestamptz NULL"},
      created_at ${isMysql ? "timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP" : "timestamptz NOT NULL DEFAULT NOW()"}
    )\`);
  }
  await schemaReady;
}

async function createUser(input) {
  await ensureUsersTable();
  const user = await repository().save(repository().create({ id: randomUUID(), ...input, role: "user" }));
  return user;
}

async function findUserByEmail(email) {
  await ensureUsersTable();
  return repository().findOneBy({ email });
}

async function findUserById(id) {
  await ensureUsersTable();
  return repository().findOneBy({ id });
}

async function findUserByVerificationToken(token) {
  await ensureUsersTable();
  return repository().findOneBy({ verificationToken: token });
}

async function findUserByResetToken(token) {
  await ensureUsersTable();
  return repository().findOneBy({ resetPasswordToken: token });
}

async function updateUser(id, updates) {
  await ensureUsersTable();
  const user = await repository().findOneBy({ id });
  if (!user) return null;
  return repository().save(repository().merge(user, updates));
}

module.exports = {
  createUser,
  findUserByEmail,
  findUserById,
  findUserByVerificationToken,
  findUserByResetToken,
  updateUser
};
`;
  }
  if (database === "prisma") {
    return `const { database } = require("${databaseImport}");

async function createUser(input) {
  const user = await database.user.create({ data: { ...input, role: "user" } });
  return user;
}

async function findUserByEmail(email) {
  return database.user.findUnique({ where: { email } });
}

async function findUserById(id) {
  return database.user.findUnique({ where: { id } });
}

async function findUserByVerificationToken(token) {
  return database.user.findFirst({ where: { verificationToken: token } });
}

async function findUserByResetToken(token) {
  return database.user.findFirst({ where: { resetPasswordToken: token } });
}

async function updateUser(id, updates) {
  return database.user.update({ where: { id }, data: updates });
}

module.exports = {
  createUser,
  findUserByEmail,
  findUserById,
  findUserByVerificationToken,
  findUserByResetToken,
  updateUser
};
`;
  }
  const isMysql = database === "mysql2";
  const placeholder = isMysql ? "?" : "$1";
  const queryFunction = isMysql
    ? `async function query(sql, params) {
  const result = await database.query(sql, params);
  return result[0];
}`
    : `async function query(sql, params) {
  const result = await database.query(sql, params);
  return result.rows;
}`;
  const createUserStatement = isMysql
    ? `  await database.execute("INSERT INTO users (id, email, password_hash, role) VALUES (?, ?, ?, 'user')",
    [id, input.email, input.passwordHash]);
  if (input.verificationToken) {
    await database.execute("UPDATE users SET is_verified = ?, verification_token = ?, verification_token_expires = ? WHERE id = ?",
      [input.isVerified ? 1 : 0, input.verificationToken, input.verificationTokenExpires, id]);
  }
  return findUserByEmail(input.email);`
    : `  const rows = await query(
    "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, $3, 'user') RETURNING id, email, password_hash, role",
    [id, input.email, input.passwordHash]
  );
  if (input.verificationToken) {
    await query("UPDATE users SET is_verified = $1, verification_token = $2, verification_token_expires = $3 WHERE id = $4",
      [Boolean(input.isVerified), input.verificationToken, input.verificationTokenExpires, id]);
  }
  return findUserById(id);`;
  return `const { randomUUID } = require("node:crypto");
  const { database } = require("${databaseImport}");

let schemaReady;
async function ensureUsersTable() {
  if (!schemaReady) {
    schemaReady = database.query(\`CREATE TABLE IF NOT EXISTS users (
      id ${isMysql ? "CHAR(36)" : "UUID"} PRIMARY KEY,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'user',
      is_verified BOOLEAN NOT NULL DEFAULT FALSE,
      verification_token VARCHAR(255) NULL,
      verification_token_expires ${isMysql ? "TIMESTAMP NULL" : "TIMESTAMPTZ NULL"},
      reset_password_token VARCHAR(255) NULL,
      reset_password_expires ${isMysql ? "TIMESTAMP NULL" : "TIMESTAMPTZ NULL"},
      created_at ${isMysql ? "TIMESTAMP DEFAULT CURRENT_TIMESTAMP" : "TIMESTAMPTZ NOT NULL DEFAULT NOW()"}
    )\`);
  }
  await schemaReady;
}

${queryFunction}

function mapUser(user) {
  if (!user) return null;
  return {
    id: String(user.id),
    email: user.email,
    passwordHash: user.password_hash ?? user.passwordHash,
    role: user.role,
    isVerified: Boolean(user.is_verified ?? user.isVerified),
    verificationToken: user.verification_token ?? user.verificationToken ?? null,
    verificationTokenExpires: user.verification_token_expires ?? user.verificationTokenExpires ?? null,
    resetPasswordToken: user.reset_password_token ?? user.resetPasswordToken ?? null,
    resetPasswordExpires: user.reset_password_expires ?? user.resetPasswordExpires ?? null
  };
}

async function createUser(input) {
  await ensureUsersTable();
  const id = randomUUID();
${createUserStatement}
}

async function findUserByEmail(email) {
  await ensureUsersTable();
  const rows = await query("SELECT * FROM users WHERE email = ${placeholder}", [email]);
  return mapUser(rows[0]);
}

async function findUserById(id) {
  await ensureUsersTable();
  const rows = await query("SELECT * FROM users WHERE id = ${placeholder}", [id]);
  return mapUser(rows[0]);
}

async function findUserByVerificationToken(token) {
  await ensureUsersTable();
  const rows = await query("SELECT * FROM users WHERE verification_token = ${placeholder}", [token]);
  return mapUser(rows[0]);
}

async function findUserByResetToken(token) {
  await ensureUsersTable();
  const rows = await query("SELECT * FROM users WHERE reset_password_token = ${placeholder}", [token]);
  return mapUser(rows[0]);
}

async function updateUser(id, updates) {
  await ensureUsersTable();
  const fields = [];
  const params = [];
  const columnMap = {
    passwordHash: "password_hash",
    isVerified: "is_verified",
    verificationToken: "verification_token",
    verificationTokenExpires: "verification_token_expires",
    resetPasswordToken: "reset_password_token",
    resetPasswordExpires: "reset_password_expires"
  };
  for (const [key, val] of Object.entries(updates)) {
    const col = columnMap[key] || key;
    params.push(val);
    fields.push(col + " = " + (${JSON.stringify(placeholder)} === "?" ? "?" : "$" + params.length));
  }
  if (!fields.length) return findUserById(id);
  params.push(id);
  const idPlaceholder = ${JSON.stringify(placeholder)} === "?" ? "?" : "$" + params.length;
  await ${isMysql ? "database.execute" : "database.query"}("UPDATE users SET " + fields.join(", ") + " WHERE id = " + idPlaceholder, params);
  return findUserById(id);
}

module.exports = {
  createUser,
  findUserByEmail,
  findUserById,
  findUserByVerificationToken,
  findUserByResetToken,
  updateUser
};
`;
}

function authRoutesFile(extension: string, layout: Layout): string {
  const controller = relativeImport(layout.authRoutes, layout.authController);
  const asyncHandler = relativeImport(layout.authRoutes, "src/utils/async-handler." + extension);
  return `const express = require("express");
const { rateLimit } = require("express-rate-limit");
const controller = require("${controller}");
const { asyncHandler } = require("${asyncHandler}");

const router = express.Router();
const authRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
router.post("/register", authRateLimit, asyncHandler(controller.register));
router.post("/login", authRateLimit, asyncHandler(controller.login));
router.get("/verify-email", asyncHandler(controller.verifyEmail));
router.post("/verify-email", asyncHandler(controller.verifyEmail));
router.post("/resend-verification", authRateLimit, asyncHandler(controller.resendVerification));
router.post("/forgot-password", authRateLimit, asyncHandler(controller.forgotPassword));
router.post("/reset-password", authRateLimit, asyncHandler(controller.resetPassword));

module.exports = router;
`;
}

function authMiddlewareFile(extension: string): string {
  return `const jwt = require("jsonwebtoken");

function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    res.status(500).json({ error: "Authentication is not configured." });
    return;
  }
  if (typeof header !== "string" || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Bearer token required." });
    return;
  }
  try {
    const payload = jwt.verify(header.slice(7), secret, { algorithms: ["HS256"] });
    if (!payload || typeof payload !== "object" || typeof payload.sub !== "string" ||
        !["user", "admin"].includes(payload.role)) {
      res.status(401).json({ error: "Invalid token." });
      return;
    }
    res.locals.auth = { id: payload.sub, role: payload.role };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token." });
  }
}

function requireRole(role) {
  return function roleGuard(req, res, next) {
    if (!res.locals.auth) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (res.locals.auth.role !== role) {
      res.status(403).json({ error: "Insufficient permissions." });
      return;
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
`;
}
