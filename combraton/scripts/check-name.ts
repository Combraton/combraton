// Fails when the built app still says T3 Code anywhere but in the credit line, names T3 Code's
// data folder, builds a link into its desktop app, holds anything the rename would still change,
// or has a language file that calls this app T3.
// Run it after `pnpm exec vp run --filter combraton build`.
// oxlint-disable effecttsgo/node-builtin-import -- A plain script that reads and imports files.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { CREDIT } from "../brand/credit.ts";
import { renameCatalog, renameProduct } from "../brand/name.ts";
import { BUILT_APP, type BuiltFile, readBuiltFiles } from "./built-files.ts";

// The name, T3 Code's data folder as a person writes it, and the link that opens its desktop app.
const OLD_NAME = /T3[ -]Code|~[/\\]+\.t3\b|:\/\/auth\/codex\b/g;
const WORDS_AROUND = 30;

/** The first place in every line of `text` where the rename would still change something. */
function missedByRename(path: string, text: string): string[] {
  const renamed = renameProduct(text);
  if (renamed === text) return [];
  const after = renamed.split("\n");
  return text.split("\n").flatMap((line, index) => {
    if (line === after[index]) return [];
    let start = 0;
    while (line[start] === after[index]?.[start]) start++;
    const words = line.slice(Math.max(0, start - WORDS_AROUND), start + WORDS_AROUND);
    return [`${path}:${index + 1}: the rename would change: ${words}`];
  });
}

/** Every place in `files` that still has T3's name, in plain words. Empty means the build is clean. */
export function findNameProblems(files: ReadonlyArray<BuiltFile>): string[] {
  if (files.length === 0) {
    return ["There is nothing to check. Build first: pnpm exec vp run --filter combraton build"];
  }
  const problems = files.flatMap(({ path, text }) => {
    const rest = text.replaceAll(CREDIT, "");
    const named = Array.from(rest.matchAll(OLD_NAME), (match) => {
      const start = Math.max(0, match.index - WORDS_AROUND);
      return `${path}: ${rest.slice(start, match.index + match[0].length + WORDS_AROUND)}`;
    });
    // A line that still has the full name is already listed.
    return named.length > 0 ? named : missedByRename(path, rest);
  });
  if (!files.some(({ text }) => text.includes(CREDIT))) {
    problems.push("The credit line is in no built file. The About page must show it.");
  }
  return problems;
}

/** A built language file: where it is and the texts it gives the app. */
interface LanguageFile {
  readonly path: string;
  readonly texts: Record<string, unknown>;
}

/** The texts of the built language files that still call this app T3. */
export function findLanguageProblems(
  files: ReadonlyArray<LanguageFile>,
  english: Record<string, unknown>,
): string[] {
  if (files.length === 0) return ["The build holds no language file to check."];
  return files.flatMap(({ path, texts }) => {
    const ours = renameCatalog(texts, english);
    return Object.entries(texts).flatMap(([key, text]) => {
      const said = JSON.stringify(text);
      if (said === JSON.stringify(ours[key])) return [];
      const start = Math.max(0, said.indexOf("T3") - WORDS_AROUND);
      return [`${path}: still says T3: ${said.slice(start, start + 2 * WORDS_AROUND)}`];
    });
  });
}

// T3's catalogs. The built app holds each as a module of its own, beside other modules of the name.
const CATALOGS = NodePath.join(import.meta.dirname, "../../apps/web/src/i18n/translations");

/** Loads the built language files among `files`: modules named for a language that give texts. */
async function loadLanguageFiles(files: ReadonlyArray<BuiltFile>): Promise<LanguageFile[]> {
  const languages = (await NodeFSP.readdir(CATALOGS)).map((name) => NodePath.parse(name).name);
  const named = new RegExp(`^client/assets/(?:${languages.join("|")})-[\\w-]{8}\\.js$`);
  const loaded = await Promise.all(
    files
      .filter(({ path }) => named.test(path))
      .map(async ({ path }) => {
        const url = NodeURL.pathToFileURL(NodePath.join(BUILT_APP, path)).href;
        const module: { default?: unknown } = await import(url);
        const texts = module.default;
        // The maths reader has files of the same names, which give a string.
        return typeof texts === "object" && texts !== null ? [{ path, texts: { ...texts } }] : [];
      }),
  );
  return loaded.flat();
}

if (import.meta.main) {
  const files = await readBuiltFiles(BUILT_APP);
  const english = JSON.parse(await NodeFSP.readFile(NodePath.join(CATALOGS, "en.json"), "utf8"));
  const problems = [
    ...findNameProblems(files),
    ...findLanguageProblems(await loadLanguageFiles(files), english),
  ];
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stderr.write(`check-name: ${problems.length} problem(s)\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
