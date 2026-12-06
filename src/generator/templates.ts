import type { Architecture, Orm } from "./project";

type ProjectFile = readonly [string, string];

export function getTemplateFiles(architecture: Architecture, orm: Orm): Map<string, string> {
  const files: ProjectFile[] = [
    ["package.json", JSON.stringify(packageManifest(orm), null, 2) + "\n"],
    ["tsconfig.json", generatedTsconfig],
    [".env.example", envExample(orm)],
    ["README.md", readme(architecture, orm)],
    ["src/app.ts", appFile(architecture)],
    ["src/server.ts", serverFile],
    ["src/config/database.ts", databaseFile(architecture, orm)],
    ...architectureFiles(architecture),
    ...ormFiles(architecture, orm)
  ];
  return new Map(files);
}

function packageManifest(orm: Orm): object {
  const dependencies: Record<string, string> = {
    dotenv: "^16.4.7",
    express: "^4.21.2"
  };
  const devDependencies: Record<string, string> = {
    "@types/express": "^4.17.21",
    "@types/node": "^22.15.30",
    tsx: "^4.19.3",
    typescript: "^5.8.3"
  };
  const scripts: Record<string, string> = {
    build: "tsc -p tsconfig.json",
    dev: "tsx watch src/server.ts",
    start: "node dist/server.js"
  };

  if (orm === "typeorm" || orm === "typeorm-mysql") {
    dependencies["reflect-metadata"] = "^0.2.2";
    dependencies.typeorm = "^0.3.22";
    if (orm === "typeorm-mysql") dependencies.mysql2 = "^3.14.0";
    else dependencies.pg = "^8.14.1";
  } else if (orm === "prisma") {
    dependencies["@prisma/client"] = "^6.6.0";
    devDependencies.prisma = "^6.6.0";
    scripts["db:generate"] = "prisma generate";
    scripts.postinstall = "prisma generate";
  } else {
    dependencies.mongoose = "^8.13.2";
  }

  return {
    name: "Node-app",
    version: "1.0.0",
    private: true,
    scripts,
    dependencies,
    devDependencies
  };
}

const generatedTsconfig = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "moduleResolution": "node",
    "rootDir": "src",
    "outDir": "dist",
    "strict": true,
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

function envExample(orm: Orm): string {
  const databaseUrl = orm === "mongoose"
    ? "mongodb://127.0.0.1:27017/Node"
    : orm === "typeorm-mysql"
      ? "mysql://root:password@localhost:3306/Node"
      : "postgresql://postgres:password@localhost:5432/Node";
  return `PORT=3000\nDATABASE_URL=${databaseUrl}\n`;
}

function readme(architecture: Architecture, orm: Orm): string {
  const architectureName = architecture === "mvc" ? "MVC" : "feature-based MVC";
  const ormName = orm === "typeorm" ? "PostgreSQL with TypeORM"
    : orm === "typeorm-mysql" ? "MySQL with TypeORM"
      : orm === "prisma" ? "Prisma" : "Mongoose";
  const prismaInstructions = orm === "prisma"
    ? "\nFor Prisma, run `npm run db:generate` after installing dependencies and whenever you change `prisma/schema.prisma`.\n"
    : "\n";
  return `# Node starter

Generated with the ${architectureName} layout and ${ormName}.

## Run locally

1. Install dependencies with \`npm install\`.
2. Copy \`.env.example\` to \`.env\` and set \`DATABASE_URL\` for your database.
3. Make sure the configured database is available.
${prismaInstructions}4. Start the development server with \`npm run dev\`.

The starter exposes \`GET /health\`. It demonstrates project structure and a database connection; CRUD, authentication, and authorization features are not included yet.
`;
}

function appFile(architecture: Architecture): string {
  const routesImport = architecture === "mvc"
    ? `import healthRoutes from "./routes/health.routes";`
    : `import healthRoutes from "./features/health/health.routes";`;
  return `import express, { type Express } from "express";
${routesImport}

export function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use("/health", healthRoutes);
  return app;
}
`;
}

const serverFile = `import "dotenv/config";
import { createApp } from "./app";
import { connectDatabase } from "./config/database";

const port = Number(process.env.PORT ?? 3000);

async function start(): Promise<void> {
  await connectDatabase();
  const app = createApp();
  app.listen(port, () => console.log(\`Node server listening on port \${port}\`));
}

void start().catch((error: unknown) => {
  console.error("Node server failed to start.", error);
  process.exitCode = 1;
});
`;

function databaseFile(architecture: Architecture, orm: Orm): string {
  if (orm === "typeorm" || orm === "typeorm-mysql") {
    const modelPath = architecture === "mvc" ? "../models/item.entity" : "../features/items/item.entity";
    const isMysql = orm === "typeorm-mysql";
    const databaseName = isMysql ? "MySQL" : "PostgreSQL";
    return `import "reflect-metadata";
import { DataSource } from "typeorm";
import { Item } from "${modelPath}";

export const database = new DataSource({
  type: "${isMysql ? "mysql" : "postgres"}",
  url: process.env.DATABASE_URL,
  entities: [Item],
  synchronize: false
});

export async function connectDatabase(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set before connecting to ${databaseName}.");
  }
  await database.initialize();
}
`;
  }
  if (orm === "prisma") {
    return `import { PrismaClient } from "@prisma/client";

export const database = new PrismaClient();

export async function connectDatabase(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set before connecting to PostgreSQL.");
  }
  await database.$connect();
}
`;
  }
  return `import mongoose from "mongoose";

export async function connectDatabase(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set before connecting to MongoDB.");
  }
  await mongoose.connect(databaseUrl);
}
`;
}

function architectureFiles(architecture: Architecture): ProjectFile[] {
  if (architecture === "mvc") {
    return [
      ["src/controllers/health.controller.ts", `import { Request, Response } from "express";

export function getHealth(_request: Request, response: Response): void {
  response.json({ status: "ok" });
}
`],
      ["src/routes/health.routes.ts", `import { Router } from "express";
import { getHealth } from "../controllers/health.controller";

const router = Router();
router.get("/", getHealth);

export default router;
`]
    ];
  }
  return [
    ["src/features/health/health.service.ts", `export function getHealthStatus(): { status: string } {
  return { status: "ok" };
}
`],
    ["src/features/health/health.controller.ts", `import { Request, Response } from "express";
import { getHealthStatus } from "./health.service";

export function getHealth(_request: Request, response: Response): void {
  response.json(getHealthStatus());
}
`],
    ["src/features/health/health.routes.ts", `import { Router } from "express";
import { getHealth } from "./health.controller";

const router = Router();
router.get("/", getHealth);

export default router;
`]
  ];
}

function ormFiles(architecture: Architecture, orm: Orm): ProjectFile[] {
  const modelDirectory = architecture === "mvc" ? "src/models" : "src/features/items";
  if (orm === "typeorm") {
    return [[`${modelDirectory}/item.entity.ts`, `import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
export class Item {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 120 })
  name!: string;
}
`]];
  }
  if (orm === "typeorm-mysql") {
    return [[`${modelDirectory}/item.entity.ts`, `import { Column, Entity, PrimaryColumn } from "typeorm";

@Entity()
export class Item {
  @PrimaryColumn({ type: "char", length: 36 })
  id!: string;

  @Column({ type: "varchar", length: 120 })
  name!: string;
}
`]];
  }
  if (orm === "mongoose") {
    return [[`${modelDirectory}/item.model.ts`, `import { model, Schema } from "mongoose";

export interface Item {
  name: string;
}

const itemSchema = new Schema<Item>(
  {
    name: { type: String, required: true, trim: true }
  },
  { timestamps: true }
);

export const ItemModel = model<Item>("Item", itemSchema);
`]];
  }
  return [["prisma/schema.prisma", `generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Item {
  id        String   @id @default(uuid()) @db.Uuid
  name      String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}
`]];
}
