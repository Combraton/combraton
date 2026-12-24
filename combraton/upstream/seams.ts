import { renamePath } from "./rename.ts";

/** A row of SEAMS.md: files of T3, why ours differ, and how to do it again. */
export interface Seam {
  readonly path: string;
  readonly why: string;
  readonly redo: string;
}

/** The two tables of SEAMS.md. */
export interface Seams {
  /** What we do not carry. A path may end in `/`, or hold a `*` for any part of one name. */
  readonly leftOut: ReadonlyArray<Seam>;
  readonly changed: ReadonlyArray<Seam>;
}

/** Where the tables are, from the root of the repository. */
export const SEAMS_FILE = "combraton/docs/SEAMS.md";

// The rows of the table under one heading, without its header and ruler. `\|` is a pipe in a cell.
function tableUnder(heading: string, text: string): Seam[] {
  const section = text.split(/^## /m).find((part) => part.startsWith(`${heading}\n`)) ?? "";
  const rows = section.split("\n").filter((line) => line.startsWith("|"));
  return rows.slice(2).map((line) => {
    const [, path = "", why = "", redo = ""] = line.split(/(?<!\\)\|/).map((cell) => cell.trim());
    return { path: path.replaceAll("`", ""), why, redo };
  });
}

/** Reads the text of SEAMS.md. */
export const readSeams = (text: string): Seams => ({
  leftOut: tableUnder("Left out", text),
  changed: tableUnder("Changed", text),
});

function patternOf(row: string) {
  const pattern = row.split("*").map(RegExp.escape).join("[^/]*");
  // Without a closing `/`, the row names a whole file or a whole folder, never a longer name.
  return new RegExp(`^${pattern}${row.endsWith("/") ? "" : "(/|$)"}`);
}

/**
 * Finds the row that leaves a file out. A file with a row of its own under "Changed" stays, also in
 * a folder we leave out. T3's name for a file and ours count as the same.
 */
export function leftOutBy({ leftOut, changed }: Seams): (path: string) => string | undefined {
  const kept = new Set(changed.map(({ path }) => renamePath(path)));
  const rows = leftOut.map(({ path }) => ({ path, pattern: patternOf(renamePath(path)) }));
  return (path) => {
    const ours = renamePath(path);
    return kept.has(ours) ? undefined : rows.find(({ pattern }) => pattern.test(ours))?.path;
  };
}
