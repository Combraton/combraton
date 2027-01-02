// The files of a branch with a run's changes: the person's last commit and what the run did to it. The
// run began with their uncommitted changes too, and those leave the folder only when nobody can take
// them out, and never without being named.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import {
  type Difference,
  differenceOf,
  isSame,
  type KeptFile,
  patchesOf,
} from "./folderDifference.ts";
import { askGit, commitOf, failed, git, objectsIn, type Place, placeOf } from "./folderGit.ts";
import { countedIn, scratchIndex, treeOfNow } from "./folderPoints.ts";
import { isOfProject, refuseInner, runOf, type RunRepository } from "./folderRepository.ts";

/** A run with its project, and how git reads and writes for both without touching the project. */
export interface RunAndProject {
  readonly run: RunRepository;
  readonly project: Place;
  readonly env: NodeJS.ProcessEnv;
  /** The commit of the person that the run began on. */
  readonly parent: string;
}

/** The files of a branch, and what they say about the person's uncommitted changes. */
export interface BranchFiles extends RunAndProject {
  readonly tree: string;
  readonly files: readonly Difference[];
  readonly patches: ReadonlyMap<string, string | null>;
  /** Files in which uncommitted lines of the person go along. */
  readonly uncommitted: readonly string[];
  readonly leftOut: boolean;
}

/** Finds a run and its project, and refuses one of another project. */
export const findBoth = Effect.fn("combraton.branches.findBoth")(function* (
  folder: string,
  projectFolder: string,
) {
  const run = yield* runOf(folder);
  const project = yield* placeOf(projectFolder);
  if (!(yield* isOfProject(run, project))) {
    return yield* failed("This run belongs to another project, so it cannot become a branch here.");
  }
  const parent = yield* commitOf(run.top, `${run.start}^1`);
  // An agent can write into the repository of a run, so the person's own must have the commit too.
  if (parent === null || (yield* commitOf(project.top, parent)) === null) {
    return yield* failed("The commit that this run began on is not in your project any more.");
  }
  const env = yield* objectsIn(run.objects, [project.objects]);
  return { run, project, env, parent } satisfies RunAndProject;
});

const isPlain = (file: KeptFile | null): file is KeptFile =>
  file !== null && file.mode.startsWith("100");

/**
 * What the run did to a file, done to the person's committed one. `null` when git cannot take that
 * apart from what they had not committed.
 */
const onlyRuns = Effect.fnUntraced(function* (
  { run, env }: RunAndProject,
  persons: Difference,
  runs: Difference,
) {
  const [committed, begun, now] = [persons.from, runs.from, runs.to];
  if (!isPlain(committed) || !isPlain(begun) || !isPlain(now)) return null;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = yield* fs
    .makeTempDirectoryScoped({ prefix: "combraton-branch-" })
    .pipe(Effect.mapError((cause) => failed("There is no room for temporary files.", cause)));
  const call = { cwd: folder, env: { ...env, GIT_DIR: run.gitDir, GIT_WORK_TREE: folder } };
  const names = yield* Effect.forEach([committed, begun, now], ({ content }) =>
    // It writes the content as git has it. Any other way would change line ends or odd letters.
    Effect.map(git({ ...call, args: ["unpack-file", content] }), (name) => name.trim()),
  );
  const { exitCode } = yield* askGit({ ...call, args: ["merge-file", "--quiet", ...names] });
  if (exitCode !== 0) return null;
  const [merged = ""] = names;
  const args = ["hash-object", "-w", "--no-filters", "--", path.join(folder, merged)];
  const content = (yield* git({ ...call, args })).trim();
  return { mode: now.mode === begun.mode ? committed.mode : now.mode, content };
}, Effect.scoped);

/** One file of the branch. `isWhole` when it goes as the run has it, over uncommitted changes. */
interface Entry {
  readonly path: string;
  readonly file: KeptFile | null;
  readonly isWhole: boolean;
}

const entryOf = Effect.fnUntraced(function* (
  both: RunAndProject,
  persons: Difference | undefined,
  runs: Difference,
) {
  const { path, to } = runs;
  // What was removed holds no line of anybody.
  if (persons === undefined || to === null) return { path, file: to, isWhole: false };
  const file = yield* onlyRuns(both, persons, runs);
  return { path, file: file ?? to, isWhole: file === null } satisfies Entry;
});

const treeWith = Effect.fnUntraced(function* (
  { project, env, parent }: RunAndProject,
  entries: readonly Entry[],
) {
  const call = { cwd: project.top, env: { ...env, ...(yield* scratchIndex) } };
  yield* git({ ...call, args: ["read-tree", parent] });
  const nothing = "0".repeat(parent.length);
  const stdin = entries
    .map(({ path, file }) => `${file?.mode ?? "0"} ${file?.content ?? nothing}\t${path}\0`)
    .join("");
  const args = ["update-index", "-z", "--index-info"];
  yield* git({ ...call, args, stdin });
  return (yield* git({ ...call, args: ["write-tree"] })).trim();
}, Effect.scoped);

// Below this, two people write the same line by chance. A short secret such as `pw=1` is longer.
const SHORTEST = 3;
// A shorter one stands inside so many others that git looks for it as a whole line.
const SHORT = 8;
const MOST_LINES = 5000;

/** The new lines in a patch. Only a header stands before the first `@@`, and it looks like one too. */
const addedLines = (patch: string) => {
  let isHeader = true;
  return patch.split("\n").flatMap((line) => {
    if (line.startsWith("diff --git ")) isHeader = true;
    if (line.startsWith("@@ ")) isHeader = false;
    return !isHeader && line.startsWith("+") ? [line.slice(1)] : [];
  });
};

/** The words of a line. An agent that copies one often gives it other spaces at its ends. */
const wordsIn = (patch: string) =>
  addedLines(patch)
    .map((line) => line.trim())
    .filter((line) => line.length >= SHORTEST && /[\p{L}\p{N}]/u.test(line));

const asPattern = (line: string) =>
  `^[[:space:]]*${line.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}[[:space:]]*$`;

/** Those of these lines that stand in a file of the commit. Of very many, only the first are found. */
const linesOfCommit = Effect.fnUntraced(function* (
  { project, parent }: RunAndProject,
  lines: readonly string[],
) {
  const plain = ["--no-color", "--no-line-number", "--no-column", "-h", "-I"];
  const look = Effect.fnUntraced(function* (kind: "-F" | "-E", patterns: readonly string[]) {
    if (patterns.length === 0) return [];
    const args = ["grep", ...plain, kind, "-f", "-", parent, "--"];
    const stdin = patterns.slice(0, MOST_LINES).join("\n");
    const { exitCode, stdout, stderr } = yield* askGit({ cwd: project.top, args, stdin });
    // It gives every line that has one of them in it, and ends with 1 when there is none.
    if (exitCode > 1) return yield* failed("Git could not look for lines in your files.", stderr);
    return stdout.split("\n").map((line) => line.trim());
  });
  const [short, long] = [
    lines.filter((line) => line.length < SHORT),
    lines.filter((line) => line.length >= SHORT),
  ];
  return new Set([...(yield* look("-F", long)), ...(yield* look("-E", short.map(asPattern)))]);
});

/**
 * Finds uncommitted lines of the person in other files too: an agent can rename a file, or copy a part
 * of it. A line that also stands in the commit is no secret of theirs.
 */
const movedLines = Effect.fnUntraced(function* (
  both: RunAndProject,
  persons: readonly Difference[],
  files: readonly Difference[],
  patches: BranchFiles["patches"],
) {
  const { run, parent } = both;
  const theirs = [...(yield* patchesOf(run, parent, run.start, persons)).values()];
  const typed = new Set(theirs.flatMap((patch) => wordsIn(patch ?? "")));
  const contents = new Set(persons.flatMap(({ to }) => (to === null ? [] : [to.content])));
  const linesIn = (path: string) => wordsIn(patches.get(path) ?? "");
  const found = [...new Set(files.flatMap(({ path }) => linesIn(path)))].filter((line) =>
    typed.has(line),
  );
  const known = yield* linesOfCommit(both, found);
  const own = new Set(found.filter((line) => !known.has(line)));
  return files
    .filter(
      ({ path, to }) =>
        (to !== null && contents.has(to.content)) || linesIn(path).some((line) => own.has(line)),
    )
    .map(({ path }) => path);
});

/**
 * Git lets a file go when a folder of its name comes, and the other way round. One that the run never
 * touched would be gone from the branch, only because the person had not committed that yet.
 */
const refuseLost = Effect.fnUntraced(function* (
  files: readonly Difference[],
  entries: readonly Entry[],
) {
  const touched = new Set(entries.map(({ path }) => path));
  const lost = files.find(({ path }) => !touched.has(path));
  if (lost === undefined) return;
  return yield* failed(
    `The changes of this path do not fit onto your last commit: ${lost.path} is a file on one side and a folder on the other. Nothing was made. Commit your own changes, then press “Run it again” and take the changes of that run.`,
  );
});

/** Works out the files of the branch. New objects go into the run's repository, and nowhere else. */
export const branchFiles = Effect.fn("combraton.branches.branchFiles")(function* (
  both: RunAndProject,
) {
  const { run, parent } = both;
  const now = yield* treeOfNow(run);
  yield* refuseInner(run, now);
  const counts = yield* countedIn(run);
  const persons = yield* differenceOf(run, parent, run.start);
  const theirs = new Map(persons.filter(counts).map((file) => [file.path, file]));
  const runs = (yield* differenceOf(run, run.start, now)).filter(counts);
  const entries = yield* Effect.forEach(runs, (file) => entryOf(both, theirs.get(file.path), file));
  const tree = yield* treeWith(both, entries);
  const files = yield* differenceOf(run, parent, tree);
  yield* refuseLost(files, entries);
  const patches = yield* patchesOf(run, parent, tree, files);
  const whole = new Set(entries.filter(({ isWhole }) => isWhole).map(({ path }) => path));
  const moved = new Set(yield* movedLines(both, persons, files, patches));
  const isIn = (path: string) => whole.has(path) || moved.has(path);
  const made = new Map(files.map((file) => [file.path, file.to]));
  const isLeftOut = ({ path, from, to }: Difference) =>
    !whole.has(path) && !isSame(made.has(path) ? (made.get(path) ?? null) : from, to);
  return {
    ...both,
    tree,
    files,
    patches,
    uncommitted: files.map(({ path }) => path).filter(isIn),
    leftOut: [...theirs.values()].some(isLeftOut),
  } satisfies BranchFiles;
});
