// A run's folder is a small repository of its own. It borrows the objects of the person's repository,
// so nothing large is copied, and it has settings of its own, so pushing can be off only there.
import { RunnerError, START_POINT } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";

import {
  alternatesLine,
  askGit,
  commitOf,
  failed,
  git,
  gitNames,
  isBorrowed,
  largeFileSettings,
  largeFilesOf,
  type Place,
  placeOf,
} from "./folderGit.ts";
import { isBelow } from "./folderLinks.ts";

const alternatesOf = (run: Place) => `${run.objects}/info/alternates`;
const stagedFile = "combraton-staged";

/** The repository of a run, and the commit that holds the files it started with. */
export interface RunRepository extends Place {
  readonly start: string;
}

/** The commit a run started with, or `null` when this is no folder of a run. */
export const startOf = (place: Place) => commitOf(place.top, START_POINT);

/** Finds the run's repository of a folder. */
export const runOf = Effect.fn("combraton.folders.runOf")(function* (folder: string) {
  const place = yield* placeOf(folder);
  const start = yield* startOf(place);
  if (start !== null) return { ...place, start } satisfies RunRepository;
  return yield* new RunnerError({ why: "notFound", message: "This is no folder of a run." });
});

/** What the person had staged when the run began, as git said it then. */
export const stagedAtStart = Effect.fn("combraton.folders.stagedAtStart")(function* (run: Place) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fs
    .readFileString(path.join(run.gitDir, stagedFile))
    .pipe(Effect.orElseSucceed(() => ""));
  return text.split("\0").filter((part) => part !== "");
});

/** Keeps the start of a run in its repository, where every later path finds it. */
export const keepStart = Effect.fn("combraton.folders.keepStart")(function* (
  run: Place,
  start: string,
  staged: readonly string[],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* git({ cwd: run.top, args: ["update-ref", START_POINT, start] });
  yield* fs.writeFileString(path.join(run.gitDir, stagedFile), staged.join("\0"));
});

/** Holds on to the person's commit, so that git never throws away objects that the run borrows. */
export const pinCommit = (project: Place, runId: string, commit: string) =>
  git({ cwd: project.top, args: ["update-ref", `refs/combraton/runs/${runId}`, commit] });

/** The person's repository that a run came from, or `null` when nobody can say any more. */
export const projectOf = Effect.fn("combraton.folders.projectOf")(function* (runFolder: string) {
  const args = ["config", "--local", "combraton.project"];
  return yield* git({ cwd: runFolder, args }).pipe(
    Effect.map((stdout) => stdout.replace(/\n$/, "")),
    Effect.orElseSucceed(() => null),
  );
});

/** Whether a run borrows from this project. Any worktree of the same repository is fine. */
export const isOfProject = Effect.fn("combraton.folders.isOfProject")(
  function* (run: Place, project: Place) {
    const fs = yield* FileSystem.FileSystem;
    return isBorrowed(yield* fs.readFileString(alternatesOf(run)), project.objects);
  },
  Effect.mapError((cause) => failed("The project of this run could not be found.", cause)),
);

// Git waits a second for some locks. All merges stand still meanwhile, so the waiting is ours alone.
const withoutWaiting = ["-c", "core.packedRefsTimeout=0", "-c", "core.filesRefLockTimeout=0"];

/**
 * Takes the pin of a run out again. It does not matter when the repository is gone. The person's own
 * git can hold a lock just then, so it tries for about two seconds.
 */
export const unpinCommit = Effect.fn("combraton.folders.unpinCommit")(function* (
  project: string,
  runId: string,
) {
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(project).pipe(Effect.orElseSucceed(() => true)))) return;
  const ref = `refs/combraton/runs/${runId}`;
  yield* git({ cwd: project, args: [...withoutWaiting, "update-ref", "-d", ref] }).pipe(
    Effect.retry({
      times: 8,
      schedule: Schedule.spaced("200 millis"),
      while: ({ cause }) => `${cause}`.includes(".lock"),
    }),
    Effect.catch((error) =>
      Effect.logWarning("The commit that a run began with is still held", { error }),
    ),
  );
});

// The settings that decide which bytes git writes and which files it sees, and who commits.
const settingsToCopy =
  "^(core\\.(autocrlf|eol|filemode|symlinks|ignorecase|precomposeunicode|longpaths|attributesfile|excludesfile)|filter\\..*|user\\..*)$";

const inQuotes = (text: string) =>
  `"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n")}"`;

/** One setting as git writes it: `filter.lfs.clean` is `clean` in the section `[filter "lfs"]`. */
const settingText = (name: string, value: string) => {
  const [first, last] = [name.indexOf("."), name.lastIndexOf(".")];
  const middle = first === last ? "" : ` ${inQuotes(name.slice(first + 1, last))}`;
  return `[${name.slice(0, first)}${middle}]\n\t${name.slice(last + 1)} = ${inQuotes(value)}\n`;
};

type Setting = readonly [name: string, value: string];

/** The settings that git printed with `--null`. */
const settingsIn = (stdout: string) =>
  stdout
    .split("\0")
    .filter((line) => line !== "")
    .map((line): Setting => {
      const end = line.indexOf("\n");
      return end === -1 ? [line, "true"] : [line.slice(0, end), line.slice(end + 1)];
    });

const readSettings = Effect.fnUntraced(function* (project: Place) {
  const args = ["config", "--null", "--get-regexp", settingsToCopy];
  return settingsIn((yield* askGit({ cwd: project.top, args })).stdout);
});

/**
 * Adds settings to those that `git init` wrote. The computer, the person and the project can each have
 * set one. The last counts, and git refuses to change one that stands in the file twice.
 */
const addSettings = Effect.fnUntraced(function* (run: Place, added: readonly Setting[]) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const args = ["config", "--local", "--null", "--list"];
  const all = new Map([...settingsIn(yield* git({ cwd: run.top, args })), ...added]);
  const text = [...all].map(([name, value]) => settingText(name, value)).join("");
  yield* fs.writeFileString(path.join(run.gitDir, "config"), text);
});

// The address that git pushes to instead of any other. No program of git knows this kind.
const pushNowhere = "pushing-is-off-in-the-folder-of-a-run://";

const refusingHook = `#!/bin/sh
echo "Pushing is off in the folder of a run. The person merges and pushes." >&2
exit 1
`;

/**
 * Locks a repository in the folder of a run, for its settings. Two are for pushing: the address of
 * every normal push, and a hook where the person's rules win over it. The others are for Git LFS: it
 * sends no large files, and throws away none that lie in a store of the person's own.
 */
const makeLocks = Effect.fnUntraced(function* (gitDir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const hooks = path.join(gitDir, "hooks");
  yield* fs.makeDirectory(hooks, { recursive: true });
  yield* fs.writeFileString(path.join(hooks, "pre-push"), refusingHook, { mode: 0o755 });
  return [
    ["core.hooksPath", hooks],
    [`url.${pushNowhere}.pushInsteadOf`, ""],
    ["lfs.pushurl", ""],
    ["lfs.storage", largeFilesOf(gitDir)],
  ] satisfies Setting[];
});

const notLocked = "Pushing could not be turned off in a submodule.";

/** Locks a repository that is in the folder of a run already, such as a submodule. */
export const lockRepository = Effect.fn("combraton.folders.lockRepository")(
  function* (run: Place, folder: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const args = ["rev-parse", "--path-format=absolute", "--git-common-dir"];
    const gitDir = yield* fs.realPath((yield* git({ cwd: folder, args })).replace(/\n$/, ""));
    // A command can also bring in a worktree of a repository elsewhere, and that one is not ours.
    if (!isBelow(yield* fs.realPath(run.top), gitDir)) return;
    const file = path.join(gitDir, "config");
    const locks = yield* makeLocks(gitDir);
    for (const [name] of locks) {
      const args = ["config", "--file", file, "--unset-all", name];
      const { exitCode, stderr } = yield* askGit({ cwd: folder, args });
      // Git says 5 when the setting is not there.
      if (exitCode !== 0 && exitCode !== 5) return yield* failed(notLocked, stderr);
    }
    // At the end of the file ours also win over those of another file that it includes.
    const text = locks.map(([name, value]) => settingText(name, value)).join("");
    yield* fs.writeFileString(file, `\n${text}`, { flag: "a" });
  },
  Effect.catchTags({
    PlatformError: (cause) => Effect.fail(failed(notLocked, cause)),
  }),
);

const copyIfThere = Effect.fnUntraced(function* (from: string, to: string) {
  const fs = yield* FileSystem.FileSystem;
  if (yield* fs.exists(from)) yield* fs.copyFile(from, to);
});

/** The names of the person's branches and tags, so that an agent can compare with them. */
const readBranches = Effect.fnUntraced(function* (project: Place) {
  const format = "--format=%(if)%(symref)%(then)%(else)%(objectname) %(refname)%(end)";
  const kinds = ["refs/heads", "refs/remotes", "refs/tags"];
  const lines = yield* git({ cwd: project.top, args: ["for-each-ref", format, ...kinds] });
  return lines.split("\n").filter((line) => line !== "");
});

/** Makes the empty repository of a run in a folder that is not there yet. */
export const makeRepository = Effect.fn("combraton.folders.makeRepository")(
  function* (project: Place, top: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fs.makeDirectory(top, { recursive: true });
    const format = yield* git({ cwd: project.top, args: ["rev-parse", "--show-object-format"] });
    const kind = ["--template=", `--object-format=${format.trim()}`];
    yield* git({
      cwd: top,
      args: ["-c", "init.defaultRefFormat=files", "init", "--quiet", ...kind],
      env: { GIT_DEFAULT_REF_FORMAT: "files" },
    });
    const run = yield* placeOf(top);
    const theirs = path.dirname(project.objects);
    const info = path.join(run.gitDir, "info");
    yield* fs.makeDirectory(info, { recursive: true });
    yield* copyIfThere(path.join(theirs, "info", "exclude"), path.join(info, "exclude"));
    yield* copyIfThere(path.join(theirs, "info", "attributes"), path.join(info, "attributes"));
    yield* copyIfThere(path.join(theirs, "shallow"), path.join(run.gitDir, "shallow"));
    yield* fs.writeFileString(alternatesOf(run), alternatesLine(project.objects));
    const branches = yield* readBranches(project);
    yield* fs.writeFileString(path.join(run.gitDir, "packed-refs"), `${branches.join("\n")}\n`);
    const copied = yield* readSettings(project);
    const hasLargeFiles = copied.some(([name]) => name.startsWith("filter.lfs."));
    yield* addSettings(run, [
      ...copied,
      ...(hasLargeFiles ? [["filter.lfs.process", "git-lfs filter-process"] as const] : []),
      ...largeFileSettings,
      ...(yield* makeLocks(run.gitDir)),
      // Only git for Windows knows it. An agent uses git here too, and the folder lies deep.
      ["core.longpaths", "true"],
      ["combraton.project", project.top],
    ]);
    return run;
  },
  Effect.catchTags({
    PlatformError: (cause) =>
      Effect.fail(failed("The folder of the run could not be made.", cause)),
  }),
);

/** Copies commits with their files into a run's repository, as far as the pinned commit lacks them. */
export const copyCommits = Effect.fn("combraton.folders.copyCommits")(function* (
  run: Place,
  commits: readonly string[],
  pinned: string,
  env: NodeJS.ProcessEnv,
) {
  const stdin = `${commits.join("\n")}\n^${pinned}\n`;
  const args = ["pack-objects", "--revs", "--quiet", "--non-empty", `${run.objects}/pack/pack`];
  yield* git({ cwd: run.top, env, args, stdin });
  yield* git({ cwd: run.top, args: ["prune-packed", "--quiet"] });
});

/** The first repository inside a tree, or `null`. Git keeps only its name and none of its files. */
const findInner = Effect.fnUntraced(function* (place: Place, tree: string) {
  const files = yield* gitNames({ cwd: place.top, args: ["ls-tree", "-r", "-z", tree] });
  const inner = files.find((line) => line.startsWith("160000 "));
  return inner === undefined ? null : inner.slice(inner.indexOf("\t") + 1);
});

/** Refuses to go on when a run made a repository inside its folder, because a point would lack it. */
export const refuseInner = Effect.fn("combraton.folders.refuseInner")(function* (
  place: Place,
  tree: string,
) {
  const name = yield* findInner(place, tree);
  if (name === null) return;
  return yield* failed(
    `There is a git repository of its own in ${name}, and its files cannot be kept. Remove ${name}/.git and try again.`,
  );
});
