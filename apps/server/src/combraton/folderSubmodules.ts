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
import { acceptFetched } from "./folderFetched.ts";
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

/** What is checked out in a submodule. All names are from the top of the project. */
interface CheckedOut {
  /** The files, also those in no commit and those of a repository inside, but no ignored ones. */
  readonly files: readonly string[];
  /** The repository itself, and those inside it. */
  readonly repositories: readonly string[];
}

const filesIn: (
  top: string,
  name: string,
) => Effect.Effect<CheckedOut, RunnerError, VcsProcess.VcsProcess> = Effect.fn(
  "combraton.folders.filesIn",
)(function* (top, name) {
  const isThere = yield* onDisk(() => lookAt(`${top}/${name}/.git`));
  if (isThere === null) return { files: [], repositories: [] };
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
  const own = new Set(files.map((path) => `${name}/${path}`));
  return {
    files: [...own, ...deeper.flatMap((one) => one.files)],
    repositories: [name, ...deeper.flatMap((one) => one.repositories)],
  };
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

// A repository without files, because the run's own has rules that hide its copies. `/vendor` there
// would also hide a folder `vendor` in the submodule `vendor`.
const compareIn = (run: Place) => `${run.gitDir}/${listFile}.git`;

/** What git needs to compare the files of one submodule in a run with those that it began with. */
const callFor = Effect.fnUntraced(function* (run: Place, path: string, at: number) {
  const cwd = `${run.top}/${path}`;
  const GIT_INDEX_FILE = `${run.gitDir}/${listFile}-${at}`;
  const env = { GIT_DIR: compareIn(run), GIT_WORK_TREE: cwd, GIT_INDEX_FILE };
  const kinds = "^filter\\..*\\.(clean|process)$";
  const args = ["config", "--null", "--name-only", "--get-regexp", kinds];
  const { stdout } = yield* askGit({ cwd, env, args });
  const filters = stdout.split("\0").filter((name) => name !== "");
  // Bytes are enough to tell a change, and a filter such as the one of Git LFS keeps files elsewhere.
  const noFilters = filters.flatMap((name) => {
    const filter = name.slice(0, name.lastIndexOf("."));
    return ["-c", `${name}=`, "-c", `${filter}.required=false`];
  });
  return { noFilters, cwd, env };
});

/** Remembers how these files of a submodule are now, without a copy of what is in them. */
const remember = Effect.fnUntraced(function* (
  { noFilters, ...call }: Effect.Success<ReturnType<typeof callFor>>,
  names: readonly string[],
) {
  const look = (name: string) =>
    Effect.map(
      onDisk(() => lookAt(`${call.cwd}/${name}`)),
      (found) => ({ name, found }),
    );
  // Where a folder is in place of a file now, git has names for what is in it.
  const now = (yield* Effect.forEach(names, look, { concurrency: 16 })).filter(
    ({ found }) => found?.isDirectory() !== true,
  );
  const links = now.filter(({ found }) => found?.isSymbolicLink()).map(({ name }) => name);
  const others = now.filter(({ found }) => !found?.isSymbolicLink()).map(({ name }) => name);
  const args = ["-z", "--add", "--remove", "--replace", "--stdin"];
  yield* git({
    ...call,
    args: [...noFilters, "update-index", "--info-only", ...args],
    stdin: nulls(others),
  });
  // Git compares a link with the text that it kept, and not only with its sum.
  yield* git({ ...call, args: ["update-index", ...args], stdin: nulls(links) });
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
  const init = ["init", "--quiet", "--bare", "--template=", compareIn(run)];
  yield* git({ cwd: run.top, args: init });
  const links: string[] = [];
  for (const [at, submodule] of submodules.entries()) {
    yield* fs.makeDirectory(path.join(run.top, submodule.path), { recursive: true });
    const { files } = yield* filesIn(project.top, submodule.path);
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

/**
 * What the command that prepares a run did in submodules is no change of an agent. One that it fetched
 * is a repository of its own, so an agent must not be able to push from there either.
 */
export const acceptPrepared = Effect.fn("combraton.folders.acceptPrepared")(function* (
  folder: string,
) {
  const run = yield* runOf(folder);
  for (const [at, path] of (yield* submodulesOf(run)).entries()) {
    if ((yield* onDisk(() => lookAt(`${run.top}/${path}`)))?.isDirectory() !== true) continue;
    const { files, repositories } = yield* filesIn(run.top, path);
    yield* acceptFetched(
      run,
      repositories.map((name) => `${run.top}/${name}`),
    );
    const call = yield* callFor(run, path, at);
    // Git gives a repository inside only by its name, with a slash at the end.
    const others = (yield* newIn(call)).filter((name) => !name.endsWith("/"));
    yield* remember(call, [...others, ...files.map((file) => file.slice(path.length + 1))]);
  }
});

/** The folders of all submodules in a run that are repositories of their own, as a command left them. */
export const fetchedIn = Effect.fn("combraton.folders.fetchedIn")(function* (run: Place) {
  const inside = yield* Effect.forEach(yield* submodulesOf(run), (path) => filesIn(run.top, path));
  return inside.flatMap(({ repositories }) => repositories).map((name) => `${run.top}/${name}`);
});

/**
 * The submodules in which a run changed something, also when it removed one, as seen from the folder
 * that it works in.
 */
export const changedSubmodules = Effect.fn("combraton.folders.changedSubmodules")(function* (
  run: Place,
) {
  const changed: string[] = [];
  for (const [at, path] of (yield* submodulesOf(run)).entries()) {
    const isThere = (yield* onDisk(() => lookAt(`${run.top}/${path}`)))?.isDirectory() === true;
    if (isThere && (yield* newIn(yield* callFor(run, path, at))).length === 0) continue;
    changed.push(path);
  }
  return changed.map((path) => seenFrom(run, path));
});
