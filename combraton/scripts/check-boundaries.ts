// oxlint-disable effecttsgo/node-builtin-import -- resolves relative imports in a small script with no Effect runtime
// Finds imports that go the wrong way between our packages and between our code and T3's.
import * as NodePath from "node:path";

import ts from "typescript-legacy";

import {
  type Check,
  gitFields,
  glueFolders,
  isOurs,
  listFiles,
  readText,
  runChecks,
  serverGlue,
  webGlue,
} from "./repository.ts";
import { isCode, lineOf, parse } from "./source.ts";

// Which of our packages each part may import. A part is a folder or one file, and may always import
// itself. A part of ours that is not listed may import none.
const allowedImports: Readonly<Record<string, ReadonlyArray<string>>> = {
  "combraton/runner": ["drawing"],
  "combraton/server": ["drawing", "runner", "memory"],
  "combraton/web": ["drawing"],
  "combraton/telegram": ["drawing"],
  [serverGlue]: ["drawing", "runner", "memory", "server", "telegram"],
  [webGlue]: ["drawing", "web", "brand"],
  // brand holds our name and mark. These bundle the app with them, and check the result.
  // upstream knows what is T3's: the files we leave out and the places that keep T3's name.
  "combraton/scripts": ["brand", "upstream"],
  "apps/web/vite.config.ts": ["brand"],
  "apps/server/vite.config.ts": ["brand"],
  // Its list of fitting agents counts in the version of T3 Code we are built on.
  "apps/server/src/provider/providerCompatibility.ts": ["brand"],
  "packages/contracts": ["drawing"],
};

// The part a path lies in: a package of ours or a listed folder. The rest of T3's code has none.
const partOf = (path: string) =>
  /^combraton\/[^/]+/.exec(path)?.[0] ??
  Object.keys(allowedImports).find((part) => `${path}/`.startsWith(`${part}/`));

/** The apps' package names, each with its folder, such as `t3` in `apps/server`. */
type AppPackages = Readonly<Record<string, string>>;

/** What an import points to: a package or glue folder of ours, and whether it lies in apps/. */
interface Target {
  readonly part?: string | undefined;
  readonly inApps: boolean;
}

const pathTarget = (path: string): Target => ({
  part: isOurs(`${path}/`) ? partOf(path) : undefined,
  inApps: /^apps(\/|$)/.test(path),
});

function targetOf(from: string, module: string, apps: AppPackages): Target {
  const named = /^@combraton\/([^/]+)/.exec(module)?.[1];
  if (named) return { part: `combraton/${named}`, inApps: false };
  // "~/" is the web app's own short way to write apps/web/src.
  if (module.startsWith("~/")) return { inApps: true };
  const app = Object.entries(apps).find(([name]) => `${module}/`.startsWith(`${name}/`));
  if (app) {
    // "t3/combraton/x" and "t3/src/combraton/x" both mean the glue folder in the app's source.
    const [name, folder] = app;
    const inside = module.slice(name.length + 1).replace(/^src\//, "");
    return pathTarget(`${folder}/src/${inside}`);
  }
  if (!module.startsWith(".")) return { inApps: false };
  return pathTarget(NodePath.posix.join(NodePath.posix.dirname(from), module));
}

// The broken rule in words, or nothing when the import is allowed.
function brokenRule(from: string, { part, inApps }: Target) {
  if (inApps && from.startsWith("combraton/")) {
    return "our code in combraton/ never imports from apps/. The apps use our packages.";
  }
  const own = partOf(from);
  if (!part || part === own) return undefined;
  if (!own) {
    // The glue folders are there for T3's code to use.
    if (glueFolders.includes(`${part}/`)) return undefined;
    return `T3's code may not import our packages. Only ${glueFolders.join(" and ")} may.`;
  }
  const allowed = allowedImports[own] ?? [];
  if (allowed.some((name) => part === `combraton/${name}`)) return undefined;
  const may = allowed.length > 0 ? `only ${allowed.join(", ")}` : "none of our packages";
  return `${own} may import ${may}.`;
}

// The calls whose first argument names a module.
const loading = ["import", "require", "vi.mock", "vi.doMock"];

// Every module or file name written where code loads it. The README lists what is not read.
function moduleNames(source: ts.SourceFile) {
  const names: ts.StringLiteralLike[] = [];
  const add = (node: ts.Node | undefined) => {
    if (node && ts.isStringLiteralLike(node)) names.push(node);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      add(node.argument.literal);
    if (ts.isCallExpression(node) && loading.includes(node.expression.getText())) {
      add(node.arguments[0]);
    }
    if (ts.isNewExpression(node) && node.expression.getText() === "URL") {
      if (node.arguments?.[1]?.getText() === "import.meta.url") add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

// In `new URL("x", import.meta.url)`, "x" is a path from this file even without "./".
const moduleOf = (name: ts.StringLiteralLike) =>
  ts.isNewExpression(name.parent) && !/^[./]|:/.test(name.text) ? `./${name.text}` : name.text;

/** Names every import that breaks the direction of imports, with its file and line. */
export function findBoundaryProblems(
  files: ReadonlyArray<{ readonly path: string; readonly text: string }>,
  appPackages: AppPackages,
): string[] {
  return files.flatMap(({ path, text }) =>
    moduleNames(parse(path, text)).flatMap((name) => {
      const rule = brokenRule(path, targetOf(path, moduleOf(name), appPackages));
      return rule ? [`${path}:${lineOf(name)}: imports "${name.text}", but ${rule}`] : [];
    }),
  );
}

// Only a file that mentions us can import from us, so git leaves out the files that do not.
function filesNamingUs(root: string) {
  const code = ["*.ts", "*.tsx", "*.mts", "*.cts", "*.js", "*.jsx", "*.mjs", "*.cjs"];
  try {
    return gitFields(root, "grep", "-z", "-l", "--untracked", "-F", "combraton", "--", ...code);
  } catch (error) {
    // git grep ends with 1 when it finds nothing.
    if (error instanceof Error && "status" in error && error.status === 1) return [];
    throw error;
  }
}

/** Runs the check on the repository at `root`. */
export function checkBoundaries(root: string): string[] {
  const appPackages = Object.fromEntries(
    listFiles(root, "apps/*package.json").flatMap((path) => {
      const name = /"name":\s*"([^"]+)"/.exec(readText(root, path))?.[1];
      return name ? [[name, NodePath.posix.dirname(path)] as const] : [];
    }),
  );
  const paths = new Set([...listFiles(root, "combraton"), ...filesNamingUs(root)].filter(isCode));
  const files = [...paths].sort().map((path) => ({ path, text: readText(root, path) }));
  return findBoundaryProblems(files, appPackages);
}

/** The check of the direction of imports, as `pnpm combraton:check` runs it. */
export const boundariesCheck: Check = {
  name: "boundaries",
  rule: "imports go one way between our packages, the glue folders and T3's code, and nothing in combraton/ imports apps/",
  find: checkBoundaries,
};

if (import.meta.main) runChecks([boundariesCheck]);
