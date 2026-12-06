#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

const {
  generateComponent,
  patchExpressMiddleware,
  parseCliArgs
} = require("../dist/generator/component-generator");
const { patchExpressServer } = require("../dist/generator/patch-server");

function showHelp() {
  console.log(`
\x1b[36mNode.js Backend Component Generator\x1b[0m
====================================
Usage:
  node bin/generate.js [options]

Options:
  -t, --type <type>        Component to generate: controller | model | route | middleware | service | resource
  -n, --name <name>        Name of the component (e.g. product, user, order, audit-log)
  -o, --orm <orm>          ORM/ODM for models: mongoose | prisma | typeorm | sequelize (default: mongoose)
  -l, --lang <lang>        Language: typescript | javascript (auto-detected if omitted)
  -m, --module <module>    Module system: esm | commonjs (auto-detected if omitted)
  -a, --auto-register      Auto-register route or middleware in Express server
  -h, --help               Show this help message

Examples:
  node bin/generate.js --type controller --name product
  node bin/generate.js --type model --name order --orm mongoose
  node bin/generate.js --type route --name product --auto-register
  node bin/generate.js --type middleware --name request-logger --auto-register
  node bin/generate.js --type resource --name payment --orm typeorm --auto-register
  node bin/generate.js (interactive prompt mode)
`);
}

const parseArgs = parseCliArgs;

function prompt(rl, question, defaultValue) {
  return new Promise((resolve) => {
    const promptText = defaultValue ? `${question} [${defaultValue}]: ` : `${question}: `;
    rl.question(promptText, (answer) => {
      resolve(answer.trim() || defaultValue);
    });
  });
}

function detectServerFile(cwd) {
  const candidates = [
    "src/app.ts", "src/server.ts", "src/index.ts",
    "src/app.js", "src/server.js", "src/index.js",
    "app.ts", "server.ts", "app.js", "server.js"
  ];
  for (const candidate of candidates) {
    const full = path.join(cwd, candidate);
    if (fs.existsSync(full)) {
      const content = fs.readFileSync(full, "utf8");
      if (/\b(?:const|let|var)\s+app\s*=\s*express\s*\(/.test(content)) {
        return candidate;
      }
    }
  }
  return null;
}

function detectLang(cwd) {
  if (fs.existsSync(path.join(cwd, "tsconfig.json"))) return "typescript";
  const pkgPath = path.join(cwd, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg.devDependencies?.typescript || pkg.dependencies?.typescript) return "typescript";
    } catch {}
  }
  return "javascript";
}

function detectModuleSystem(cwd) {
  const pkgPath = path.join(cwd, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg.type === "module") return "esm";
    } catch {}
  }
  return "commonjs";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    showHelp();
    process.exit(0);
  }

  const cwd = process.cwd();
  let type = args.type;
  let name = args.name;
  let orm = args.orm || "mongoose";
  let lang = args.lang || detectLang(cwd);
  let moduleSystem = args.module || detectModuleSystem(cwd);
  let autoRegister = Boolean(args.autoRegister);

  if (!type || !name) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      console.log("\x1b[36mInteractive Node.js Component Generator\x1b[0m");
      if (!type) {
        console.log("Select component: 1) controller  2) model  3) route  4) middleware  5) service  6) resource (all)");
        const typeChoice = await prompt(rl, "Choice", "6");
        const map = { "1": "controller", "2": "model", "3": "route", "4": "middleware", "5": "service", "6": "resource" };
        type = map[typeChoice] || typeChoice;
      }
      if (!name) {
        name = await prompt(rl, "Component name (e.g. product, user, order)");
      }
      if (type === "model" || type === "resource") {
        console.log("Select ORM: 1) mongoose  2) prisma  3) typeorm  4) sequelize");
        const ormChoice = await prompt(rl, "ORM Choice", "1");
        const ormMap = { "1": "mongoose", "2": "prisma", "3": "typeorm", "4": "sequelize" };
        orm = ormMap[ormChoice] || ormChoice;
      }
      const autoRegChoice = await prompt(rl, "Auto-register in Express server? (y/n)", "y");
      autoRegister = autoRegChoice.toLowerCase().startsWith("y");
    } finally {
      rl.close();
    }
  }

  if (!name) {
    console.error("\x1b[31mError: Component name is required.\x1b[0m");
    process.exit(1);
  }

  console.log(`\n\x1b[34mGenerating ${type} "${name}" (${lang}, ${moduleSystem}, ORM: ${orm})...\x1b[0m`);

  let existingPrismaSchema;
  if (orm === "prisma") {
    const prismaPath = path.join(cwd, "prisma", "schema.prisma");
    if (fs.existsSync(prismaPath)) {
      existingPrismaSchema = fs.readFileSync(prismaPath, "utf8");
    }
  }

  const generation = generateComponent(type, name, {
    language: lang,
    moduleSystem,
    orm,
    existingPrismaSchema
  });

  for (const file of generation.files) {
    const fullPath = path.join(cwd, file.relativePath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.content, "utf8");
    if (file.relativePath === "prisma/schema.prisma" && existingPrismaSchema) {
      console.log(`\x1b[32m✔ Appended to:\x1b[0m ${file.relativePath} (preserved existing models)`);
    } else {
      console.log(`\x1b[32m✔ Created:\x1b[0m ${file.relativePath}`);
    }
  }

  if (autoRegister && generation.registration) {
    const serverFile = detectServerFile(cwd);
    if (!serverFile) {
      console.log(`\x1b[33m⚠ Express server file not found. Skipping auto-registration.\x1b[0m`);
    } else {
      const serverFullPath = path.join(cwd, serverFile);
      const serverContent = fs.readFileSync(serverFullPath, "utf8");
      const isTs = lang === "typescript";

      if (generation.registration.type === "route") {
        const serverDir = path.dirname(serverFile);
        const routeRelative = path.relative(serverDir, path.join("src", "routes", `${generation.name}.routes`))
          .replace(/\\/g, "/");
        const specifier = routeRelative.startsWith(".") ? routeRelative : `./${routeRelative}`;
        const finalSpecifier = moduleSystem === "esm" && !isTs ? `${specifier}.js` : specifier;

        const patch = patchExpressServer(
          serverContent,
          finalSpecifier,
          generation.registration.importName,
          generation.registration.mountPath || `/api/${generation.name}`,
          isTs
        );
        if (patch.changed) {
          fs.writeFileSync(serverFullPath, patch.content, "utf8");
          console.log(`\x1b[32m✔ Auto-registered route:\x1b[0m ${generation.registration.mountPath} in ${serverFile}`);
        } else {
          console.log(`\x1b[33mℹ Route already registered in ${serverFile}\x1b[0m`);
        }
      } else if (generation.registration.type === "middleware") {
        const serverDir = path.dirname(serverFile);
        const mwRelative = path.relative(serverDir, path.join("src", "middleware", `${generation.name}.middleware`))
          .replace(/\\/g, "/");
        const specifier = mwRelative.startsWith(".") ? mwRelative : `./${mwRelative}`;
        const finalSpecifier = moduleSystem === "esm" && !isTs ? `${specifier}.js` : specifier;

        const patch = patchExpressMiddleware(
          serverContent,
          finalSpecifier,
          generation.registration.importName,
          isTs
        );
        if (patch.changed) {
          fs.writeFileSync(serverFullPath, patch.content, "utf8");
          console.log(`\x1b[32m✔ Auto-registered middleware:\x1b[0m ${generation.registration.importName} in ${serverFile}`);
        } else {
          console.log(`\x1b[33mℹ Middleware already registered in ${serverFile}\x1b[0m`);
        }
      }
    }
  }

  console.log(`\n\x1b[32mDone! Successfully generated ${type} "${name}".\x1b[0m\n`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error("\x1b[31mFatal error:\x1b[0m", err);
    process.exit(1);
  });
}

module.exports = { main, parseArgs, detectServerFile };
