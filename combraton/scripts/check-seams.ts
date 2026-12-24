// Finds T3 files that we changed without noting it, and notes for files that no longer differ.
import { leftOutBy, readSeams, type Seam, SEAMS_FILE } from "../upstream/seams.ts";
import {
  type Check,
  git,
  gitFields,
  isOurs,
  listFiles,
  readText,
  runChecks,
} from "./repository.ts";

/** A file that is not as T3 released it. */
export interface Change {
  readonly path: string;
  readonly removed: boolean;
}

const both = [
  ["Why", "why"],
  ["How to redo it", "redo"],
] as const;

const emptyCells = (row: Seam, columns: ReadonlyArray<(typeof both)[number]>) =>
  columns.flatMap(([column, cell]) =>
    row[cell]
      ? []
      : [`${row.path}: its row in ${SEAMS_FILE} has an empty "${column}" cell. Fill it in.`],
  );

function missingRow({ path, removed }: Change) {
  return removed
    ? `${path}: removed from T3's code but not named under "Left out" in ${SEAMS_FILE}. Add it there.`
    : `${path}: differs from T3's code but has no row in ${SEAMS_FILE}. Add one under "Changed" that says why and how to redo it.`;
}

function leftoverRow(row: string, changes: ReadonlyArray<Change>) {
  const leftover = (reason: string) =>
    `${row}: has a row in ${SEAMS_FILE} but ${reason}. Remove the row.`;
  if (isOurs(row)) return leftover("is in one of our own folders");
  const used = changes.some((change) => change.path === row);
  return used ? [] : leftover("no longer differs from T3's code");
}

/**
 * Compares the files that differ from T3's release with the rows of SEAMS.md, and `files`, all that
 * we have, with what we say we leave out. A change without a row is lost silently at the next T3
 * update; a row without a change sends people looking for nothing.
 */
export function findSeamProblems(
  changes: ReadonlyArray<Change>,
  files: ReadonlyArray<string>,
  text: string,
): string[] {
  const seams = readSeams(text);
  const leftOut = leftOutBy(seams);
  const changed = seams.changed.map(({ path }) => path);
  const paths = [...changed, ...seams.leftOut.map(({ path }) => path)];
  const theirs = changes.filter(({ path }) => !isOurs(path));
  const missing = theirs.filter(({ path, removed }) =>
    removed ? leftOut(path) === undefined : !changed.includes(path),
  );
  const back = files
    .filter((path) => !isOurs(path))
    .flatMap((path) => {
      const row = leftOut(path);
      return row ? [{ path, row }] : [];
    });
  const twice = new Set(paths.filter((path, index) => paths.indexOf(path) !== index));
  return [
    ...missing.map(missingRow),
    ...back.map(
      ({ path, row }) =>
        `${path}: ${SEAMS_FILE} leaves out ${row}. Remove the file, or give it a row under "Changed".`,
    ),
    ...[...new Set(changed)].flatMap((row) => leftoverRow(row, theirs)),
    ...seams.changed.flatMap((row) => emptyCells(row, both)),
    ...seams.leftOut.flatMap((row) => emptyCells(row, both.slice(0, 1))),
    ...[...twice].map(
      (path) => `${path}: is listed more than once in ${SEAMS_FILE}. Keep one row.`,
    ),
  ];
}

// The T3 release of the state being checked. The branch may already hold a newer one.
function releaseCommit(root: string) {
  const names = ["refs/heads/upstream-renamed", "refs/remotes/origin/upstream-renamed"];
  const listed = git(root, "for-each-ref", "--format=%(refname)", ...names);
  const branches = listed.split("\n").filter(Boolean);
  if (branches.length === 0) {
    throw new Error(
      "Cannot find the upstream-renamed branch, which holds T3's releases with our name. Run: git fetch origin upstream-renamed",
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
  // A local branch can be behind the fetched one, so take the newer of what each one gives.
  const [newest = "", other] = git(root, "merge-base", "--independent", ...shared)
    .split("\n")
    .filter(Boolean);
  if (other !== undefined) {
    throw new Error(
      "upstream-renamed and origin/upstream-renamed have split, and this checkout holds releases from both. Make them one branch again, then run the check.",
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
  findSeamProblems(
    changesSince(root, releaseCommit(root)),
    listFiles(root, "."),
    readText(root, SEAMS_FILE),
  );

/** The check of SEAMS.md, as `pnpm combraton:check` runs it. */
export const seamsCheck: Check = {
  name: "seams",
  rule: `every T3 file that we change or remove has a row in ${SEAMS_FILE}`,
  find: checkSeams,
};

if (import.meta.main) runChecks([seamsCheck]);
