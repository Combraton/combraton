// The files of git submodules in the folder of a run: copies to read and to run, and no part of the
// work. Git keeps only the name of a submodule, so nothing here ever goes back to the person.
// oxlint-disable effecttsgo/node-builtin-import -- only Node's copy keeps relative links as they are
import * as NodeFSP from "node:fs/promises";

import type { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import type * as VcsProcess from "../vcs/VcsProcess.ts";
import { seenFrom } from "./folderDifference.ts";
import { hasCode, hasRealFolders, lookAt } from "./folderDisk.ts";
import { askGit, failed, git, gitNames, type Place } from "./folderGit.ts";
import { runOf } from "./folderRepository.ts";

const listFile = "combraton-submodules";

/** A git submodule of a project. */
export interface Submodule {
  /** The name in `.gitmodules`, which is mostly the path. */
  readonly name: string;
  readonly path: string;
  /** The line of git for it, with the commit that the person has there. */
  readonly entry: string;
}

const nulls = (names: readonly string[]) => names.map((name) => `${name}\0`).join("");
const pathIn = (line: string) => line.slice(line.indexOf("\t") + 1);
const isRepository = (line: string) => line.startsWith("160000 ");

const repositoriesIn = (place: Place, tree: string) =>
  Effect.map(gitNames({ cwd: place.top, args: ["ls-tree", "-r", "-z", tree] }), (lines) =>
    lines.filter(isRepository),
  );

/**
 * The submodules of a project, from the files that a run starts with. It refuses any other repository
 * inside: `.gitmodules` does not know it, so it is there by mistake, or it has nothing to do with the
 * project.
 */
export const findSubmodules = Effect.fn("combraton.folders.findSubmodules")(function* (
  run: Place,
  start: string,
  /** The last commit, which says what the person has to do about another repository. */
  committed: string,
) {
  const entries = yield* repositoriesIn(run, start);
  if (entries.length === 0) return [];
  const paths = ["--null", "--get-regexp", "^submodule\\..*\\.path$"];
  const args = ["config", "--blob", `${start}:.gitmodules`, ...paths];
  const names = new Map(
    (yield* askGit({ cwd: run.top, args })).stdout.split("\0").map((line) => {
      const [key = "", path = ""] = line.split("\n");
      return [path.replace(/\/$/, ""), key.slice("submodule.".length, -".path".length)];
    }),
  );
  const submodules: Submodule[] = [];
  for (const entry of entries) {
    const path = pathIn(entry);
    const name = names.get(path);
    if (name === undefined) return yield* refuseOther(run, path, committed);
    submodules.push({ name, path, entry });
  }
  return submodules;
});

const refuseOther = Effect.fnUntraced(function* (run: Place, path: string, committed: string) {
  const isCommitted = (yield* repositoriesIn(run, committed)).some((line) => pathIn(line) === path);
  const how = isCommitted
    ? "Let git forget and ignore it (git rm --cached, then .gitignore), and commit that,"
    : "Let git ignore it (.gitignore),";
  return yield* failed(
    `There is another git repository in ${path}, and it is no submodule. Git keeps none of its files here, so a run would miss them. ${how} or make it a submodule (git submodule add). When git ignores it, you can tick it to give a run a copy.`,
  );
});

/** What is checked out in a repository: its own files, also those in no commit, but no ignored ones. */
const filesIn: (
  top: string,
  name: string,
) => Effect.Effect<readonly string[], RunnerError, VcsProcess.VcsProcess> = Effect.fn(
  "combraton.folders.filesIn",
)(function* (top, name) {
  const isThere = yield* onDisk(() => lookAt(`${top}/${name}/.git`));
  if (isThere === null) return [];
  const call = {
    cwd: `${top}/${name}`,
    trouble: `Git could not read the files of the submodule ${name}.`,
  };
  const kept = yield* gitNames({ ...call, args: ["ls-files", "--stage", "-z"] });
  const others = ["ls-files", "--others", "--exclude-standard", "-z"];
  const open = yield* gitNames({ ...call, args: others });
  const inner = [
    ...kept.filter(isRepository).map(pathIn),
    // Git ends only the name of a repository with a slash here.
    ...open.filter((path) => path.endsWith("/")).map((path) => path.slice(0, -1)),
  ];
  const files = [
    ...kept.filter((line) => !isRepository(line)).map(pathIn),
    ...open.filter((path) => !path.endsWith("/")),
  ];
  const deeper = yield* Effect.forEach(new Set(inner), (path) => filesIn(top, `${name}/${path}`));
  return [...new Set(files.map((path) => `${name}/${path}`)), ...deeper.flat()];
});

const onDisk = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({
    try: work,
    catch: (cause) => failed("The files of a submodule could not be read.", cause),
  });

/** Copies one file or link as it is now. It says whether it was a link. */
const copyFile = async (from: string, to: string, path: string) => {
  // Behind a link are files that git did not name.
  if (!(await hasRealFolders(from, path))) return false;
  const found = await lookAt(`${from}/${path}`);
  if (!found?.isFile() && !found?.isSymbolicLink()) return false;
  await NodeFSP.cp(`${from}/${path}`, `${to}/${path}`, {
    preserveTimestamps: true,
    verbatimSymlinks: true,
    mode: NodeFSP.constants.COPYFILE_FICLONE,
  }).catch((error: unknown) => {
    // The person may have deleted it since git named it.
    if (!hasCode(error, "ENOENT")) throw error;
  });
  return found.isSymbolicLink();
};

/** What git needs to compare the files of one submodule in a run with those that it began with. */
const callFor = Effect.fnUntraced(function* (run: Place, path: string, at: number) {
  const names = [
    "config",
    "--null",
    "--name-only",
    "--get-regexp",
    "^filter\\..*\\.(clean|process)$",
  ];
  const { stdout } = yield* askGit({ cwd: run.top, args: names });
  const filters = stdout.split("\0").filter((name) => name !== "");
  // Bytes are enough to tell a change, and a filter such as the one of Git LFS keeps files elsewhere.
  const noFilters = filters.flatMap((name) => {
    const filter = name.slice(0, name.lastIndexOf("."));
    return ["-c", `${name}=`, "-c", `${filter}.required=false`];
  });
  const cwd = `${run.top}/${path}`;
  const GIT_INDEX_FILE = `${run.gitDir}/${listFile}-${at}`;
  return { noFilters, cwd, env: { GIT_DIR: run.gitDir, GIT_WORK_TREE: cwd, GIT_INDEX_FILE } };
});

/** Remembers how these files of a submodule are now, without a copy of what is in them. */
const remember = Effect.fnUntraced(function* (
  { noFilters, ...call }: Effect.Success<ReturnType<typeof callFor>>,
  names: readonly string[],
) {
  const isLink = (name: string) =>
    onDisk(async () => (await lookAt(`${call.cwd}/${name}`))?.isSymbolicLink() === true);
  const links = new Set(yield* Effect.filter(names, isLink, { concurrency: 16 }));
  const args = ["-z", "--add", "--remove", "--stdin"];
  const files = nulls(names.filter((name) => !links.has(name)));
  yield* git({
    ...call,
    args: [...noFilters, "update-index", "--info-only", ...args],
    stdin: files,
  });
  // Git compares a link with the text that it kept, and not only with its sum.
  yield* git({ ...call, args: ["update-index", ...args], stdin: nulls([...links]) });
});

const newIn = Effect.fnUntraced(function* ({
  noFilters,
  ...call
}: Effect.Success<ReturnType<typeof callFor>>) {
  const kinds = ["--modified", "--others", "--exclude-standard"];
  return yield* gitNames({ ...call, args: [...noFilters, "ls-files", ...kinds, "-z"] });
});

/**
 * Copies the files of the submodules into the folder of a run, as the person has them now. One that is
 * not checked out stays an empty folder. It gives the links in the copies, which must not lead out.
 */
export const copySubmodules = Effect.fn("combraton.folders.copySubmodules")(function* (
  project: Place,
  run: Place,
  submodules: readonly Submodule[],
) {
  if (submodules.length === 0) return [];
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const list = nulls(submodules.map((one) => one.path));
  yield* fs.writeFileString(path.join(run.gitDir, listFile), list);
  // So that git in the run shows no change where the person has another commit than the project.
  const entries = nulls(submodules.map(({ entry }) => entry));
  yield* git({ cwd: run.top, args: ["update-index", "-z", "--index-info"], stdin: entries });
  const links: string[] = [];
  for (const [at, submodule] of submodules.entries()) {
    yield* fs.makeDirectory(path.join(run.top, submodule.path), { recursive: true });
    const files = yield* filesIn(project.top, submodule.path);
    if (files.length === 0) continue;
    const copy = (file: string) =>
      Effect.tryPromise({
        try: () => copyFile(project.top, run.top, file),
        catch: (cause) => failed(`This file could not be copied: ${file}`, cause),
      });
    links.push(...(yield* Effect.filter(files, copy, { concurrency: 16 })));
    // `git submodule update` stops at a folder with files, and it would write over the person's changes.
    const off = [`submodule.${submodule.name}.update`, "none"];
    yield* git({ cwd: run.top, args: ["config", ...off] });
    const names = files.map((file) => file.slice(submodule.path.length + 1));
    yield* remember(yield* callFor(run, submodule.path, at), names);
  }
  return links;
});

/** The submodules whose files a run has as copies, by their paths from the top of the project. */
const submodulesOf = Effect.fn("combraton.folders.submodulesOf")(
  function* (run: Place) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(run.gitDir, listFile);
    if (!(yield* fs.exists(file))) return [];
    return (yield* fs.readFileString(file)).split("\0").filter((name) => name !== "");
  },
  Effect.mapError((cause) => failed("The list of submodules could not be read.", cause)),
);

/** The submodules of a run as seen from the folder that it works in. */
export const submodulesSeen = Effect.fn("combraton.folders.submodulesSeen")(function* (
  folder: string,
) {
  const run = yield* runOf(folder);
  return (yield* submodulesOf(run)).map((path) => seenFrom(run, path));
});

/** What the command that prepares a run did in submodules is no change of an agent. */
export const acceptPrepared = Effect.fn("combraton.folders.acceptPrepared")(function* (
  folder: string,
) {
  const run = yield* runOf(folder);
  for (const [at, path] of (yield* submodulesOf(run)).entries()) {
    if ((yield* onDisk(() => lookAt(`${run.top}/${path}`)))?.isDirectory() !== true) continue;
    const call = yield* callFor(run, path, at);
    yield* remember(
      call,
      (yield* newIn(call)).map((name) => name.replace(/\/$/, "")),
    );
  }
});

/** The submodules in which a run changed something, also when it removed one. */
export const changedSubmodules = Effect.fn("combraton.folders.changedSubmodules")(function* (
  run: Place,
) {
  const changed: string[] = [];
  for (const [at, path] of (yield* submodulesOf(run)).entries()) {
    const isThere = (yield* onDisk(() => lookAt(`${run.top}/${path}`)))?.isDirectory() === true;
    if (isThere && (yield* newIn(yield* callFor(run, path, at))).length === 0) continue;
    changed.push(path);
  }
  return changed;
});
