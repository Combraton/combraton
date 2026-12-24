// A T3 release may drop the one entry of its contracts package and offer each file on its own.
// This rewrites our imports to fit. Usage: node combraton/scripts/split-contracts-imports.ts [file...]
// It drops comments between the names and `with { ... }`, and leaves `* as`, re-exports and `import()`
// as they are. A name that two entries offer goes to the last one.
// oxlint-disable effecttsgo/node-builtin-import -- a plain script that rewrites files
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import ts from "typescript-legacy";

import { exportedNames } from "./check-docs.ts";
import { glueFolders, listFiles, readText } from "./repository.ts";
import { isCode, parse } from "./source.ts";

const CONTRACTS = "packages/contracts";

/** Which entry of a package offers each name. `offered` holds each entry and its file's text. */
export const entryOfNames = (offered: ReadonlyArray<readonly [string, string]>) =>
  new Map(
    offered.flatMap(([entry, text]) =>
      parse(`${entry}.ts`, text)
        .statements.flatMap(exportedNames)
        .map((name) => [name, entry] as const),
    ),
  );

/** `text` with each import from `pkg` split by entry, and the names that no entry offers. */
export function splitImports(
  path: string,
  text: string,
  pkg: string,
  entries: ReadonlyMap<string, string>,
) {
  const missing: string[] = [];
  let result = text;
  for (const statement of parse(path, text).statements.toReversed()) {
    if (!ts.isImportDeclaration(statement)) continue;
    const { moduleSpecifier: from, importClause: clause } = statement;
    const list = clause?.namedBindings;
    if (!ts.isStringLiteral(from) || from.text !== pkg) continue;
    if (!list || !ts.isNamedImports(list)) continue;
    const groups = new Map<string, string[]>();
    for (const element of list.elements) {
      const name = (element.propertyName ?? element.name).text;
      const entry = entries.get(name);
      if (!entry) missing.push(name);
      const to = entry ? `${pkg}/${entry}` : pkg;
      groups.set(to, [...(groups.get(to) ?? []), element.getText()]);
    }
    const keyword = clause.isTypeOnly ? "import type" : "import";
    const lines = [...groups].map(
      ([to, names]) => `${keyword} { ${names.join(", ")} } from "${to}";`,
    );
    result = result.slice(0, statement.getStart()) + lines.join("\n") + result.slice(statement.end);
  }
  return { text: result, missing };
}

if (import.meta.main) {
  const root = process.cwd();
  const manifest: { name: string; exports: Record<string, string | { import: string }> } =
    JSON.parse(readText(root, `${CONTRACTS}/package.json`));
  if (manifest.exports["."]) throw new Error(`${manifest.name} still has its one entry.`);
  const offered = Object.entries(manifest.exports).map(([key, to]) => {
    const file = typeof to === "string" ? to : to.import;
    return [key.slice(2), readText(root, `${CONTRACTS}/${file}`)] as const;
  });
  const entries = entryOfNames(offered);
  const given = process.argv.slice(2);
  const ours = () => listFiles(root, "combraton", ...glueFolders).filter(isCode);
  for (const path of given.length > 0 ? given : ours()) {
    const before = readText(root, path);
    const { text, missing } = splitImports(path, before, manifest.name, entries);
    if (text !== before) NodeFS.writeFileSync(NodePath.join(root, path), text);
    if (missing.length > 0) process.stdout.write(`${path}: no entry has ${missing.join(", ")}\n`);
  }
}
