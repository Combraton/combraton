// Finds packages without a README, exports without a doc comment and files that grew too long.
import ts from "typescript-legacy";

import { type Check, glueFolders, listFiles, readText, runChecks } from "./repository.ts";
import { isCode, lineOf, parse } from "./source.ts";

const headings = ["What it is", "How to use it", "Rules", "Where things are", "How to test it"];

/** A file of ours: its path from the repository root and its text. */
export interface SourceFile {
  readonly path: string;
  readonly text: string;
}

// The folders where our code meets T3's say in a README what is in them.
const unexplained = (paths: ReadonlyArray<string>) =>
  glueFolders
    .filter((folder) => paths.some((path) => path.startsWith(folder)))
    .filter((folder) => !paths.includes(`${folder}README.md`))
    .map((folder) => `${folder}README.md: is missing. Say what is in the folder.`);

// Every package of ours has a README, and every such README answers the same five questions.
function readmeProblems(files: ReadonlyArray<SourceFile>) {
  const texts = new Map(files.map((file) => [file.path, file.text]));
  return [...texts.keys()].flatMap((path) => {
    const folder = /^(combraton\/[^/]+)\/package\.json$/.exec(path)?.[1];
    if (!folder) return [];
    const readme = texts.get(`${folder}/README.md`);
    if (readme === undefined) {
      return [
        `${folder}: a package needs a README.md with these headings: ${headings.join(", ")}.`,
      ];
    }
    const lines = new Set(readme.split("\n").map((line) => line.trimEnd()));
    const lacking = headings.map((heading) => `## ${heading}`).filter((line) => !lines.has(line));
    if (lacking.length === 0) return [];
    return [`${folder}/README.md: lacks these headings: ${lacking.join(", ")}.`];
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

/** A name a file declares at its top level, and the statement that holds its doc comment. */
interface Declaration {
  readonly name: string;
  readonly statement: ts.Statement;
}

// The names a binding introduces: `a`, or every name taken apart in `{ b, c: [d] }`.
const boundNames = (binding: ts.BindingName): string[] =>
  ts.isIdentifier(binding)
    ? [binding.text]
    : binding.elements.flatMap((element) =>
        ts.isBindingElement(element) ? boundNames(element.name) : [],
      );

function declaredNames(statement: ts.Statement): string[] {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap(({ name }) => boundNames(name));
  }
  if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
    return [statement.name?.text ?? "default"];
  }
  const named =
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isEnumDeclaration(statement) ||
    ts.isModuleDeclaration(statement) ||
    ts.isImportEqualsDeclaration(statement);
  return named ? [statement.name.text] : [];
}

// `export default 1` declares nothing by name, so the statement stands for "default".
function declarationsOf(statement: ts.Statement): Declaration[] {
  const anonymous = ts.isExportAssignment(statement) && !ts.isIdentifier(statement.expression);
  const names = anonymous ? ["default"] : declaredNames(statement);
  return names.map((name) => ({ name, statement }));
}

/** The names that a statement makes visible to other files, apart from re-exports from a module. */
export function exportedNames(statement: ts.Statement): string[] {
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
  return declaredNames(statement);
}

// The last block comment above a statement must be a `/**` with words in it and touch it.
function hasDocComment(statement: ts.Statement) {
  const { text } = statement.getSourceFile();
  const comments = ts.getLeadingCommentRanges(text, statement.getFullStart()) ?? [];
  // Line comments between the two are notes for the linter.
  const last = comments.findLast(
    (comment) => comment.kind === ts.SyntaxKind.MultiLineCommentTrivia,
  );
  if (!last) return false;
  const comment = text.slice(last.pos, last.end);
  const words = comment.slice(3, -2).replaceAll("*", "").trim();
  const apart = /\n[ \t\r]*\n/.test(text.slice(last.end, statement.getStart()));
  return comment.startsWith("/**") && words !== "" && !apart;
}

// A name is documented when any of its declarations is: overloads, or a schema and its type.
// A name without a declaration here comes from another module, which documents it.
function undocumentedExports({ path, text }: SourceFile) {
  if (!isCode(path) || /\.test\.[cm]?[jt]sx?$/.test(path)) return [];
  const source = parse(path, text);
  const all = source.statements.flatMap(declarationsOf);
  const exported = new Set(source.statements.flatMap(exportedNames));
  return [...exported].flatMap((name) => {
    const own = all.filter((declaration) => declaration.name === name);
    const [first] = own;
    if (!first || own.some((declaration) => hasDocComment(declaration.statement))) return [];
    return [
      `${path}:${lineOf(first.statement)}: exported "${name}" has no doc comment. Write /** what it is for and why */ right above it.`,
    ];
  });
}

/** Names every missing README, every undocumented export and every file over its limit. */
export const findDocProblems = (files: ReadonlyArray<SourceFile>): string[] => [
  ...unexplained(files.map(({ path }) => path)),
  ...readmeProblems(files),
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
