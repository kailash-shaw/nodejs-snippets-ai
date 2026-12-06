# Complete User Guide & Documentation: Node.js Snippets & AI

Welcome to the comprehensive user guide for **Node.js Snippets & AI (v0.2.0)**. This document walks you through every feature, architectural pattern, command, and snippet provided by the extension.

---

## Table of Contents	

1. [Getting Started &amp; Installation](#1-getting-started--installation)
2. [Activity Bar Side Menu Walkthrough](#2-activity-bar-side-menu-walkthrough)
3. [Command Palette Reference (`nd-` commands)](#3-command-palette-reference-nd--commands)
4. [Scaffolding a Backend Project](#4-scaffolding-a-backend-project)
5. [Generating Components (Controllers, Models, Routes, Middlewares)](#5-generating-components)
6. [Complete Authentication &amp; Email Verification Pipeline](#6-complete-authentication--email-verification-pipeline)
7. [Production Backend Utilities (11-in-1 Suite)](#7-production-backend-utilities-11-in-1-suite)
8. [Database &amp; ORM Relationships](#8-database--orm-relationships)
9. [Pagination Engine](#9-pagination-engine)
10. [File Uploads (Multer &amp; AWS S3)](#10-file-uploads-multer--aws-s3)
11. [Security Hardening Reference](#11-security-hardening-reference)
12. [Troubleshooting &amp; FAQs](#12-troubleshooting--faqs)

---

## 1. Getting Started & Installation

### Requirements

- VS Code `^1.90.0` or later
- Node.js `>= 20.0.0`
- TypeScript `>= 5.0.0` (for TypeScript projects)

### Installation

Open the Extensions view in VS Code (`Ctrl+Shift+X` / `Cmd+Shift+X`), search for `Node.js Snippets & AI`, and click **Install**.

---

## 2. Activity Bar Side Menu Walkthrough

Click on the **Node.js** icon in your left Activity Bar. You will find three organized views:

```
┌────────────────────────────────────────────────────────┐
│  NODE.JS TOOLS & SNIPPETS (SIDEBAR)                    │
├────────────────────────────────────────────────────────┤
│ ▾ COMPONENT GENERATORS                                 │
│   🚀 Full CRUD Resource (Controller+Model+Route+MW)   │
│   🎮 Controller Generator (CRUD / Rich Pagination/Flat)│
│   🗄️ Model Generator (Auto-detects Prisma/Mongoose...)  │
│   🛣️ Route Generator (Bound to Controller / Standalone)│
│   🛡️ Middleware Generator (Typed Handler + Auto-Mount) │
├────────────────────────────────────────────────────────┤
│ ▾ PROJECT SCAFFOLDING                                  │
│   🏗️ Generate Backend Starter (MVC/Feature/Layered)    │
│   ➕ Add Protected CRUD Module                         │
│   🔐 Generate JWT Auth (Full Verification & Reset)     │
│   📦 Generate All Utilities (11-in-1 Production Suite) │
│   🧰 Add Backend Utilities (Selective Installation)    │
│   📖 Setup Swagger OpenAPI Docs (/api-docs)            │
├────────────────────────────────────────────────────────┤
│ ▾ SNIPPETS EXPLORER (Click to Insert into Active File) │
│   ▸ 🔗 ORM & ODM Relationships                         │
│   ▸ 📑 Pagination & Queries                            │
│   ▸ ⚡ Redis Utilities                                 │
│   ▸ 📁 File Upload                                     │
│   ▸ 📧 Email & Full Auth                               │
│   ▸ 🛠️ Express Boilerplate                             │
└────────────────────────────────────────────────────────┘
```

- **Component Generators**: Click any item to run the interactive generator with auto-mounting.
- **Project Scaffolding**: Click to initialize an entire project or add major feature packs.
- **Snippets Explorer**: Expand categories and click any leaf node to insert production-ready code into your active editor tab.

---

## 3. Command Palette Reference (`nd-` commands)

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and type `nd-`:

```
nd-init          ➔ Generate Backend Starter (Express MVC / Feature / Layered)
nd-generate      ➔ Generate Component (Controller / Model / Route / Middleware / Resource)
nd-add-module    ➔ Add Protected CRUD Module to existing project
nd-auth          ➔ Generate JWT Auth with Email Verification & Password Reset
nd-utils-all     ➔ Generate All 11 Backend Utilities (1-Click)
nd-utils         ➔ Add Backend Utilities (Selective QuickPick)
nd-swagger       ➔ Setup Swagger OpenAPI Documentation & /api-docs route
nd-refresh       ➔ Refresh Side Menu
nd-insert-snippet➔ Insert Snippet into active editor
```

---

## 4. Scaffolding a Backend Project

Run `nd-init` or click **Generate Backend Starter** in the side menu.

### Step 1: Choose Architecture

- **MVC**: Standard controllers, services, repositories, and routes in `src/`.
- **Feature-based MVC**: Grouped by business domain (`src/features/items/`, `src/features/auth/`).
- **Layered**: Enterprise separation of concerns with isolated modules (`src/modules/`).

### Step 2: Choose Language

- **TypeScript**: Typed schemas, interfaces, compile scripts, and `tsconfig.json`.
- **JavaScript**: ESM (`"type": "module"`) or CommonJS (`require`).

### Step 3: Choose Database Driver

- **MongoDB (Mongoose)**: Document ODM with schema definitions and index definitions.
- **PostgreSQL (Prisma)**: Declarative schema models in `prisma/schema.prisma`.
- **PostgreSQL (TypeORM)**: Entity decorators and repository mappings.
- **MySQL (TypeORM + mysql2)**: Dual driver configuration for MySQL relational schemas.
- **PostgreSQL (pg)**: Raw parameterized SQL queries with client connection pools.
- **MySQL (mysql2)**: High-speed binary MySQL queries.

---

## 5. Generating Components

Run `nd-generate` or click any generator under **Component Generators**.

```mermaid
flowchart TD
    Start["nd-generate"] --> Choice{"Select Component Type"}
    Choice -->|"Resource"| Res["Full CRUD Resource: Controller + Model + Route + Middleware"]
    Choice -->|"Controller"| CtlStyle{"Choose Style"}
    CtlStyle -->|"CRUD"| CrudCtl["CRUD Controller with Rich Pagination Metadata"]
    CtlStyle -->|"Flat"| FlatCtl["Flat Controller with Custom Handlers"]
    Choice -->|"Model"| DetectORM{"Auto-Detect ORM from Root"}
    DetectORM -->|"Prisma"| PrismaM["Prisma Model (Safe Merge into schema.prisma)"]
    DetectORM -->|"Mongoose"| MongoM["Mongoose Schema & Model"]
    DetectORM -->|"TypeORM"| TypeORMM["TypeORM Entity"]
    DetectORM -->|"Sequelize"| SeqM["Sequelize Model"]
    Choice -->|"Route"| MapRoute{"Map to Controller?"}
    MapRoute -->|"Yes"| BindCtl["Express Router bound to controller actions"]
    MapRoute -->|"Standalone"| StandRoute["Standalone Router with inline stubs"]
    Choice -->|"Middleware"| MW["Typed Middleware with auto-mount in server file"]
```

### Auto-Registration

When you generate routes or middlewares:

1. The generator scans your server entrypoint (`src/app.ts`, `src/server.ts`, etc.).
2. Inserts the import statement.
3. Automatically mounts `app.use("/api/<name>", <name>Routes);` or `app.use(<middleware>);` in the optimal position.

---

## 6. Complete Authentication & Email Verification Pipeline

Scaffolded via `nd-auth`:

### Security Features

- **Bcrypt Work Factor 12**: Slow hashing to mitigate brute-force attacks.
- **256-bit Crypto Tokens**: `crypto.randomBytes(32).toString("hex")` for verification and reset tokens.
- **Timing-Attack Resistance**: Generic responses on `forgotPassword` and `resendVerification` to prevent email enumeration.
- **Token Expiry**: Verification tokens expire in 24 hours; reset tokens expire in 1 hour.
- **Password Policies**: Enforces 12 to 128 character passwords.
- **Sanitized Outputs**: User objects exclude `passwordHash`, `verificationToken`, and `resetPasswordToken`.

### API Endpoints

#### 1. Register Account

```http
POST /api/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SuperSecurePassword123!"
}
```

*Response (`201 Created`):*

```json
{
  "user": {
    "id": "1",
    "email": "user@example.com",
    "role": "user",
    "isVerified": false
  },
  "verificationToken": "e7b0c3f4...",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6..."
}
```

#### 2. Verify Email

```http
GET /api/auth/verify-email?token=e7b0c3f4...
```

*Response (`200 OK`):*

```json
{
  "verified": true
}
```

#### 3. Forgot Password

```http
POST /api/auth/forgot-password
Content-Type: application/json

{
  "email": "user@example.com"
}
```

*Response (`200 OK`):*

```json
{
  "message": "If an account exists with that email, a password reset link has been sent."
}
```

#### 4. Reset Password

```http
POST /api/auth/reset-password
Content-Type: application/json

{
  "token": "a4d8f1e2...",
  "newPassword": "BrandNewSecurePassword456!"
}
```

---

## 7. Production Backend Utilities (11-in-1 Suite)

Run `nd-utils-all` to generate all 11 utilities at once:

1. **Redis Client (`src/config/redis.ts`)**: Reconnection backoff, ping health check, graceful shutdown.
2. **Redis Idempotency Middleware (`src/middleware/idempotency.ts`)**: Redis distributed locks with `Idempotency-Key` headers to prevent duplicate operations.
3. **Redis Rate Limiter (`src/middleware/rate-limiter.ts`)**: Sliding-window rate limiter using Redis sorted sets (`ZSET`) and `X-RateLimit-*` headers.
4. **Redis Cache Helper (`src/utils/cache.ts`)**: `getOrSet(key, ttl, fetcher)` and non-blocking `SCAN` pattern invalidation.
5. **Multer File Uploads (`src/middleware/upload.ts`)**: Disk uploads with UUID filenames, 5MB limit, and strict MIME-type whitelists.
6. **AWS S3 Upload (`src/utils/s3-upload.ts`)**: Direct file buffer upload using AWS SDK v3 `PutObjectCommand`.
7. **Email Service (`src/services/email.service.ts`)**: Nodemailer transport with responsive HTML templates for notifications, email verification, and password resets.
8. **Structured Logger (`src/config/logger.ts`)**: Pino logger with HTTP request logging middleware.
9. **Slow Query Logging (`src/utils/slow-query.ts`)**: Wraps slow database operations and logs warnings if duration exceeds thresholds.
10. **Global Error Handler (`src/middleware/Node-error-handler.ts`)**: `AppError` class and centralized Express error handling shielding internal errors in production.
11. **Swagger OpenAPI Docs (`src/config/swagger.ts`)**: Interactive `/api-docs` Swagger UI and OpenAPI 3.0 JSDoc spec generator.

---

## 8. Database & ORM Relationships

Available via snippets (`nd-m-rel-*`, `nd-prisma-rel-*`, `nd-typeorm-rel-*`, `nd-seq-rel-*`) or the **Snippets Explorer**:

### Mongoose Relationships

- 1-to-1 Referenced (`nd-m-rel-1to1-ref`)
- 1-to-1 Embedded Subdocument (`nd-m-rel-1to1-embed`)
- 1-to-Many Child Referencing (`nd-m-rel-1tomany-child`)
- 1-to-Many Parent Referencing (`nd-m-rel-1tomany-parent`)
- 1-to-Many Embedded Array (`nd-m-rel-1tomany-embed`)
- Many-to-Many Bidirectional (`nd-m-rel-manytomany`)
- Virtual Populate (`nd-m-virtual-populate`)
- Polymorphic Discriminator (`nd-m-polymorphic`)
- ACID Transaction (`nd-m-transaction`)
- Deep Populate (`nd-m-populate-query`)

### Prisma Relationships

- 1-to-1 with Unique Foreign Key (`nd-prisma-rel-1to1`)
- 1-to-Many with Cascade (`nd-prisma-rel-1tomany`)
- Implicit Many-to-Many (`nd-prisma-rel-manytomany-implicit`)
- Explicit Many-to-Many Join Table (`nd-prisma-rel-manytomany-explicit`)
- Self-Referencing Tree (`nd-prisma-rel-self`)

### TypeORM Relationships

- `@OneToOne` with `@JoinColumn` (`nd-typeorm-rel-1to1`)
- `@OneToMany` & `@ManyToOne` mapping (`nd-typeorm-rel-1tomany`)
- `@ManyToMany` with `@JoinTable` (`nd-typeorm-rel-manytomany`)

---

## 9. Pagination Engine

### Rich Pagination Metadata (`nd-page-full`)

Calculates safe boundaries and returns:

```typescript
{
  page: 2,
  limit: 20,
  total: 55,
  totalPages: 3,
  hasPrevPage: true,
  hasNextPage: true,
  prevPage: 1,
  nextPage: 3,
  hasMore: true,
  startIndex: 21,
  endIndex: 40
}
```

---

## 10. File Uploads (Multer & AWS S3)

### Multer Disk Upload (`nd-upload-disk`)

- Generates random UUID filenames (`randomUUID() + extension`).
- Restricts extensions to `.jpg`, `.png`, `.webp`, `.pdf`.
- Enforces 5MB limit.

### AWS S3 v3 (`nd-upload-s3`)

```typescript
import { uploadToS3 } from "./utils/s3-upload";

const result = await uploadToS3(req.file.buffer, req.file.originalname, req.file.mimetype, "avatars");
console.log("File uploaded to:", result.url);
```

---

## 11. Security Hardening Reference

| Threat                                  | Extension Defense                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------ |
| **Brute Force Passwords**         | Bcrypt work factor 12 rounds on all password hashes.                           |
| **Token Guessing**                | `crypto.randomBytes(32)` providing 256 bits of cryptographic entropy.        |
| **User Enumeration**              | Timing-safe generic responses on auth endpoints.                               |
| **HTML Injection / XSS in Email** | `escapeHtml()` applied to all dynamic email variables.                       |
| **Path Traversal in Uploads**     | Filenames replaced with `randomUUID()`; folder paths sanitized.              |
| **Unbounded Key Storage (Redis)** | Key length and character whitelist enforced (`/^[a-zA-Z0-9_\-.:]{1,128}$/`). |
| **Data Leakage in Errors**        | 500 internal errors obscured in production responses.                          |

---

## 12. Troubleshooting & FAQs

### Q: Why didn't auto-mount patch my server file?

If your server file uses an unconventional pattern, the extension writes all code files to disk and logs an informational notice with manual registration instructions.

### Q: Will adding a Prisma model erase my existing schema?

No. The Prisma merger preserves existing models, datasources, and client generator configs.

### Q: Can I install utilities into an existing project?

Yes. Run `nd-utils` or `nd-utils-all` in any Node.js project. It merges dependencies into `package.json` without overwriting existing fields.
