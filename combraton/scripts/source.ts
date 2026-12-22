// The TypeScript parser, as the checks use it. TypeScript 7 no longer offers this API.
import ts from "typescript-legacy";

/** The files our checks read as code. */
export const isCode = (path: string) => /\.[cm]?[jt]sx?$/.test(path);

/** The syntax tree of one file, so checks read real code and never text inside comments or strings. */
export const parse = (path: string, text: string) =>
  ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);

/** The line of a node, counted from 1 as editors do. */
export const lineOf = (node: ts.Node) =>
  node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;

/** Nothing imports this. */
export const nobodyImportsThis = 1;
