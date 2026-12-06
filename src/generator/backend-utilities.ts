import type { ProjectLanguage } from "./full-project";
import { generateSwaggerConfig } from "./component-generator";

export type BackendUtility =
  | "redis"
  | "email"
  | "upload"
  | "logger"
  | "slow-query"
  | "error-handler"
  | "redis-idempotency"
  | "redis-rate-limiter"
  | "redis-cache"
  | "upload-s3"
  | "swagger";

export const ALL_BACKEND_UTILITIES: BackendUtility[] = [
  "swagger",
  "redis",
  "redis-idempotency",
  "redis-rate-limiter",
  "redis-cache",
  "upload",
  "upload-s3",
  "email",
  "logger",
  "slow-query",
  "error-handler"
];

export type UtilityModuleSystem = "commonjs" | "esm";

export interface GeneratedUtilities {
  files: Map<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

export function buildBackendUtilityFiles(
  utilities: BackendUtility[],
  language: ProjectLanguage,
  moduleSystem: UtilityModuleSystem
): GeneratedUtilities {
  const extension = language === "typescript" ? "ts" : "js";
  const esm = language === "typescript" || moduleSystem === "esm";
  const files = new Map<string, string>();
  const dependencies: Record<string, string> = {};
  const devDependencies: Record<string, string> = {};
  const selected = new Set(utilities);

  const needsRedis =
    selected.has("redis") ||
    selected.has("redis-idempotency") ||
    selected.has("redis-rate-limiter") ||
    selected.has("redis-cache");

  if (needsRedis) {
    files.set(`src/config/redis.${extension}`, redisFile(esm));
    dependencies.ioredis = "^5.6.1";
  }
  if (selected.has("redis-idempotency")) {
    files.set(`src/middleware/idempotency.${extension}`, idempotencyFile(esm, extension));
  }
  if (selected.has("redis-rate-limiter")) {
    files.set(`src/middleware/rate-limiter.${extension}`, rateLimiterFile(esm, extension));
  }
  if (selected.has("redis-cache")) {
    files.set(`src/utils/cache.${extension}`, cacheFile(esm, extension));
  }
  if (selected.has("upload-s3")) {
    files.set(`src/utils/s3-upload.${extension}`, s3UploadFile(esm));
    dependencies["@aws-sdk/client-s3"] = "^3.758.0";
  }
  if (selected.has("email")) {
    files.set(`src/services/email.service.${extension}`, emailFile(esm));
    dependencies.nodemailer = "^7.0.3";
    if (language === "typescript") devDependencies["@types/nodemailer"] = "^6.4.17";
  }
  if (selected.has("upload")) {
    files.set(`src/middleware/upload.${extension}`, uploadFile(esm));
    dependencies.multer = "^2.0.2";
    if (language === "typescript") devDependencies["@types/multer"] = "^2.0.0";
  }
  if (selected.has("logger") || selected.has("slow-query")) {
    files.set(`src/config/logger.${extension}`, loggerFile(esm));
    dependencies.pino = "^9.6.0";
    dependencies["pino-http"] = "^10.4.0";
  }
  if (selected.has("slow-query")) {
    files.set(`src/utils/slow-query.${extension}`, slowQueryFile(esm, extension));
  }
  if (selected.has("error-handler")) {
    files.set(
      `src/middleware/Node-error-handler.${extension}`,
      errorHandlerFile(esm, selected.has("logger") || selected.has("slow-query"))
    );
  }
  if (selected.has("swagger")) {
    files.set(`src/config/swagger.${extension}`, generateSwaggerConfig(language, moduleSystem));
    dependencies["swagger-ui-express"] = "^5.0.1";
    dependencies["swagger-jsdoc"] = "^6.2.8";
    if (language === "typescript") {
      devDependencies["@types/swagger-ui-express"] = "^4.1.8";
      devDependencies["@types/swagger-jsdoc"] = "^6.0.4";
    }
  }

  return { files, dependencies, devDependencies };
}

function redisFile(esm: boolean): string {
  return esm
    ? `import Redis from "ioredis";

const redis = new Redis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
  lazyConnect: true,
  maxRetriesPerRequest: 3
});

redis.on("error", (error) => console.error("Redis connection error.", error));

async function connectRedis() {
  if (redis.status === "wait") await redis.connect();
  else if (redis.status !== "ready") throw new Error(\`Redis is not ready (status: \${redis.status}).\`);
}

async function closeRedis() {
  if (redis.status !== "end") await redis.quit();
}

export { redis, connectRedis, closeRedis };
`
    : `const Redis = require("ioredis");

const redis = new Redis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
  lazyConnect: true,
  maxRetriesPerRequest: 3
});

redis.on("error", (error) => console.error("Redis connection error.", error));

async function connectRedis() {
  if (redis.status === "wait") await redis.connect();
  else if (redis.status !== "ready") throw new Error(\`Redis is not ready (status: \${redis.status}).\`);
}

async function closeRedis() {
  if (redis.status !== "end") await redis.quit();
}

module.exports = { redis, connectRedis, closeRedis };
`;
}

function emailFile(esm: boolean): string {
  return esm
    ? `import nodemailer from "nodemailer";
import type { SendMailOptions, Transporter } from "nodemailer";

export interface NotificationEmailOptions {
  to: string;
  subject: string;
  title: string;
  message: string;
  actionUrl?: string;
  actionText?: string;
  footerNote?: string;
}

export interface VerificationEmailOptions {
  to: string;
  verificationToken: string;
  verifyUrl?: string;
  appName?: string;
}

export interface PasswordResetEmailOptions {
  to: string;
  resetToken: string;
  resetUrl?: string;
  appName?: string;
}

function createTransport(): Transporter {
  const host = process.env.SMTP_HOST;
  if (!host) throw new Error("SMTP_HOST is required to send email.");
  const port = Number(process.env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("SMTP_PORT must be a valid port.");
  return nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || "" }
      : undefined
  });
}

function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderHtmlLayout(title: string, contentHtml: string, actionButtonHtml = "", footerNote = ""): string {
  return \`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>\${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f6f8; margin: 0; padding: 24px; color: #2d3748; }
    .card { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.04); }
    .header { background: #2b6cb0; padding: 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 22px; font-weight: 600; }
    .body { padding: 32px 24px; font-size: 15px; line-height: 1.6; }
    .btn-container { text-align: center; margin: 28px 0; }
    .btn { display: inline-block; background: #3182ce; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 15px; }
    .token-box { background: #edf2f7; border: 1px dashed #cbd5e0; padding: 12px; font-family: monospace; font-size: 16px; text-align: center; letter-spacing: 2px; border-radius: 6px; margin: 20px 0; }
    .footer { background: #f7fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; text-align: center; font-size: 12px; color: #718096; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h1>\${title}</h1>
    </div>
    <div class="body">
      \${contentHtml}
      \${actionButtonHtml}
    </div>
    <div class="footer">
      <p>\${footerNote || "This is an automated notification. Please do not reply directly to this email."}</p>
    </div>
  </div>
</body>
</html>\`;
}

async function sendEmail(options: SendMailOptions) {
  const from = process.env.EMAIL_FROM;
  if (!from) throw new Error("EMAIL_FROM is required to send email.");
  return createTransport().sendMail({ ...options, from });
}

async function sendNotificationEmail(options: NotificationEmailOptions) {
  const actionButton = options.actionUrl
    ? \`<div class="btn-container"><a href="\${options.actionUrl}" class="btn" target="_blank">\${escapeHtml(options.actionText || "View Details")}</a></div>\`
    : "";
  const content = \`<p>\${escapeHtml(options.message).replace(/\\n/g, "<br>")}</p>\`;
  const html = renderHtmlLayout(escapeHtml(options.title), content, actionButton, options.footerNote ? escapeHtml(options.footerNote) : "");

  return sendEmail({
    to: options.to,
    subject: options.subject,
    text: options.message + (options.actionUrl ? \`\\n\\nLink: \${options.actionUrl}\` : ""),
    html
  });
}

async function sendVerificationEmail(options: VerificationEmailOptions) {
  const appName = options.appName || process.env.APP_NAME || "Our App";
  const verifyLink = options.verifyUrl || \`\${process.env.APP_URL || "http://localhost:3000"}/api/auth/verify-email?token=\${options.verificationToken}\`;
  const title = \`Confirm Your Email - \${appName}\`;
  const content = \`<p>Welcome to <strong>\${appName}</strong>! Please confirm your email address by clicking the button below or using your verification token:</p>
  <div class="token-box">\${options.verificationToken}</div>\`;
  const actionButton = \`<div class="btn-container"><a href="\${verifyLink}" class="btn" target="_blank">Verify Email Address</a></div>\`;
  const html = renderHtmlLayout(title, content, actionButton, "If you did not sign up for this account, you can safely ignore this email.");

  return sendEmail({
    to: options.to,
    subject: title,
    text: \`Welcome to \${appName}! Please verify your email with this token: \${options.verificationToken} or visit: \${verifyLink}\`,
    html
  });
}

async function sendPasswordResetEmail(options: PasswordResetEmailOptions) {
  const appName = options.appName || process.env.APP_NAME || "Our App";
  const resetLink = options.resetUrl || \`\${process.env.APP_URL || "http://localhost:3000"}/api/auth/reset-password?token=\${options.resetToken}\`;
  const title = \`Password Reset Request - \${appName}\`;
  const content = \`<p>We received a request to reset your password for <strong>\${appName}</strong>. Click the button below to choose a new password. This link will expire in 1 hour.</p>
  <div class="token-box">\${options.resetToken}</div>\`;
  const actionButton = \`<div class="btn-container"><a href="\${resetLink}" class="btn" target="_blank">Reset Password</a></div>\`;
  const html = renderHtmlLayout(title, content, actionButton, "If you did not request a password reset, no action is needed. Your account remains secure.");

  return sendEmail({
    to: options.to,
    subject: title,
    text: \`Reset your password for \${appName} using this token: \${options.resetToken} or visit: \${resetLink} (expires in 1 hour).\`,
    html
  });
}

export {
  sendEmail,
  sendNotificationEmail,
  sendVerificationEmail,
  sendPasswordResetEmail
};
`
    : `const nodemailer = require("nodemailer");

function createTransport() {
  const host = process.env.SMTP_HOST;
  if (!host) throw new Error("SMTP_HOST is required to send email.");
  const port = Number(process.env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("SMTP_PORT must be a valid port.");
  return nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || "" }
      : undefined
  });
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderHtmlLayout(title, contentHtml, actionButtonHtml = "", footerNote = "") {
  return \`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>\${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f6f8; margin: 0; padding: 24px; color: #2d3748; }
    .card { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.04); }
    .header { background: #2b6cb0; padding: 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 22px; font-weight: 600; }
    .body { padding: 32px 24px; font-size: 15px; line-height: 1.6; }
    .btn-container { text-align: center; margin: 28px 0; }
    .btn { display: inline-block; background: #3182ce; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 15px; }
    .token-box { background: #edf2f7; border: 1px dashed #cbd5e0; padding: 12px; font-family: monospace; font-size: 16px; text-align: center; letter-spacing: 2px; border-radius: 6px; margin: 20px 0; }
    .footer { background: #f7fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; text-align: center; font-size: 12px; color: #718096; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h1>\${title}</h1>
    </div>
    <div class="body">
      \${contentHtml}
      \${actionButtonHtml}
    </div>
    <div class="footer">
      <p>\${footerNote || "This is an automated notification. Please do not reply directly to this email."}</p>
    </div>
  </div>
</body>
</html>\`;
}

async function sendEmail(options) {
  const from = process.env.EMAIL_FROM;
  if (!from) throw new Error("EMAIL_FROM is required to send email.");
  return createTransport().sendMail({ ...options, from });
}

async function sendNotificationEmail(options) {
  const actionButton = options.actionUrl
    ? \`<div class="btn-container"><a href="\${options.actionUrl}" class="btn" target="_blank">\${escapeHtml(options.actionText || "View Details")}</a></div>\`
    : "";
  const content = \`<p>\${escapeHtml(options.message).replace(/\\n/g, "<br>")}</p>\`;
  const html = renderHtmlLayout(escapeHtml(options.title), content, actionButton, options.footerNote ? escapeHtml(options.footerNote) : "");

  return sendEmail({
    to: options.to,
    subject: options.subject,
    text: options.message + (options.actionUrl ? \`\\n\\nLink: \${options.actionUrl}\` : ""),
    html
  });
}

async function sendVerificationEmail(options) {
  const appName = options.appName || process.env.APP_NAME || "Our App";
  const verifyLink = options.verifyUrl || \`\${process.env.APP_URL || "http://localhost:3000"}/api/auth/verify-email?token=\${options.verificationToken}\`;
  const title = \`Confirm Your Email - \${appName}\`;
  const content = \`<p>Welcome to <strong>\${appName}</strong>! Please confirm your email address by clicking the button below or using your verification token:</p>
  <div class="token-box">\${options.verificationToken}</div>\`;
  const actionButton = \`<div class="btn-container"><a href="\${verifyLink}" class="btn" target="_blank">Verify Email Address</a></div>\`;
  const html = renderHtmlLayout(title, content, actionButton, "If you did not sign up for this account, you can safely ignore this email.");

  return sendEmail({
    to: options.to,
    subject: title,
    text: \`Welcome to \${appName}! Please verify your email with this token: \${options.verificationToken} or visit: \${verifyLink}\`,
    html
  });
}

async function sendPasswordResetEmail(options) {
  const appName = options.appName || process.env.APP_NAME || "Our App";
  const resetLink = options.resetUrl || \`\${process.env.APP_URL || "http://localhost:3000"}/api/auth/reset-password?token=\${options.resetToken}\`;
  const title = \`Password Reset Request - \${appName}\`;
  const content = \`<p>We received a request to reset your password for <strong>\${appName}</strong>. Click the button below to choose a new password. This link will expire in 1 hour.</p>
  <div class="token-box">\${options.resetToken}</div>\`;
  const actionButton = \`<div class="btn-container"><a href="\${resetLink}" class="btn" target="_blank">Reset Password</a></div>\`;
  const html = renderHtmlLayout(title, content, actionButton, "If you did not request a password reset, no action is needed. Your account remains secure.");

  return sendEmail({
    to: options.to,
    subject: title,
    text: \`Reset your password for \${appName} using this token: \${options.resetToken} or visit: \${resetLink} (expires in 1 hour).\`,
    html
  });
}

module.exports = {
  sendEmail,
  sendNotificationEmail,
  sendVerificationEmail,
  sendPasswordResetEmail
};
`;
}

function uploadFile(esm: boolean): string {
  return esm
    ? `import multer from "multer";
import { mkdir } from "node:fs";
import { randomUUID } from "node:crypto";
import * as path from "node:path";

const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || "uploads");
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

const storage = multer.diskStorage({
  destination(_req, _file, callback) {
    mkdir(uploadDirectory, { recursive: true }, (error) => callback(error, uploadDirectory));
  },
  filename(_req, file, callback) {
    const extension = file.mimetype === "image/jpeg" ? ".jpg"
      : file.mimetype === "image/png" ? ".png"
        : file.mimetype === "image/webp" ? ".webp" : ".pdf";
    callback(null, randomUUID() + extension);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      callback(new Error("Only JPEG, PNG, WebP, and PDF uploads are allowed."));
      return;
    }
    callback(null, true);
  }
});

export { upload };
`
    : `const multer = require("multer");
const { mkdir } = require("node:fs");
const { randomUUID } = require("node:crypto");
const path = require("node:path");

const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || "uploads");
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

const storage = multer.diskStorage({
  destination(_req, _file, callback) {
    mkdir(uploadDirectory, { recursive: true }, (error) => callback(error, uploadDirectory));
  },
  filename(_req, file, callback) {
    const extension = file.mimetype === "image/jpeg" ? ".jpg"
      : file.mimetype === "image/png" ? ".png"
        : file.mimetype === "image/webp" ? ".webp" : ".pdf";
    callback(null, randomUUID() + extension);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      callback(new Error("Only JPEG, PNG, WebP, and PDF uploads are allowed."));
      return;
    }
    callback(null, true);
  }
});

module.exports = { upload };
`;
}

function loggerFile(esm: boolean): string {
  return esm
    ? `import pino from "pino";
import pinoHttp from "pino-http";

const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: ["req.headers.authorization", "req.headers.cookie", "*.password", "*.token"]
});
const httpLogger = pinoHttp({ logger });

export { logger, httpLogger };
`
    : `const pino = require("pino");
const pinoHttp = require("pino-http");

const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: ["req.headers.authorization", "req.headers.cookie", "*.password", "*.token"]
});
const httpLogger = pinoHttp({ logger });

module.exports = { logger, httpLogger };
`;
}

function slowQueryFile(esm: boolean, extension: string): string {
  const loggerImport = esm ? "../config/logger.js" : "../config/logger";
  return esm
    ? `import { performance } from "node:perf_hooks";
import { logger } from "${loggerImport}";

async function logSlowQuery<T>(
  operationName: string,
  operation: () => Promise<T>,
  thresholdMs = Number(process.env.SLOW_QUERY_THRESHOLD_MS || 1000)
): Promise<T> {
  if (!Number.isFinite(thresholdMs) || thresholdMs <= 0) {
    throw new Error("SLOW_QUERY_THRESHOLD_MS must be a positive number.");
  }
  const startedAt = performance.now();
  try {
    return await operation();
  } finally {
    const durationMs = Math.round(performance.now() - startedAt);
    if (durationMs >= thresholdMs) {
      logger.warn({ operationName, durationMs }, "Slow database operation");
    }
  }
}

export { logSlowQuery };
`
    : `const { performance } = require("node:perf_hooks");
const { logger } = require("${loggerImport}");

async function logSlowQuery(operationName, operation, thresholdMs = Number(process.env.SLOW_QUERY_THRESHOLD_MS || 1000)) {
  if (!Number.isFinite(thresholdMs) || thresholdMs <= 0) {
    throw new Error("SLOW_QUERY_THRESHOLD_MS must be a positive number.");
  }
  const startedAt = performance.now();
  try {
    return await operation();
  } finally {
    const durationMs = Math.round(performance.now() - startedAt);
    if (durationMs >= thresholdMs) {
      logger.warn({ operationName, durationMs }, "Slow database operation");
    }
  }
}

module.exports = { logSlowQuery };
`;
}

function errorHandlerFile(esm: boolean, useLogger: boolean): string {
  const esmLoggerImport = useLogger ? 'import { logger } from "../config/logger.js";\n' : "";
  const commonJsLoggerImport = useLogger ? 'const { logger } = require("../config/logger");\n' : "";
  const errorLog = useLogger
    ? 'logger.error({ err: error }, "Unhandled request error.");'
    : 'console.error("Unhandled request error.", error);';
  return esm
    ? `${esmLoggerImport}import type { NextFunction, Request, Response } from "express";

interface HttpError extends Error {
  statusCode?: number;
}

class AppError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
  }
}

function nodeForgeErrorHandler(error: HttpError, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(error);
    return;
  }
  const candidate = Number(error.statusCode);
  const statusCode = Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : 500;
  if (statusCode >= 500) ${errorLog}
  res.status(statusCode).json({
    error: statusCode >= 500 ? "Internal server error" : error.message
  });
}

export { AppError, nodeForgeErrorHandler };
`
    : `${commonJsLoggerImport}class AppError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
  }
}

function nodeForgeErrorHandler(error, _req, res, next) {
  if (res.headersSent) {
    next(error);
    return;
  }
  const candidate = Number(error.statusCode);
  const statusCode = Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : 500;
  if (statusCode >= 500) ${errorLog}
  res.status(statusCode).json({
    error: statusCode >= 500 ? "Internal server error" : error.message
  });
}

module.exports = { AppError, nodeForgeErrorHandler };
`;
}

function idempotencyFile(esm: boolean, extension: string): string {
  const ext = esm && extension === "js" ? ".js" : "";
  return esm
    ? `import type { Request, Response, NextFunction } from "express";
import { redis } from "../config/redis${ext}";

export interface IdempotencyOptions {
  ttlSeconds?: number;
  headerName?: string;
  required?: boolean;
}

/**
 * Redis-based API Idempotency Middleware.
 * Prevents duplicate POST/PUT requests using an Idempotency-Key.
 */
export function idempotency(options: IdempotencyOptions = {}) {
  const ttl = options.ttlSeconds || 86400; // 24 hours
  const header = (options.headerName || "idempotency-key").toLowerCase();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Only apply to mutating HTTP methods
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
      return next();
    }

    const rawKey = req.headers[header];
    if (!rawKey || typeof rawKey !== "string" || rawKey.trim() === "") {
      if (options.required) {
        res.status(400).json({ error: \`\${header} header is required for this endpoint.\` });
        return;
      }
      return next();
    }

    const key = rawKey.trim();
    if (!/^[a-zA-Z0-9_\\-.:]{1,128}$/.test(key)) {
      res.status(400).json({ error: \`\${header} must contain only safe alphanumeric/hyphen characters (1-128 chars).\` });
      return;
    }

    const redisKey = \`idempotency:\${key}\`;

    try {
      // Try to acquire the idempotency lock
      const acquired = await redis.set(redisKey, JSON.stringify({ state: "in-progress" }), "EX", ttl, "NX");

      if (!acquired) {
        // Key already exists: check if finished or in-progress
        const cachedRaw = await redis.get(redisKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached.state === "in-progress") {
            res.status(409).json({
              error: "A request with this idempotency key is currently being processed."
            });
            return;
          }
          if (cached.state === "completed") {
            res.set("X-Cache-Lookup", "HIT-IDEMPOTENT");
            res.status(cached.statusCode).json(cached.body);
            return;
          }
        }
      }

      // Intercept response to cache upon completion
      const originalJson = res.json.bind(res);
      res.json = (body: any): Response => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          void redis.set(
            redisKey,
            JSON.stringify({ state: "completed", statusCode: res.statusCode, body }),
            "EX",
            ttl
          );
        } else {
          // If error status, release key so user can retry
          void redis.del(redisKey);
        }
        return originalJson(body);
      };

      next();
    } catch (error) {
      console.error("Idempotency middleware error:", error);
      next();
    }
  };
}

export default idempotency;
`
    : `const { redis } = require("../config/redis");

/**
 * Redis-based API Idempotency Middleware (CommonJS).
 */
function idempotency(options = {}) {
  const ttl = options.ttlSeconds || 86400;
  const header = (options.headerName || "idempotency-key").toLowerCase();

  return async (req, res, next) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
      return next();
    }

    const rawKey = req.headers[header];
    if (!rawKey || typeof rawKey !== "string" || rawKey.trim() === "") {
      if (options.required) {
        return res.status(400).json({ error: \`\${header} header is required for this endpoint.\` });
      }
      return next();
    }

    const key = rawKey.trim();
    if (!/^[a-zA-Z0-9_\\-.:]{1,128}$/.test(key)) {
      return res.status(400).json({ error: \`\${header} must contain only safe alphanumeric/hyphen characters (1-128 chars).\` });
    }

    const redisKey = \`idempotency:\${key}\`;

    try {
      const acquired = await redis.set(redisKey, JSON.stringify({ state: "in-progress" }), "EX", ttl, "NX");

      if (!acquired) {
        const cachedRaw = await redis.get(redisKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached.state === "in-progress") {
            return res.status(409).json({
              error: "A request with this idempotency key is currently being processed."
            });
          }
          if (cached.state === "completed") {
            res.set("X-Cache-Lookup", "HIT-IDEMPOTENT");
            return res.status(cached.statusCode).json(cached.body);
          }
        }
      }

      const originalJson = res.json.bind(res);
      res.json = (body) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          redis.set(
            redisKey,
            JSON.stringify({ state: "completed", statusCode: res.statusCode, body }),
            "EX",
            ttl
          ).catch((e) => console.error("Failed to cache idempotent response:", e));
        } else {
          redis.del(redisKey).catch(() => {});
        }
        return originalJson(body);
      };

      next();
    } catch (error) {
      console.error("Idempotency middleware error:", error);
      next();
    }
  };
}

module.exports = { idempotency };
module.exports.default = idempotency;
`;
}

function rateLimiterFile(esm: boolean, extension: string): string {
  const ext = esm && extension === "js" ? ".js" : "";
  return esm
    ? `import type { Request, Response, NextFunction } from "express";
import { redis } from "../config/redis${ext}";

export interface RateLimitOptions {
  windowSeconds?: number;
  maxRequests?: number;
  keyGenerator?: (req: Request) => string;
}

/**
 * Sliding Window Redis Rate Limiter Middleware.
 */
export function rateLimiter(options: RateLimitOptions = {}) {
  const windowSeconds = options.windowSeconds || 60;
  const maxRequests = options.maxRequests || 100;
  const getKey = options.keyGenerator || ((req: Request) => req.ip || req.socket.remoteAddress || "global");

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const clientKey = getKey(req);
      const safeKey = String(clientKey).replace(/[^a-zA-Z0-9_\\-.:]/g, "_").slice(0, 128);
      const redisKey = \`ratelimit:\${safeKey}\`;
      const now = Date.now();
      const windowStart = now - windowSeconds * 1000;

      // Sliding window using sorted sets
      const multi = redis.multi();
      multi.zremrangebyscore(redisKey, 0, windowStart);
      multi.zadd(redisKey, now, \`\${now}-\${Math.random()}\`);
      multi.zcard(redisKey);
      multi.expire(redisKey, windowSeconds);

      const results = await multi.exec();
      const currentCount = (results?.[2]?.[1] as number) || 1;
      const remaining = Math.max(0, maxRequests - currentCount);

      res.setHeader("X-RateLimit-Limit", maxRequests);
      res.setHeader("X-RateLimit-Remaining", remaining);
      res.setHeader("X-RateLimit-Reset", Math.ceil((now + windowSeconds * 1000) / 1000));

      if (currentCount > maxRequests) {
        res.setHeader("Retry-After", windowSeconds);
        res.status(429).json({
          error: "Too many requests. Please try again later.",
          retryAfter: windowSeconds
        });
        return;
      }

      next();
    } catch (error) {
      console.error("Rate limiter error:", error);
      next(); // On Redis failure, fail open to avoid downtime
    }
  };
}

export default rateLimiter;
`
    : `const { redis } = require("../config/redis");

/**
 * Sliding Window Redis Rate Limiter Middleware (CommonJS).
 */
function rateLimiter(options = {}) {
  const windowSeconds = options.windowSeconds || 60;
  const maxRequests = options.maxRequests || 100;
  const getKey = options.keyGenerator || ((req) => req.ip || req.socket.remoteAddress || "global");

  return async (req, res, next) => {
    try {
      const clientKey = getKey(req);
      const safeKey = String(clientKey).replace(/[^a-zA-Z0-9_\\-.:]/g, "_").slice(0, 128);
      const redisKey = \`ratelimit:\${safeKey}\`;
      const now = Date.now();
      const windowStart = now - windowSeconds * 1000;

      const multi = redis.multi();
      multi.zremrangebyscore(redisKey, 0, windowStart);
      multi.zadd(redisKey, now, \`\${now}-\${Math.random()}\`);
      multi.zcard(redisKey);
      multi.expire(redisKey, windowSeconds);

      const results = await multi.exec();
      const currentCount = (results && results[2] && results[2][1]) || 1;
      const remaining = Math.max(0, maxRequests - currentCount);

      res.setHeader("X-RateLimit-Limit", maxRequests);
      res.setHeader("X-RateLimit-Remaining", remaining);
      res.setHeader("X-RateLimit-Reset", Math.ceil((now + windowSeconds * 1000) / 1000));

      if (currentCount > maxRequests) {
        res.setHeader("Retry-After", windowSeconds);
        return res.status(429).json({
          error: "Too many requests. Please try again later.",
          retryAfter: windowSeconds
        });
      }

      next();
    } catch (error) {
      console.error("Rate limiter error:", error);
      next();
    }
  };
}

module.exports = { rateLimiter };
module.exports.default = rateLimiter;
`;
}

function cacheFile(esm: boolean, extension: string): string {
  const ext = esm && extension === "js" ? ".js" : "";
  return esm
    ? `import { redis } from "../config/redis${ext}";

/**
 * Redis Cache Helper
 */
export async function getJson<T>(key: string): Promise<T | null> {
  const data = await redis.get(key);
  if (!data) return null;
  try {
    return JSON.parse(data) as T;
  } catch {
    return data as unknown as T;
  }
}

export async function setJson(key: string, value: any, ttlSeconds = 300): Promise<void> {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  await redis.set(key, serialized, "EX", ttlSeconds);
}

export async function delCache(key: string): Promise<void> {
  await redis.del(key);
}

/**
 * Cache-aside wrapper: gets cached value or calls fetcher, caches result and returns it.
 */
export async function getOrSet<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const cached = await getJson<T>(key);
  if (cached !== null && cached !== undefined) {
    return cached;
  }

  const fresh = await fetcher();
  if (fresh !== undefined && fresh !== null) {
    await setJson(key, fresh, ttlSeconds);
  }
  return fresh;
}

/**
 * Invalidate keys matching a pattern without blocking Redis using SCAN.
 */
export async function delByPattern(pattern: string): Promise<number> {
  let cursor = "0";
  let count = 0;
  do {
    const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
    cursor = nextCursor;
    if (keys.length > 0) {
      await redis.del(...keys);
      count += keys.length;
    }
  } while (cursor !== "0");
  return count;
}
`
    : `const { redis } = require("../config/redis");

/**
 * Redis Cache Helper (CommonJS).
 */
async function getJson(key) {
  const data = await redis.get(key);
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

async function setJson(key, value, ttlSeconds = 300) {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  await redis.set(key, serialized, "EX", ttlSeconds);
}

async function delCache(key) {
  await redis.del(key);
}

async function getOrSet(key, ttlSeconds, fetcher) {
  const cached = await getJson(key);
  if (cached !== null && cached !== undefined) {
    return cached;
  }

  const fresh = await fetcher();
  if (fresh !== undefined && fresh !== null) {
    await setJson(key, fresh, ttlSeconds);
  }
  return fresh;
}

async function delByPattern(pattern) {
  let cursor = "0";
  let count = 0;
  do {
    const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
    cursor = nextCursor;
    if (keys.length > 0) {
      await redis.del(...keys);
      count += keys.length;
    }
  } while (cursor !== "0");
  return count;
}

module.exports = {
  getJson,
  setJson,
  delCache,
  getOrSet,
  delByPattern
};
`;
}

function s3UploadFile(esm: boolean): string {
  return esm
    ? `import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import * as path from "node:path";

const s3Client = new S3Client({
  region: process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || ""
  }
});

const bucketName = process.env.AWS_S3_BUCKET || "";

export interface UploadResult {
  url: string;
  key: string;
  bucket: string;
}

export async function uploadToS3(
  fileBuffer: Buffer,
  originalFilename: string,
  mimeType: string,
  folder = "uploads"
): Promise<UploadResult> {
  if (!bucketName) {
    throw new Error("AWS_S3_BUCKET environment variable is not defined.");
  }

  const safeFolder = folder.replace(/[^a-zA-Z0-9_\\-\\/]/g, "").replace(/^\\/+|\\/+$/g, "");
  const ext = path.extname(originalFilename).replace(/[^a-zA-Z0-9.]/g, "");
  const key = safeFolder ? \`\${safeFolder}/\${randomUUID()}\${ext}\` : \`\${randomUUID()}\${ext}\`;

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    Body: fileBuffer,
    ContentType: mimeType
  });

  await s3Client.send(command);

  return {
    url: \`https://\${bucketName}.s3.\${process.env.AWS_REGION || "us-east-1"}.amazonaws.com/\${key}\`,
    key,
    bucket: bucketName
  };
}
`
    : `const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { randomUUID } = require("node:crypto");
const path = require("node:path");

const s3Client = new S3Client({
  region: process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || ""
  }
});

const bucketName = process.env.AWS_S3_BUCKET || "";

async function uploadToS3(fileBuffer, originalFilename, mimeType, folder = "uploads") {
  if (!bucketName) {
    throw new Error("AWS_S3_BUCKET environment variable is not defined.");
  }

  const safeFolder = folder.replace(/[^a-zA-Z0-9_\\-\\/]/g, "").replace(/^\\/+|\\/+$/g, "");
  const ext = path.extname(originalFilename).replace(/[^a-zA-Z0-9.]/g, "");
  const key = safeFolder ? \`\${safeFolder}/\${randomUUID()}\${ext}\` : \`\${randomUUID()}\${ext}\`;

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    Body: fileBuffer,
    ContentType: mimeType
  });

  await s3Client.send(command);

  return {
    url: \`https://\${bucketName}.s3.\${process.env.AWS_REGION || "us-east-1"}.amazonaws.com/\${key}\`,
    key,
    bucket: bucketName
  };
}

module.exports = { uploadToS3 };
`;
}
