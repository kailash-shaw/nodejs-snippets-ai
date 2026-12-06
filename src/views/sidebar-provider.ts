import * as vscode from "vscode";
import * as path from "node:path";
import { readFile } from "node:fs/promises";
import type { ComponentType } from "../generator/component-generator";

export class GeneratorTreeItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly description: string,
    public readonly componentTypeOrCommand: ComponentType | string,
    iconName: string,
    public readonly tooltipText: string,
    args?: any[]
  ) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.tooltip = tooltipText;
    this.description = description;
    this.iconPath = new vscode.ThemeIcon(iconName);
    const isDirectCommand = componentTypeOrCommand.includes(".");
    this.command = {
      command: isDirectCommand ? componentTypeOrCommand : "nodejs-snippets-ai.generateComponent",
      title: label,
      arguments: isDirectCommand ? (args ?? []) : [componentTypeOrCommand]
    };
    this.contextValue = "generatorItem";
  }
}

export class GeneratorsTreeProvider implements vscode.TreeDataProvider<GeneratorTreeItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<GeneratorTreeItem | undefined | null | void> =
    new vscode.EventEmitter<GeneratorTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<GeneratorTreeItem | undefined | null | void> =
    this._onDidChangeTreeData.event;

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: GeneratorTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(): GeneratorTreeItem[] {
    return [
      new GeneratorTreeItem(
        "Full CRUD Resource",
        "Controller + Model + Route + Middleware",
        "resource",
        "rocket",
        "Generate a complete end-to-end CRUD resource with auto-registration"
      ),
      new GeneratorTreeItem(
        "Controller Generator",
        "CRUD action methods & pagination",
        "controller",
        "symbol-method",
        "Generate an async Express CRUD controller"
      ),
      new GeneratorTreeItem(
        "Model Generator",
        "Mongoose, Prisma, TypeORM, Sequelize",
        "model",
        "database",
        "Generate a database schema/model"
      ),
      new GeneratorTreeItem(
        "Route Generator",
        "Express Router + Auto-Register",
        "route",
        "milestone",
        "Generate an Express router with auto-mount"
      ),
      new GeneratorTreeItem(
        "Middleware Generator",
        "Typed request handler + next()",
        "middleware",
        "shield",
        "Generate Express middleware with auto-mount"
      ),
      new GeneratorTreeItem(
        "Service Generator",
        "Business logic & CRUD service class",
        "service",
        "symbol-class",
        "Generate a service class for business logic"
      )
    ];
  }
}

export class ProjectActionTreeItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly description: string,
    commandId: string,
    iconName: string,
    tooltipText: string
  ) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.tooltip = tooltipText;
    this.description = description;
    this.iconPath = new vscode.ThemeIcon(iconName);
    this.command = {
      command: commandId,
      title: label
    };
    this.contextValue = "projectActionItem";
  }
}

export class ProjectActionsTreeProvider implements vscode.TreeDataProvider<ProjectActionTreeItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<ProjectActionTreeItem | undefined | null | void> =
    new vscode.EventEmitter<ProjectActionTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<ProjectActionTreeItem | undefined | null | void> =
    this._onDidChangeTreeData.event;

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: ProjectActionTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(): ProjectActionTreeItem[] {
    return [
      new ProjectActionTreeItem(
        "Generate Backend Starter",
        "MVC, Feature, or Layered architecture",
        "nodejs-snippets-ai.initialize",
        "server-process",
        "Create a production-ready Express backend starter"
      ),
      new ProjectActionTreeItem(
        "Add Protected CRUD Module",
        "Scaffold full module into existing project",
        "nodejs-snippets-ai.addModule",
        "add",
        "Add an API resource to your existing Express app"
      ),
      new ProjectActionTreeItem(
        "Generate JWT Auth",
        "Register, login, bcrypt & token middleware",
        "nodejs-snippets-ai.generateAuth",
        "key",
        "Generate complete JWT authentication routes and guards"
      ),
      new ProjectActionTreeItem(
        "Generate All Utilities (11-in-1)",
        "Redis, Multer, S3, Email, Logger, Error Handler, Swagger",
        "nodejs-snippets-ai.addAllUtilities",
        "package",
        "Generate all 11 production-ready backend utilities and helpers at once"
      ),
      new ProjectActionTreeItem(
        "Add Backend Utilities (Selective)",
        "Choose specific utilities to generate",
        "nodejs-snippets-ai.addUtilities",
        "tools",
        "Select and install specific backend utilities and helpers"
      ),
      new ProjectActionTreeItem(
        "Setup Swagger OpenAPI Docs",
        "Interactive /api-docs with swagger-ui-express",
        "nodejs-snippets-ai.setupSwagger",
        "book",
        "Configure Swagger OpenAPI 3.0 docs and mount /api-docs"
      )
    ];
  }
}

export type SnippetNode = SnippetCategoryItem | SnippetLeafItem;

export class SnippetCategoryItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly categoryId: string,
    iconName: string,
    public readonly children: SnippetNode[] = []
  ) {
    super(
      label,
      children.length > 0
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None
    );
    this.iconPath = new vscode.ThemeIcon(iconName);
    this.contextValue = "snippetCategory";
  }
}

export class SnippetLeafItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly prefixText: string,
    public readonly snippetBody: string[],
    public readonly desc: string,
    iconName = "symbol-snippet"
  ) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.description = Array.isArray(prefixText) ? prefixText[0] : prefixText;
    this.tooltip = `${desc}\n\nPrefix: ${this.description}\nClick to insert into editor`;
    this.iconPath = new vscode.ThemeIcon(iconName);
    this.command = {
      command: "nodejs-snippets-ai.insertSnippet",
      title: "Insert Snippet",
      arguments: [this.snippetBody, this.label]
    };
    this.contextValue = "snippetLeaf";
  }
}

export class SnippetsExplorerTreeProvider implements vscode.TreeDataProvider<SnippetNode> {
  private _onDidChangeTreeData: vscode.EventEmitter<SnippetNode | undefined | null | void> =
    new vscode.EventEmitter<SnippetNode | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<SnippetNode | undefined | null | void> =
    this._onDidChangeTreeData.event;

  private categories: SnippetCategoryItem[] = [];

  constructor(private readonly extensionContext: vscode.ExtensionContext) {
    this.loadSnippets();
  }

  refresh(): void {
    this.loadSnippets();
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: SnippetNode): vscode.TreeItem {
    return element;
  }

  getChildren(element?: SnippetNode): Thenable<SnippetNode[]> {
    if (!element) {
      return Promise.resolve(this.categories);
    }
    if (element instanceof SnippetCategoryItem) {
      return Promise.resolve(element.children);
    }
    return Promise.resolve([]);
  }

  private loadSnippets(): void {
    try {
      const extPath = this.extensionContext.extensionPath;

      // 1. ORM & ODM Relationships
      const ormChildren = [
        new SnippetCategoryItem("MongoDB (Mongoose ODM)", "cat-mongoose", "database", [
          new SnippetLeafItem("1-to-1 Referenced Relationship", "m-rel-1to1-ref", [
            "const ${1:User}Schema = new mongoose.Schema({",
            "  name: { type: String, required: true },",
            "  email: { type: String, required: true, unique: true },",
            "  profile: { type: mongoose.Schema.Types.ObjectId, ref: \"${2:Profile}\", unique: true }",
            "}, { timestamps: true });"
          ], "Mongoose 1-to-1 referenced relation with unique constraint"),
          new SnippetLeafItem("1-to-1 Embedded Subdocument", "m-rel-1to1-embed", [
            "const ${1:Address}Schema = new mongoose.Schema({",
            "  street: { type: String, required: true },",
            "  city: { type: String, required: true },",
            "  country: { type: String, required: true }",
            "}, { _id: false });",
            "",
            "const ${2:User}Schema = new mongoose.Schema({",
            "  name: { type: String, required: true },",
            "  address: { type: ${1:Address}Schema, required: true }",
            "}, { timestamps: true });"
          ], "Mongoose 1-to-1 embedded subdocument"),
          new SnippetLeafItem("1-to-Many Child Referencing", "m-rel-1tomany-child", [
            "const ${1:User}Schema = new mongoose.Schema({",
            "  name: { type: String, required: true },",
            "  ${2:posts}: [{ type: mongoose.Schema.Types.ObjectId, ref: \"${3:Post}\" }]",
            "}, { timestamps: true });"
          ], "Mongoose 1-to-Many child referencing in parent document"),
          new SnippetLeafItem("1-to-Many Parent Referencing", "m-rel-1tomany-parent", [
            "const ${1:Post}Schema = new mongoose.Schema({",
            "  title: { type: String, required: true },",
            "  ${2:authorId}: { type: mongoose.Schema.Types.ObjectId, ref: \"${3:User}\", required: true, index: true }",
            "}, { timestamps: true });"
          ], "Mongoose 1-to-Many parent referencing on child (unbounded)"),
          new SnippetLeafItem("1-to-Many Embedded Array", "m-rel-1tomany-embed", [
            "const ${1:Comment}Schema = new mongoose.Schema({ author: String, text: String, date: { type: Date, default: Date.now } });",
            "const ${2:Post}Schema = new mongoose.Schema({ title: String, comments: [${1:Comment}Schema] });"
          ], "Mongoose 1-to-Many embedded subdocument array"),
          new SnippetLeafItem("Many-to-Many Relationship", "m-rel-manytomany", [
            "// User has many Roles & Role has many Users",
            "const UserSchema = new mongoose.Schema({ roles: [{ type: mongoose.Schema.Types.ObjectId, ref: \"Role\" }] });",
            "const RoleSchema = new mongoose.Schema({ users: [{ type: mongoose.Schema.Types.ObjectId, ref: \"User\" }] });"
          ], "Mongoose Many-to-Many bidirectional relationship"),
          new SnippetLeafItem("Virtual Populate", "m-virtual-populate", [
            "${1:User}Schema.virtual(\"${2:posts}\", {",
            "  ref: \"${3:Post}\",",
            "  localField: \"_id\",",
            "  foreignField: \"${4:authorId}\"",
            "});"
          ], "Mongoose virtual populate without storing array of IDs"),
          new SnippetLeafItem("Polymorphic Discriminator", "m-polymorphic-discriminator", [
            "const BaseItem = mongoose.model(\"Item\", BaseSchema);",
            "const Book = BaseItem.discriminator(\"Book\", new mongoose.Schema({ author: String, pages: Number }));",
            "const Electronics = BaseItem.discriminator(\"Electronics\", new mongoose.Schema({ brand: String }));"
          ], "Mongoose polymorphic inheritance with discriminatorKey"),
          new SnippetLeafItem("ACID Transaction Session", "m-transaction", [
            "const session = await mongoose.startSession();",
            "session.startTransaction();",
            "try {",
            "  await ${1:Model}.create([data], { session });",
            "  await session.commitTransaction();",
            "} catch (err) {",
            "  await session.abortTransaction();",
            "  throw err;",
            "} finally { session.endSession(); }"
          ], "Mongoose multi-document ACID transaction"),
          new SnippetLeafItem("Deep Query Populate", "m-populate-query", [
            "const result = await ${1:PostModel}.find({ status: \"active\" })",
            "  .populate({ path: \"author\", select: \"name email\" })",
            "  .populate({ path: \"comments\", options: { limit: 10 } });"
          ], "Mongoose nested populate with field projections")
        ]),
        new SnippetCategoryItem("Prisma ORM", "cat-prisma", "layers", [
          new SnippetLeafItem("1-to-1 Relationship", "prisma-rel-1to1", [
            "model User { id String @id @default(uuid()) profile Profile? }",
            "model Profile { id String @id @default(uuid()) userId String @unique user User @relation(fields: [userId], references: [id], onDelete: Cascade) }"
          ], "Prisma 1:1 relation with unique foreign key"),
          new SnippetLeafItem("1-to-Many Relationship", "prisma-rel-1tomany", [
            "model User { id String @id @default(uuid()) posts Post[] }",
            "model Post { id String @id @default(uuid()) authorId String author User @relation(fields: [authorId], references: [id], onDelete: Cascade) }"
          ], "Prisma 1:N relation with cascade delete"),
          new SnippetLeafItem("Implicit Many-to-Many", "prisma-rel-manytomany-implicit", [
            "model Post { id String @id @default(uuid()) categories Category[] }",
            "model Category { id String @id @default(uuid()) posts Post[] }"
          ], "Prisma implicit relation table"),
          new SnippetLeafItem("Explicit Join Table", "prisma-rel-manytomany-explicit", [
            "model PostOnCategory { postId String categoryId String post Post @relation(fields: [postId], references: [id]) category Category @relation(fields: [categoryId], references: [id]) @@id([postId, categoryId]) }"
          ], "Prisma explicit join model with metadata"),
          new SnippetLeafItem("Self-Referencing Tree", "prisma-rel-self", [
            "model Employee { id String @id @default(uuid()) managerId String? manager Employee? @relation(\"Management\", fields: [managerId], references: [id]) subordinates Employee[] @relation(\"Management\") }"
          ], "Prisma recursive self-referencing relationship")
        ]),
        new SnippetCategoryItem("TypeORM", "cat-typeorm", "symbol-structure", [
          new SnippetLeafItem("1-to-1 Relationship", "typeorm-rel-1to1", [
            "@OneToOne(() => Profile, profile => profile.user, { cascade: true })",
            "@JoinColumn()",
            "profile!: Profile;"
          ], "TypeORM @OneToOne with @JoinColumn"),
          new SnippetLeafItem("1-to-Many / Many-to-One", "typeorm-rel-1tomany", [
            "@OneToMany(() => Post, post => post.user)",
            "posts!: Post[];",
            "",
            "@ManyToOne(() => User, user => user.posts, { onDelete: \"CASCADE\" })",
            "@JoinColumn({ name: \"userId\" })",
            "user!: User;"
          ], "TypeORM @OneToMany and @ManyToOne mapping"),
          new SnippetLeafItem("Many-to-Many Relationship", "typeorm-rel-manytomany", [
            "@ManyToMany(() => Tag, tag => tag.posts, { cascade: true })",
            "@JoinTable({ name: \"post_tags\" })",
            "tags!: Tag[];"
          ], "TypeORM @ManyToMany with @JoinTable")
        ]),
        new SnippetCategoryItem("Sequelize ORM", "cat-sequelize", "database", [
          new SnippetLeafItem("1-to-1 Association", "sequelize-rel-1to1", [
            "User.hasOne(Profile, { foreignKey: \"userId\", as: \"profile\", onDelete: \"CASCADE\" });",
            "Profile.belongsTo(User, { foreignKey: \"userId\", as: \"user\" });"
          ], "Sequelize hasOne and belongsTo"),
          new SnippetLeafItem("1-to-Many Association", "sequelize-rel-1tomany", [
            "User.hasMany(Post, { foreignKey: \"authorId\", as: \"posts\", onDelete: \"CASCADE\" });",
            "Post.belongsTo(User, { foreignKey: \"authorId\", as: \"author\" });"
          ], "Sequelize hasMany and belongsTo"),
          new SnippetLeafItem("Many-to-Many Association", "sequelize-rel-manytomany", [
            "User.belongsToMany(Role, { through: \"UserRoles\", foreignKey: \"userId\", otherKey: \"roleId\", as: \"roles\" });",
            "Role.belongsToMany(User, { through: \"UserRoles\", foreignKey: \"roleId\", otherKey: \"userId\", as: \"users\" });"
          ], "Sequelize belongsToMany with through table")
        ])
      ];

      // 2. Redis Utilities
      const redisChildren = [
        new SnippetLeafItem("Redis Client Connection", "nd-redis-connect", [
          "const Redis = require(\"ioredis\");",
          "const redis = new Redis(process.env.REDIS_URL || \"redis://127.0.0.1:6379\", {",
          "  lazyConnect: true,",
          "  maxRetriesPerRequest: 3,",
          "  retryStrategy: (times) => Math.min(times * 100, 3000)",
          "});",
          "module.exports = { redis };"
        ], "ioredis client setup with reconnection strategy"),
        new SnippetLeafItem("Redis Idempotency Middleware", "nd-redis-idempotency", [
          "// Atomic lock SET NX EX preventing duplicate POST/PUT requests",
          "const acquired = await redis.set(`idempotency:${key}`, JSON.stringify({ state: \"in-progress\" }), \"EX\", 86400, \"NX\");"
        ], "Express idempotency middleware using Redis SET NX EX"),
        new SnippetLeafItem("Redis Sliding-Window Rate Limiter", "nd-redis-ratelimit", [
          "// Atomic sliding window using Redis ZSET",
          "const multi = redis.multi();",
          "multi.zremrangebyscore(key, 0, windowStart);",
          "multi.zadd(key, now, `${now}-${Math.random()}`);",
          "multi.zcard(key);",
          "multi.expire(key, windowSeconds);",
          "const results = await multi.exec();"
        ], "Sliding-window rate limiter with X-RateLimit headers and 429 response"),
        new SnippetLeafItem("Redis Cache-Aside Helper", "nd-redis-cache", [
          "async function getOrSet(key, ttlSeconds, fetcherFn) {",
          "  const cached = await redis.get(key);",
          "  if (cached) return JSON.parse(cached);",
          "  const fresh = await fetcherFn();",
          "  if (fresh) await redis.set(key, JSON.stringify(fresh), \"EX\", ttlSeconds);",
          "  return fresh;",
          "}"
        ], "Cache-aside getOrSet wrapper and non-blocking SCAN pattern invalidation"),
        new SnippetLeafItem("Redis Pub/Sub Helper", "nd-redis-pubsub", [
          "await redis.publish(channel, JSON.stringify(message));"
        ], "Redis Pub/Sub publisher and subscriber helper")
      ];

      // 3. File Uploads
      const uploadChildren = [
        new SnippetLeafItem("Multer Disk Storage", "nd-upload-disk", [
          "const multer = require(\"multer\");",
          "const storage = multer.diskStorage({",
          "  destination: (req, file, cb) => cb(null, \"uploads/\"),",
          "  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`)",
          "});",
          "const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });"
        ], "Multer disk storage with UUID/timestamp and size limits"),
        new SnippetLeafItem("Multer Memory Storage", "nd-upload-memory", [
          "const multer = require(\"multer\");",
          "const uploadMemory = multer({ storage: multer.memoryStorage() });"
        ], "Multer memory storage (buffer in req.file.buffer)"),
        new SnippetLeafItem("Single File Upload Route", "nd-upload-single", [
          "router.post(\"/upload\", upload.single(\"file\"), (req, res) => {",
          "  if (!req.file) return res.status(400).json({ error: \"No file uploaded.\" });",
          "  res.status(201).json({ success: true, file: req.file });",
          "});"
        ], "Express single file upload route handler"),
        new SnippetLeafItem("Multiple Files Upload Route", "nd-upload-multi", [
          "router.post(\"/upload-multiple\", upload.array(\"files\", 5), (req, res) => {",
          "  res.status(201).json({ success: true, count: req.files.length, files: req.files });",
          "});"
        ], "Express multiple file upload route handler"),
        new SnippetLeafItem("AWS S3 v3 Upload", "nd-upload-s3", [
          "const { S3Client, PutObjectCommand } = require(\"@aws-sdk/client-s3\");",
          "await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: fileBuffer, ContentType: mime }));"
        ], "AWS SDK v3 S3 file upload using PutObjectCommand"),
        new SnippetLeafItem("Cloudinary Stream Upload", "nd-upload-cloudinary", [
          "const stream = cloudinary.uploader.upload_stream({ folder: \"uploads\" }, (err, res) => { ... });"
        ], "Cloudinary buffer upload_stream helper")
      ];

      // 4. Pagination & Queries
      const paginationChildren = [
        new SnippetLeafItem("Full Pagination Metadata Helper", "nd-page-full", [
          "function getPaginationMetadata(total, page = 1, limit = 20) {",
          "  const totalPages = Math.ceil(total / limit) || 1;",
          "  const hasPrevPage = page > 1;",
          "  const hasNextPage = page < totalPages;",
          "  const prevPage = hasPrevPage ? page - 1 : null;",
          "  const nextPage = hasNextPage ? page + 1 : null;",
          "  const skip = (page - 1) * limit;",
          "  const hasMore = skip + limit < total;",
          "  const startIndex = total === 0 ? 0 : skip + 1;",
          "  const endIndex = Math.min(skip + limit, total);",
          "  return { page, limit, total, totalPages, hasPrevPage, hasNextPage, prevPage, nextPage, hasMore, startIndex, endIndex };",
          "}"
        ], "Rich pagination metadata calculation with page, limit, prevPage, nextPage, hasMore"),
        new SnippetLeafItem("Fast Array Slice Pagination Helper", "nd-page-list", [
          "function paginateList(items, page = 1, limit = 20) {",
          "  const total = items.length;",
          "  const totalPages = Math.ceil(total / limit) || 1;",
          "  const skip = (page - 1) * limit;",
          "  const data = items.slice(skip, skip + limit);",
          "  return { data, pagination: { page, limit, total, totalPages, hasMore: skip + data.length < total } };",
          "}"
        ], "In-memory list slice pagination helper")
      ];

      // 5. Express Boilerplate
      const boilerplateChildren = [
        new SnippetLeafItem("CRUD Async Controller", "nd-ctl-crud", [
          "async function list(req, res, next) { try { ... } catch (err) { next(err); } }"
        ], "Express CRUD Controller with async handlers and pagination"),
        new SnippetLeafItem("Flat Async Controller", "nd-ctl-flat", [
          "async function get(req, res, next) { ... }"
        ], "Express flat action controller"),
        new SnippetLeafItem("CRUD Express Router", "nd-route-crud", [
          "const router = express.Router();",
          "router.get(\"/\", controller.list);",
          "router.post(\"/\", controller.create);"
        ], "Express Router bound to CRUD controller actions"),
        new SnippetLeafItem("Express Middleware Factory", "nd-mw", [
          "function customMiddleware(options = {}) { return (req, res, next) => { next(); }; }"
        ], "Express typed middleware wrapper"),
        new SnippetLeafItem("Swagger OpenAPI Setup", "nd-swagger-setup", [
          "function setupSwagger(app) { app.use(\"/api-docs\", swaggerUi.serve, swaggerUi.setup(swaggerSpec)); }"
        ], "Express OpenAPI 3.0 configuration helper")
      ];

      // 6. Email & Full Auth Flow
      const authChildren = [
        new SnippetLeafItem("Notification Email Sender", "nd-email-notify", [
          "await sendNotificationEmail({ to, subject, title, message, actionUrl, actionText });"
        ], "Send branded HTML notification email using Nodemailer"),
        new SnippetLeafItem("Signup Verification Email", "nd-email-verify", [
          "await sendSignupVerificationEmail(email, verificationToken);"
        ], "Send confirmation email with verification token and link"),
        new SnippetLeafItem("Password Reset Email", "nd-email-reset", [
          "await sendPasswordResetEmail(email, resetToken);"
        ], "Send password reset email with 1-hour expiry token"),
        new SnippetLeafItem("Full Auth Flow Controller", "nd-auth-full", [
          "module.exports = { register, verifyEmail, resendVerification, login, forgotPassword, resetPassword };"
        ], "Complete Auth Controller with verification, forgot & reset password")
      ];

      this.categories = [
        new SnippetCategoryItem("🔗 ORM & ODM Relationships", "cat-orm-odm", "references", ormChildren),
        new SnippetCategoryItem("📑 Pagination & Queries", "cat-pagination", "list-ordered", paginationChildren),
        new SnippetCategoryItem("⚡ Redis Utilities", "cat-redis", "zap", redisChildren),
        new SnippetCategoryItem("📁 File Upload", "cat-upload", "cloud-upload", uploadChildren),
        new SnippetCategoryItem("📧 Email & Full Auth", "cat-auth-email", "mail", authChildren),
        new SnippetCategoryItem("🛠️ Express Boilerplate", "cat-express", "file-code", boilerplateChildren)
      ];
    } catch (err) {
      console.error("Error loading snippets for explorer:", err);
    }
  }
}

/**
 * Inserts snippet into active editor or creates a new document.
 */
export async function insertSnippetCommand(body: string[] | string, title?: string): Promise<void> {
  const content = Array.isArray(body) ? body.join("\n") : body;
  let editor = vscode.window.activeTextEditor;

  if (!editor) {
    const doc = await vscode.workspace.openTextDocument({
      language: "typescript",
      content: ""
    });
    editor = await vscode.window.showTextDocument(doc);
  }

  await editor.insertSnippet(new vscode.SnippetString(content));
  if (title) {
    void vscode.window.setStatusBarMessage(`✔ Inserted snippet: ${title}`, 3000);
  }
}
