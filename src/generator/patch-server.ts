export interface PatchResult {
  content: string;
  changed: boolean;
}

export function patchExpressServer(
  content: string,
  routePath: string,
  routeName: string,
  mountPath: string,
  preferEsm = false
): PatchResult {
  const normalizedPath = routePath.replace(/\\/g, "/");
  if (content.includes(`app.use("${mountPath}"`) ||
      content.includes(`app.use('${mountPath}'`)) {
    return { content, changed: false };
  }
  if (!/\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\(/.test(content)) {
    throw new Error("Could not safely find `const app = express()` in the selected server file.");
  }

  const isCommonJs = !preferEsm && /\brequire\s*\(/.test(content) &&
    !/^\s*import\s/m.test(content);
  const importStatement = isCommonJs
    ? `const ${routeName} = require("${normalizedPath}");`
    : `import ${routeName} from "${normalizedPath}";`;

  let result = content;
  if (!result.includes(importStatement)) {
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

  const mountStatement = `app.use("${mountPath}", ${routeName});`;
  const errorHandler = /\bapp\.use\s*\([^;\n]*(?:errorHandler|errorMiddleware|handleError)[^;\n]*\)/m.exec(result);
  if (errorHandler?.index !== undefined) {
    result = insertBeforeLine(result, errorHandler.index, mountStatement);
    return { content: result, changed: true };
  }

  const listen = /\bapp\.listen\s*\(/m.exec(result);
  if (listen?.index !== undefined) {
    result = insertBeforeLine(result, listen.index, mountStatement);
  } else {
    const appDeclaration = /\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\([^;]*\)\s*;?/m.exec(result);
    if (!appDeclaration || appDeclaration.index === undefined) {
      throw new Error("Could not safely locate the Express app initialization for route registration.");
    }
    const insertAt = appDeclaration.index + appDeclaration[0].length;
    result = result.slice(0, insertAt) + "\n" + mountStatement + result.slice(insertAt);
  }
  return { content: result, changed: true };
}

export function patchExpressMiddleware(
  content: string,
  modulePath: string,
  middlewareName: string,
  position: "first" | "error",
  preferEsm = false
): PatchResult {
  const normalizedPath = modulePath.replace(/\\/g, "/");
  if (new RegExp(`\\bapp\\.use\\s*\\([^;\\n]*\\b${middlewareName}\\b`).test(content)) {
    return { content, changed: false };
  }
  if (!/\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\(/.test(content)) {
    throw new Error("Could not safely find `const app = express()` in the selected server file.");
  }

  const isCommonJs = !preferEsm && /\brequire\s*\(/.test(content) &&
    !/^\s*import\s/m.test(content);
  const importStatement = isCommonJs
    ? `const { ${middlewareName} } = require("${normalizedPath}");`
    : `import { ${middlewareName} } from "${normalizedPath}";`;

  let result = content;
  if (!result.includes(importStatement)) {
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

  const mountStatement = `app.use(${middlewareName});`;
  if (position === "first") {
    const firstUse = /\bapp\.use\s*\(/m.exec(result);
    if (firstUse?.index !== undefined) {
      result = insertBeforeLine(result, firstUse.index, mountStatement);
    } else {
      const appDeclaration = /\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\([^;]*\)\s*;?/m.exec(result);
      if (!appDeclaration || appDeclaration.index === undefined) {
        throw new Error("Could not safely locate Express app initialization for middleware registration.");
      }
      const insertAt = appDeclaration.index + appDeclaration[0].length;
      result = result.slice(0, insertAt) + "\n" + mountStatement + result.slice(insertAt);
    }
    return { content: result, changed: true };
  }

  const existingErrorHandler = /\bapp\.use\s*\(\s*(?:(?:errorHandler|errorMiddleware|handleError)\b|function\s*\(\s*(?:err|error)\b|\(\s*(?:err|error)\s*,)/m.exec(result);
  if (existingErrorHandler?.index !== undefined) {
    result = insertBeforeLine(result, existingErrorHandler.index, mountStatement);
    return { content: result, changed: true };
  }
  const listen = /\bapp\.listen\s*\(/m.exec(result);
  if (listen?.index !== undefined) {
    result = insertBeforeLine(result, listen.index, mountStatement);
    return { content: result, changed: true };
  }
  throw new Error("Could not safely locate where to register the error middleware.");
}

export function patchExpressSwagger(
  content: string,
  importPath = "./config/swagger",
  preferEsm = false
): PatchResult {
  const normalizedPath = importPath.replace(/\\/g, "/");
  if (content.includes("setupSwagger(app)") || content.includes("/api-docs")) {
    return { content, changed: false };
  }
  if (!/\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\(/.test(content)) {
    throw new Error("Could not safely find `const app = express()` in the selected server file.");
  }

  const isCommonJs = !preferEsm && /\brequire\s*\(/.test(content) &&
    !/^\s*import\s/m.test(content);
  const importStatement = isCommonJs
    ? `const { setupSwagger } = require("${normalizedPath}");`
    : `import { setupSwagger } from "${normalizedPath}";`;

  let result = content;
  if (!result.includes(importStatement)) {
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

  const callStatement = `setupSwagger(app);`;
  const firstUse = /\bapp\.use\s*\(/m.exec(result);
  if (firstUse?.index !== undefined) {
    result = insertBeforeLine(result, firstUse.index, callStatement);
  } else {
    const appDeclaration = /\b(?:const|let|var)\s+app(?::\s*[^=]+)?\s*=\s*(?:\([0-9a-zA-Z_.]+\)\s*)?express\s*\([^;]*\)\s*;?/m.exec(result);
    if (!appDeclaration || appDeclaration.index === undefined) {
      throw new Error("Could not safely locate the Express app initialization for Swagger setup.");
    }
    const insertAt = appDeclaration.index + appDeclaration[0].length;
    result = result.slice(0, insertAt) + "\n" + callStatement + result.slice(insertAt);
  }
  return { content: result, changed: true };
}

function insertBeforeLine(source: string, index: number, statement: string): string {
  const lineStart = source.lastIndexOf("\n", index) + 1;
  const indent = source.slice(lineStart, index).match(/^\s*/)?.[0] ?? "";
  const lineEnding = source.includes("\r\n") ? "\r\n" : "\n";
  return source.slice(0, lineStart) + indent + statement + lineEnding + source.slice(lineStart);
}
