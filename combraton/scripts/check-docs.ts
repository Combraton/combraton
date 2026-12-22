// Finds packages without a README, exports without a doc comment and files that grew too long.
import ts from "typescript-legacy";

import { type Check, glueFolders, listFiles, readText, runChecks } from "./repository.ts";
import { isCode, lineOf, parse } from "./source.ts";

const headings = "What it is, How to use it, Rules, Where things are, How to test it";

/** A file of ours: its path from the repository root and its text. */
export interface SourceFile {
  readonly path: string;
  readonly text: string;
}

function missingReadmes(files: ReadonlyArray<SourceFile>) {
  const paths = new Set(files.map((file) => file.path));
  return [...paths].flatMap((path) => {
    const folder = /^(combraton\/[^/]+)\/package\.json$/.exec(path)?.[1];
    if (!folder || paths.has(`${folder}/README.md`)) return [];
    return [`${folder}: a package needs a README.md with these headings: ${headings}.`];
  });
}

function tooLong({ path, text }: SourceFile) {
  const agents = path === "AGENTS.md" || path.endsWith("/AGENTS.md");
  // Notes and data may grow. Code and the instructions every agent loads may not.
  if (!agents && !isCode(path) && !/\.(css|sh)$/.test(path)) return [];
  const limit = agents ? 120 : 300;
  const count = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  if (count <= limit) return [];
  const rule = agents
    ? "an AGENTS.md has at most 120. Move the details into docs."
    : "a code file of ours has at most 300. Split it.";
  return [`${path}: has ${count} lines, and ${rule}`];
}

/** A named thing at the top level of a file that is a function or a type. */
interface Declaration {
  readonly name: string;
  readonly kind: "function" | "type" | "value";
  readonly statement: ts.Statement;
}

const isWrittenFunction = (value: ts.Expression) =>
  ts.isArrowFunction(value) || ts.isFunctionExpression(value);

// A function written directly, or made by a call that is handed one, such as `Effect.fn`.
const isFunction = (value: ts.Expression) =>
  isWrittenFunction(value) ||
  (ts.isCallExpression(value) && value.arguments.some(isWrittenFunction));

function declarationsOf(statement: ts.Statement): Declaration[] {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.map(({ name, initializer }) => {
      const kind = initializer && isFunction(initializer) ? "function" : "value";
      return { name: name.getText(), kind, statement };
    });
  }
  const isType =
    ts.isClassDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isEnumDeclaration(statement);
  if (!isType && !ts.isFunctionDeclaration(statement)) return [];
  const name = statement.name?.text ?? "default";
  return [{ name, kind: isType ? "type" : "function", statement }];
}

// The names a statement makes visible to other files, apart from re-exports.
function exportedNames(statement: ts.Statement): string[] {
  if (ts.isExportAssignment(statement)) {
    return ts.isIdentifier(statement.expression) ? [statement.expression.text] : ["default"];
  }
  if (ts.isExportDeclaration(statement)) {
    const list = statement.exportClause;
    if (statement.moduleSpecifier || !list || !ts.isNamedExports(list)) return [];
    return list.elements.map((element) => (element.propertyName ?? element.name).text);
  }
  const modified = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
  if (!modified?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) return [];
  return declarationsOf(statement).map((declaration) => declaration.name);
}

const hasDocComment = (statement: ts.Statement) => {
  const { text } = statement.getSourceFile();
  const comments = ts.getLeadingCommentRanges(text, statement.getFullStart()) ?? [];
  return comments.some(({ pos, end }) => text.slice(pos, end).startsWith("/**"));
};

// `export default () => 1` declares nothing by name, so it stands for itself.
function declarations(source: ts.SourceFile) {
  return source.statements.flatMap((statement): Declaration[] => {
    if (!ts.isExportAssignment(statement) || ts.isIdentifier(statement.expression)) {
      return declarationsOf(statement);
    }
    const kind = isFunction(statement.expression) ? "function" : "value";
    return [{ name: "default", kind, statement }];
  });
}

// A name is documented when any of its declarations is: overloads, or a schema and its type.
function undocumentedExports({ path, text }: SourceFile) {
  if (!isCode(path) || /\.test\.[cm]?[jt]sx?$/.test(path)) return [];
  const source = parse(path, text);
  const all = declarations(source);
  const exported = new Set(source.statements.flatMap(exportedNames));
  return [...exported].flatMap((name) => {
    const own = all.filter((declaration) => declaration.name === name);
    const needing = own.find((declaration) => declaration.kind !== "value");
    if (!needing || own.some((declaration) => hasDocComment(declaration.statement))) return [];
    const line = lineOf(needing.statement);
    return [
      `${path}:${line}: exported ${needing.kind} "${name}" has no doc comment. Write /** what it is for and why */ right above it.`,
    ];
  });
}

/** Names every missing README, every undocumented export and every file over its limit. */
export const findDocProblems = (files: ReadonlyArray<SourceFile>): string[] => [
  ...missingReadmes(files),
  ...files.flatMap((file) => [...undocumentedExports(file), ...tooLong(file)]),
];

/** Runs the check on the repository at `root`. */
export function checkDocs(root: string): string[] {
  const paths = listFiles(root, "AGENTS.md", "combraton", ...glueFolders).sort();
  return findDocProblems(paths.map((path) => ({ path, text: readText(root, path) }))).sort();
}

/** The check of READMEs, doc comments and file length, as `pnpm combraton:check` runs it. */
export const docsCheck: Check = {
  name: "docs",
  rule: "packages have a README, exports have doc comments, code files stay under 300 lines and AGENTS.md under 120",
  find: checkDocs,
};

if (import.meta.main) runChecks([docsCheck]);
