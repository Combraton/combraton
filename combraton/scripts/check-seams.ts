// Finds T3 files that we changed without noting it, and notes for files that no longer differ.
import { type Check, git, gitFields, isOurs, readText, runChecks } from "./repository.ts";

const seamsFile = "combraton/docs/SEAMS.md";

/** A file that is not as T3 released it. */
export interface Change {
  readonly path: string;
  readonly removed: boolean;
}

// Every table row below the header and its ruler line. `\|` is a pipe inside a cell.
const tableRows = (table: string) =>
  table
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) => {
      const [, path = "", why = "", redo = ""] = line.split(/(?<!\\)\|/).map((cell) => cell.trim());
      return { path: path.replaceAll("`", ""), why, redo };
    });

function emptyCells({ path, why, redo }: ReturnType<typeof tableRows>[number]) {
  const cells = [
    ["Why", why],
    ["How to redo it", redo],
  ];
  return cells.flatMap(([column, cell]) =>
    cell ? [] : [`${path}: its row in ${seamsFile} has an empty "${column}" cell. Fill it in.`],
  );
}

// A row that ends in `/` or holds a `*` names many removed files; `*` is any part of one name.
const namesMany = (row: string) => row.endsWith("/") || row.includes("*");

function isAmong(path: string, row: string) {
  const pattern = row.split("*").map(RegExp.escape).join("[^/]*");
  // Without a closing `/`, the row names a whole file or a whole folder, never a longer name.
  return new RegExp(`^${pattern}${row.endsWith("/") ? "" : "(/|$)"}`).test(path);
}

const covers = (row: string, { path, removed }: Change) =>
  row === path || (removed && namesMany(row) && isAmong(path, row));

function missingRow({ path, removed }: Change, listed: ReadonlyArray<string>) {
  const what = removed ? "removed from" : "differs from";
  const many = listed.find((row) => namesMany(row) && isAmong(path, row));
  const hint = many ? ` The row for ${many} only covers removed files.` : "";
  return `${path}: ${what} T3's code but has no row in ${seamsFile}. Add one that says why and how to redo it.${hint}`;
}

function leftoverRow(row: string, changes: ReadonlyArray<Change>) {
  const leftover = (reason: string) =>
    `${row}: has a row in ${seamsFile} but ${reason}. Remove the row.`;
  if (isOurs(row)) return leftover("is in one of our own folders");
  if (namesMany(row)) {
    const used = changes.some((change) => covers(row, change));
    return used ? [] : leftover("no file under it is removed from T3's code");
  }
  const used = changes.some((change) => change.path === row);
  return used ? [] : leftover("no longer differs from T3's code");
}

/**
 * Compares the files that differ from T3's release with the rows of SEAMS.md. A change without a
 * row is lost silently at the next T3 update; a row without a change sends people looking for nothing.
 */
export function findSeamProblems(changes: ReadonlyArray<Change>, seamsTable: string): string[] {
  const rows = tableRows(seamsTable);
  const paths = rows.map((row) => row.path);
  const listed = [...new Set(paths)];
  const twice = listed.filter((path) => paths.indexOf(path) !== paths.lastIndexOf(path));
  const theirs = changes.filter((change) => !isOurs(change.path));
  const missing = theirs.filter((change) => !listed.some((row) => covers(row, change)));
  return [
    ...missing.map((change) => missingRow(change, listed)),
    ...listed.flatMap((row) => leftoverRow(row, theirs)),
    ...rows.flatMap(emptyCells),
    ...twice.map((path) => `${path}: is listed more than once in ${seamsFile}. Keep one row.`),
  ];
}

// The T3 release of the state being checked. `upstream` may already hold a newer one.
function releaseCommit(root: string) {
  const names = ["refs/heads/upstream", "refs/remotes/origin/upstream"];
  const listed = git(root, "for-each-ref", "--format=%(refname)", ...names);
  const branches = listed.split("\n").filter(Boolean);
  if (branches.length === 0) {
    throw new Error(
      "Cannot find the upstream branch, which holds T3's releases. Run: git fetch origin upstream",
    );
  }
  // While a merge is open HEAD is still the old state. git prints nothing here when none is open.
  const merging = git(root, "rev-parse", "--revs-only", "MERGE_HEAD").split("\n").filter(Boolean);
  // Given more than one commit after the branch, git finds what their merge would share with it.
  const shared = branches.map((branch) => {
    try {
      return git(root, "merge-base", branch, "HEAD", ...merging).trim();
    } catch (cause) {
      throw new Error(
        `This checkout shares no history with ${branch}. Fetch all of it: git fetch --unshallow`,
        { cause },
      );
    }
  });
  // A local `upstream` can be behind the fetched one, so take the newer of what each one gives.
  const [newest = "", other] = git(root, "merge-base", "--independent", ...shared)
    .split("\n")
    .filter(Boolean);
  if (other !== undefined) {
    throw new Error(
      "upstream and origin/upstream have split, and this checkout holds releases from both. Make them one branch again, then run the check.",
    );
  }
  return newest;
}

// Compares the working tree, not only commits, and counts files that git does not know yet.
function changesSince(root: string, commit: string): Change[] {
  const fields = gitFields(root, "diff", "--name-status", "--no-renames", "-z", commit, "--");
  const known = fields.flatMap((path, index) =>
    index % 2 ? [{ path, removed: fields[index - 1] === "D" }] : [],
  );
  const added = gitFields(root, "ls-files", "-z", "--others", "--exclude-standard").map((path) => ({
    path,
    removed: false,
  }));
  return [...known, ...added].sort((a, b) => a.path.localeCompare(b.path));
}

/** Runs the check on the repository at `root`. */
export const checkSeams = (root: string) =>
  findSeamProblems(changesSince(root, releaseCommit(root)), readText(root, seamsFile));

/** The check of SEAMS.md, as `pnpm combraton:check` runs it. */
export const seamsCheck: Check = {
  name: "seams",
  rule: `every T3 file that we change or remove has a row in ${seamsFile}`,
  find: checkSeams,
};

if (import.meta.main) runChecks([seamsCheck]);
