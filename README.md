# Node.js Snippets & AI (v0.2.0)

[![Tests](<https://img.shields.io/badge/tests-106%20passed-brightgreen.svg>)]()
[![Node.js](<https://img.shields.io/badge/node-%3E%3D22-blue.svg>)]()
[![TypeScript](https://img.shields.io/badge/typescript-5.8.3-blue.svg)]()
[![License](https://img.shields.io/badge/license-MIT-green.svg)]()

> **The all-in-one developer companion and code scaffolding extension for Express, TypeScript, and modern Node.js backends.**

Inspired by top Visual Studio Marketplace extensions like **Node.js Snippets & Tools** and **Mongo Snippets for Node-js**, **Node.js Snippets & AI** provides an interactive **Side Menu**, **intelligent component generators**, **production backend scaffolding**, **all ORM/ODM relationship snippets**, **11-in-1 backend utilities**, **Swagger OpenAPI 3.0 docs**, and an **enterprise-grade authentication flow** with email verification and password reset.

---

## 📸 Visual Overview & Demos

![Node.js Tools Sidebar Demo](resources/sidebar-image.png)

```
┌────────────────────────────────────────────────────────┐
│  NODE.JS TOOLS & SNIPPETS (ACTIVITY BAR SIDEBAR)       │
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
│   ▸ 🔗 ORM & ODM Relationships (Mongoose/Prisma/TypeORM│
│   ▸ 📑 Pagination & Queries (Full Metadata & Array)    │
│   ▸ ⚡ Redis Utilities (Idempotency, Rate Limit, Cache)│
│   ▸ 📁 File Uploads (Multer Disk/Memory, AWS S3)       │
│   ▸ 📧 Email & Full Auth (Notify, Verify, Reset)       │
│   ▸ 🛠️ Express Boilerplate (Controllers, Routers, MW)   │
└────────────────────────────────────────────────────────┘
```

---

## ⚡ Standardized `nd-` Commands

Every command is standardized with the clean, memorable **`nd-`** prefix:

| Command                                  | Palette Shortcode               | Description                                                               |
| ---------------------------------------- | ------------------------------- | ------------------------------------------------------------------------- |
| `nodejs-snippets-ai.initialize`        | **`nd-init`**           | Scaffold full Express backend (MVC, Feature, or Layered architecture)     |
| `nodejs-snippets-ai.generateComponent` | **`nd-generate`**       | Generate Controller, Model, Route, Middleware, or Full Resource           |
| `nodejs-snippets-ai.addModule`         | **`nd-add-module`**     | Scaffold a protected CRUD module into an existing Express project         |
| `nodejs-snippets-ai.generateAuth`      | **`nd-auth`**           | Generate JWT Auth with signup confirmation, email verify & password reset |
| `nodejs-snippets-ai.addAllUtilities`   | **`nd-utils-all`**      | **1-Click Generation of all 11 production backend utilities**       |
| `nodejs-snippets-ai.addUtilities`      | **`nd-utils`**          | Selectively install backend utilities (Redis, S3, Email, Logger...)       |
| `nodejs-snippets-ai.setupSwagger`      | **`nd-swagger`**        | Configure Swagger OpenAPI 3.0 JSDoc spec and mount `/api-docs`          |
| `nodejs-snippets-ai.refreshSideMenu`   | **`nd-refresh`**        | Reload and refresh all Activity Bar tree views                            |
| `nodejs-snippets-ai.insertSnippet`     | **`nd-insert-snippet`** | Insert selected snippet directly into the active editor                   |
| `Node.ninit`                           | **`nd-ninit`**          | Initialize legacy project template                                        |

---

## 🗂️ Clean, Non-Duplicated Side Menu

The Activity Bar side menu is structured into three dedicated, distinct views:

1. **Component Generators**:
   Focused strictly on generating individual Express application components:

   - **Full CRUD Resource**: Generates Controller + Model + Route + Middleware in one shot with auto-registration.
   - **Controller Generator**: Generates either a full CRUD controller with rich pagination metadata or a clean flat controller.
   - **Model Generator**: Detects your installed database/ORM and scaffolds matching schemas for Mongoose, Prisma, TypeORM, or Sequelize.
   - **Route Generator**: Supports binding directly to an existing controller or creating a standalone router.
   - **Middleware Generator**: Generates typed middleware with automatic mounting into your Express server entrypoint.
2. **Project Scaffolding**:
   Handles project-level scaffolding and integrations:

   - **Generate Backend Starter**: Choice of MVC, Feature, or Layered architecture with 6 database drivers.
   - **Add Protected CRUD Module**: Safely injects new resource folders and updates your server.
   - **Generate JWT Auth**: Scaffolds complete authentication with email confirmation, verification links, and password reset.
   - **Generate All Utilities (11-in-1)**: Instant 1-click installation of all production helpers.
   - **Add Backend Utilities (Selective)**: Multi-select dialog to choose exact utilities.
   - **Setup Swagger OpenAPI Docs**: Configures interactive documentation at `/api-docs`.
3. **Snippets Explorer (Click to Insert)**:
   A complete library of snippets. Clicking any leaf node inserts the code directly into your active code editor.

---

## 🚀 Key Features Walkthrough

### 1. 11-in-1 Backend Utilities Suite

Install all 11 utilities with 1 click via `nd-utils-all` or the side menu:

```
src/
├── config/
│   ├── redis.ts           # ioredis client with reconnection strategy & health checks
│   ├── logger.ts          # Pino high-performance logger + HTTP request logger
│   └── swagger.ts         # Swagger UI & OpenAPI 3.0 definition
├── middleware/
│   ├── idempotency.ts     # Redis-backed distributed lock (Idempotency-Key)
│   ├── rate-limiter.ts    # Sliding-window atomic Redis rate limiter
│   ├── upload.ts          # Multer disk upload with UUIDs & MIME validation
│   └── Node-error-handler.ts # AppError class & centralized Express error handler
├── services/
│   └── email.service.ts   # Nodemailer HTML notifications, verification & reset links
└── utils/
    ├── cache.ts           # Cache-aside getOrSet wrapper & SCAN invalidation
    ├── s3-upload.ts       # AWS SDK v3 S3 file upload utility
    └── slow-query.ts      # Timed database query duration logger
```

### 2. Complete Authentication & Verification Flow

Scaffolds a complete auth pipeline across all supported databases (**Prisma**, **Mongoose**, **TypeORM**, **MySQL2**, **PostgreSQL**):

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API as Express API
    participant Mail as Email Service
    participant DB as Database (ORM/SQL)

    Note over User, DB: Signup & Email Verification
    User->>API: POST /api/auth/register (email, password)
    API->>API: Hash password (bcrypt cost 12), generate 256-bit token
    API->>DB: Save user (is_verified = false, verification_token)
    API->>Mail: sendVerificationEmail(token, link)
    API-->>User: 201 Created (verificationToken, user)

    User->>API: GET /api/auth/verify-email?token=xyz
    API->>DB: Validate token & expiration
    API->>DB: Update user (is_verified = true, clear token)
    API-->>User: 200 OK (verified: true)

    Note over User, DB: Password Reset Flow
    User->>API: POST /api/auth/forgot-password (email)
    API->>DB: Find user (timing-safe, prevents email enumeration)
    API->>DB: Save reset_password_token (expires in 1 hour)
    API->>Mail: sendPasswordResetEmail(resetToken, link)
    API-->>User: 200 OK (Generic success message)

    User->>API: POST /api/auth/reset-password (token, newPassword)
    API->>DB: Verify reset token & expiration
    API->>API: Hash new password (bcrypt cost 12)
    API->>DB: Update password_hash, clear reset token
    API-->>User: 200 OK (Password updated successfully)
```

#### Authentication Endpoints:

- `POST /api/auth/register`: Creates account, generates 24-hr verification token, dispatches email.
- `GET` & `POST /api/auth/verify-email`: Validates token and activates account.
- `POST /api/auth/resend-verification`: Resends activation token (timing-safe).
- `POST /api/auth/login`: Verifies credentials and returns signed JWT (15m expiry).
- `POST /api/auth/forgot-password`: Generates 1-hour secure reset token (timing-safe).
- `POST /api/auth/reset-password`: Validates token, hashes new password with bcrypt, and invalidates token.

---

### 3. Smart ORM & Database Auto-Detection

When running `nd-generate` to create models or full resources, the extension inspects your project root and auto-selects the ORM/ODM:

- `@prisma/client` or `prisma` ➔ **Prisma ORM**
- `mongoose` ➔ **Mongoose ODM**
- `typeorm` ➔ **TypeORM**
- `sequelize` ➔ **Sequelize ORM**

*No repetitive prompts—it uses what your project already has!*

---

### 4. Controller Styles: Full CRUD vs. Flat

- **CRUD Controller (`nd-ctl-crud`)**: Includes rich pagination metadata:
  ```json
  {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8,
    "hasPrevPage": false,
    "hasNextPage": true,
    "prevPage": null,
    "nextPage": 2,
    "hasMore": true,
    "startIndex": 1,
    "endIndex": 20
  }
  ```
- **Flat Controller (`nd-ctl-flat`)**: Clean, minimalist action handlers for custom workflows.

---

### 5. Safe Prisma Model Merging

When generating new Prisma models into `prisma/schema.prisma`:

- Existing `datasource db` and `generator client` blocks are **preserved**.
- Pre-existing models are **never overwritten or wiped**.
- If a model with the same name exists, it is cleanly updated in place.

---

## 🔒 Security Best Practices & Hardening

This extension is built with defense-in-depth principles:

1. **Password Hashing**: Bcrypt with a work factor of **12 rounds** (`bcrypt.hash(password, 12)`).
2. **Cryptographic Entropy**: Email verification and password reset tokens use `crypto.randomBytes(32).toString("hex")` (256 bits of cryptographically secure pseudo-random entropy).
3. **Timing-Safe Auth & Enumeration Defense**:
   - `forgotPassword` and `resendVerification` return identical generic success responses whether an email exists or not, preventing username/email enumeration.
   - Login returns generic `"Invalid email or password."`.
4. **HTML Email XSS Sanitization**:
   - Outgoing email templates automatically escape user input via `escapeHtml()` (`&`, `<`, `>`, `"`, `'`), preventing HTML injection in webmail clients.
5. **Safe File Uploads**:
   - Multer disk storage writes files as `randomUUID() + extension`, eliminating path traversal (`../../etc/passwd`) and filename spoofing.
   - Enforces an extension/MIME whitelist (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`) and a 5MB limit.
   - S3 uploads sanitize folder paths (`/[^a-zA-Z0-9_\-\/]/g`) and file extensions.
6. **Input & Key Sanitization**:
   - `Idempotency-Key` headers are restricted to safe alphanumeric characters (`/^[a-zA-Z0-9_\-.:]{1,128}$/`).
   - Rate limiter Redis keys sanitize client IPs and identifiers.
7. **Production Error Shielding**:
   - The global error handler shields internal server errors (500+) from clients, returning `"Internal server error"` while logging full stack traces server-side.

---

## 📑 Standardized Snippet Cheatsheet (`nd-`)

### 1. ORM & ODM Relationships (`orm-odm.code-snippets`)

| Prefix                                | Description                                      | ORM / ODM |
| ------------------------------------- | ------------------------------------------------ | --------- |
| `nd-m-rel-1to1-ref`                 | 1-to-1 referenced relationship with unique index | Mongoose  |
| `nd-m-rel-1to1-embed`               | 1-to-1 embedded subdocument                      | Mongoose  |
| `nd-m-rel-1tomany-child`            | 1-to-Many child array referencing                | Mongoose  |
| `nd-m-rel-1tomany-parent`           | 1-to-Many parent referencing on child            | Mongoose  |
| `nd-m-rel-1tomany-embed`            | 1-to-Many embedded subdocument array             | Mongoose  |
| `nd-m-rel-manytomany`               | Many-to-Many bidirectional relationship          | Mongoose  |
| `nd-m-virtual-populate`             | Virtual populate without storing IDs array       | Mongoose  |
| `nd-m-polymorphic`                  | Discriminator polymorphic model inheritance      | Mongoose  |
| `nd-m-transaction`                  | Multi-document ACID transaction session          | Mongoose  |
| `nd-m-populate-query`               | Nested multi-level populate query                | Mongoose  |
| `nd-prisma-rel-1to1`                | 1-to-1 `@relation` with `@unique` cascade    | Prisma    |
| `nd-prisma-rel-1tomany`             | 1-to-Many `@relation` with index and cascade   | Prisma    |
| `nd-prisma-rel-manytomany-implicit` | Implicit Many-to-Many join table                 | Prisma    |
| `nd-prisma-rel-manytomany-explicit` | Explicit Many-to-Many join model                 | Prisma    |
| `nd-prisma-rel-self`                | Recursive self-referencing hierarchy             | Prisma    |
| `nd-typeorm-rel-1to1`               | `@OneToOne` & `@JoinColumn` mapping          | TypeORM   |
| `nd-typeorm-rel-1tomany`            | `@OneToMany` & `@ManyToOne` mapping          | TypeORM   |
| `nd-typeorm-rel-manytomany`         | `@ManyToMany` & `@JoinTable` mapping         | TypeORM   |
| `nd-seq-rel-1to1`                   | `hasOne` & `belongsTo` association           | Sequelize |
| `nd-seq-rel-1tomany`                | `hasMany` & `belongsTo` association          | Sequelize |
| `nd-seq-rel-manytomany`             | `belongsToMany` with through table             | Sequelize |

### 2. Redis Utilities (`redis-utilities.code-snippets`)

| Prefix                   | Description                                                            |
| ------------------------ | ---------------------------------------------------------------------- |
| `nd-redis-connect`     | ioredis client with reconnection strategy and graceful shutdown        |
| `nd-redis-idempotency` | Redis atomic lock `SET NX EX` idempotency middleware                 |
| `nd-redis-ratelimit`   | Sliding-window atomic rate limiter with `X-RateLimit-*` headers      |
| `nd-redis-cache`       | Cache-aside `getOrSet()` wrapper & non-blocking `SCAN` invalidator |
| `nd-redis-pubsub`      | Redis Pub/Sub publisher and subscriber helper                          |

### 3. File Uploads (`file-upload.code-snippets`)

| Prefix                   | Description                                           |
| ------------------------ | ----------------------------------------------------- |
| `nd-upload-disk`       | Multer disk storage with UUID filenames & 5MB limit   |
| `nd-upload-memory`     | Multer memory storage for in-memory buffer processing |
| `nd-upload-single`     | Express single file upload route handler              |
| `nd-upload-multi`      | Express multiple file upload route handler            |
| `nd-upload-s3`         | AWS SDK v3 direct S3 `PutObjectCommand` upload      |
| `nd-upload-cloudinary` | Cloudinary buffer upload stream helper                |

### 4. Email & Full Auth (`generators.code-snippets`)

| Prefix              | Description                                          |
| ------------------- | ---------------------------------------------------- |
| `nd-email-notify` | Transactional branded HTML notification email sender |
| `nd-email-verify` | Signup email verification confirmation handler       |
| `nd-email-reset`  | Password reset email dispatcher and token validator  |
| `nd-auth-full`    | Complete 6-endpoint Express Auth Router              |

---

## 🧪 Testing & Quality Assurance

Run the test suite:

```bash
npm test
```

Current Test Status:

```
✔ 106 tests passed across 19 suites (0 failed)
```

- Transpiles every generated TypeScript template with `ts.transpileModule` (0 diagnostic errors).
- Verifies manifest parity across `package.json`, `extension.ts`, and `activationEvents`.
- Tests all database migrations, ORM relationship snippets, server patching, and Redis helpers.

---

## 🚀 Automated Marketplace Publishing

Releases are published to the Visual Studio Marketplace by GitHub Actions using Trusted Publishing (OIDC). No Azure DevOps Personal Access Token or GitHub secret is required.

### One-time Marketplace setup

1. In [publisher management](https://marketplace.visualstudio.com/manage), select the `nodejs-snippets-ai` publisher and open **Trusted Publishing**.
2. Create a policy with:
   - **Policy name**: `GitHub Actions`
   - **Repository owner**: `kailash-shaw`
   - **Repository**: `nodejs-snippets-ai`
   - **Workflow**: `publish.yml`
   - **Environment**: leave blank
3. If the GitHub repository is private, run the workflow within 48 hours after creating the policy to activate it.

### Publish a release

The workflow runs when a version tag is pushed. Update `version` in `package.json` and the root package version in `package-lock.json`, commit and push that change, then tag the commit with the same version prefixed by `v`. For example, for version `0.0.1`:

```bash
git tag v0.0.1
git push origin v0.0.1
```

The workflow installs dependencies, runs `npm test`, verifies the tag matches `package.json`, and publishes using `vsce --oidc`. If the version is already present in the Marketplace, increment it before creating the next tag.

## 📄 License

MIT © Node.js Snippets & AI Team
