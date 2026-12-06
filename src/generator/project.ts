import { getTemplateFiles } from "./templates";

export type Architecture = "mvc" | "feature-mvc";
export type Orm = "typeorm" | "typeorm-mysql" | "prisma" | "mongoose";

export function buildProjectFiles(architecture: Architecture, orm: Orm): Map<string, string> {
  return getTemplateFiles(architecture, orm);
}
