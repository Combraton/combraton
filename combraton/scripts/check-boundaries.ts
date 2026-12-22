// oxlint-disable effecttsgo/node-builtin-import -- resolves relative imports in a small script with no Effect runtime
// Finds imports that go the wrong way between our packages and between our code and T3's.
import * as NodePath from "node:path";

import ts from "typescript-legacy";

import {
  type Check,
  gitFields,
  glueFolders,
  listFiles,
  readText,
  runChecks,
} from "./repository.ts";
import { isCode, lineOf, parse } from "./source.ts";

// Which of our packages each of our packages may import. A package not listed may import none.
const allowedImports: Readonly<Record<string, ReadonlyArray<string>>> = {
  runner: ["drawing"],
  server: ["drawing", "runner", "memory"],
  web: ["drawing"],
};

type Target = { readonly ours: string } | "app" | "other";

// What an import points to: one of our packages, something in apps/, or anything else.
function targetOf(from: string, module: string, apps: ReadonlyArray<string>): Target {
  const named = /^@combraton\/([^/]+)/.exec(module)?.[1];
  if (named) return { ours: named };
  // "~/" is the web app's own short way to write apps/web/src.
  if (module.startsWith("~/")) return "app";
  if (apps.some((app) => module === app || module.startsWith(`${app}/`))) return "app";
  if (!module.startsWith(".")) return "other";
  const path = NodePath.posix.join(NodePath.posix.dirname(from), module);
  if (path.startsWith("apps/")) return "app";
  const folder = /^combraton\/([^/]+)/.exec(path)?.[1];
  return folder ? { ours: folder } : "other";
}

// The broken rule in words, or nothing when the import is allowed.
function brokenRule(from: string, target: Target) {
  if (target === "other" || glueFolders.some((folder) => from.startsWith(folder))) return undefined;
  const own = /^combraton\/([^/]+)\//.exec(from)?.[1];
  if (target === "app") {
    return own && "our code in combraton/ never imports from apps/. The apps use our packages.";
  }
  if (own) {
    const allowed = allowedImports[own] ?? [];
    if (target.ours === own || allowed.includes(target.ours)) return undefined;
    const may = allowed.length > 0 ? `only ${allowed.join(", ")}` : "none of our packages";
    return `combraton/${own} may import ${may}.`;
  }
  if (from.startsWith("packages/contracts/")) {
    return target.ours === "drawing" ? undefined : "packages/contracts may import only drawing.";
  }
  return `T3's code may not import our packages. Only ${glueFolders.join(" and ")} may.`;
}

// Every module name written in an import, export from, import() or require().
function moduleNames(source: ts.SourceFile) {
  const names: ts.StringLiteralLike[] = [];
  const add = (node: ts.Node | undefined) => {
    if (node && ts.isStringLiteralLike(node)) names.push(node);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      add(node.argument.literal);
    if (ts.isCallExpression(node)) {
      const called = node.expression;
      const loads = called.kind === ts.SyntaxKind.ImportKeyword;
      if (loads || (ts.isIdentifier(called) && called.text === "require")) add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

/** Names every import that breaks the direction of imports, with its file and line. */
export function findBoundaryProblems(
  files: ReadonlyArray<{ readonly path: string; readonly text: string }>,
  appPackages: ReadonlyArray<string>,
): string[] {
  return files.flatMap(({ path, text }) =>
    moduleNames(parse(path, text)).flatMap((name) => {
      const rule = brokenRule(path, targetOf(path, name.text, appPackages));
      return rule ? [`${path}:${lineOf(name)}: imports "${name.text}", but ${rule}`] : [];
    }),
  );
}

// Only a file that mentions us can import from us, so git picks the few T3 files worth reading.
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
  const appPackages = listFiles(root, "apps/*package.json").flatMap((path) => {
    const name = /"name":\s*"([^"]+)"/.exec(readText(root, path))?.[1];
    return name ? [name] : [];
  });
  const paths = new Set([...listFiles(root, "combraton"), ...filesNamingUs(root)].filter(isCode));
  const files = [...paths].sort().map((path) => ({ path, text: readText(root, path) }));
  return findBoundaryProblems(files, appPackages);
}

/** The check of the direction of imports, as `pnpm combraton:check` runs it. */
export const boundariesCheck: Check = {
  name: "boundaries",
  rule: "imports go one way: drawing and memory import none of our packages, runner and web only drawing, and nothing of ours imports apps/",
  find: checkBoundaries,
};

if (import.meta.main) runChecks([boundariesCheck]);
