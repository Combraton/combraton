// Real repositories for the tests of the run folders, and a way to prove that nothing in one changed.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at modes, links and bytes themselves
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { type NewRunFolder, RunFolders } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { layerFromPath } from "./database.ts";
import { asGit } from "./folderCopy.ts";
import { layerRunFolders } from "./folders.ts";

// The setup of all server tests tells git to look at no file mode, and a run must keep the modes.
process.env.GIT_CONFIG_COUNT = "0";
// Nor do the settings of the person whose computer runs the tests count. Those of the whole computer
// do: on Windows they say that Git may make links.
process.env.GIT_CONFIG_GLOBAL = NodePath.join(import.meta.dirname, "folderTestkit.gitconfig");

/** Removes a folder at the end. Windows refuses that for as long as a program that ends works in it. */
export const removeAtEnd = (folder: string) =>
  Effect.addFinalizer(() =>
    Effect.promise(() =>
      NodeFS.promises.rm(folder, { recursive: true, force: true, maxRetries: 10 }),
    ),
  );

const layerConfig = (data: string | { readonly prefix: string }) => {
  const layer = ServerConfig.layerTest(process.cwd(), data);
  // The next start of the app needs a folder that the test gave.
  if (typeof data === "string") return layer;
  const removed = Effect.flatMap(ServerConfig.ServerConfig, ({ baseDir }) => removeAtEnd(baseDir));
  return Layer.effectDiscard(removed).pipe(Layer.provideMerge(layer));
};

/** The real service with its data in this folder, or in a new one that begins like this. */
export const layerFoldersIn = (data: string | { readonly prefix: string }) =>
  layerRunFolders.pipe(
    Layer.provideMerge(layerFromPath(":memory:")),
    Layer.provideMerge(VcsProcess.layer),
    Layer.provideMerge(layerConfig(data)),
    Layer.provideMerge(NodeServices.layer),
  );

/** The real service with a data folder and a database of its own. */
export const layerFolders = layerFoldersIn({ prefix: "run folders é " });

/** Whether a process killed itself hard. Windows knows no signals, only a number. */
export const wasKilled = ({ signal, status }: NodeChildProcess.SpawnSyncReturns<string>) =>
  onWindows ? status === 1 : signal === "SIGKILL";

type FilesModule = typeof NodeFS.promises;

/** Does something else than Node's own `rename` or `link`, until the test ends. */
export const instead = Effect.fn("instead")(function* <
  K extends "rename" | "link" | "unlink" | "readFile" | "rm" | "chmod",
>(name: K, make: (real: FilesModule[K]) => FilesModule[K]) {
  const real = NodeFS.promises[name];
  const use = (what: FilesModule[K]) =>
    Effect.sync(() => {
      NodeFS.promises[name] = what;
      NodeModule.syncBuiltinESMExports();
    });
  yield* Effect.acquireRelease(use(make(real)), () => use(real));
});

/** Runs git as an agent or a person would, and gives also a failure. */
export const tryGit = Effect.fn("tryGit")(function* (cwd: string, ...args: readonly string[]) {
  const processes = yield* VcsProcess.VcsProcess;
  const env = { GIT_OPTIONAL_LOCKS: "0" };
  const call = { operation: "test", command: "git", cwd, args, env };
  return yield* processes.run({ ...call, allowNonZeroExit: true });
});

/** Runs git and gives its output. The test ends when git fails. */
export const git = Effect.fn("git")(function* (cwd: string, ...args: readonly string[]) {
  const { exitCode, stdout, stderr } = yield* tryGit(cwd, ...args);
  if (exitCode !== 0) return yield* Effect.die(new Error(`git ${args.join(" ")}: ${stderr}`));
  return stdout;
});

/** All branches of the remote with their commits. */
export const readRemote = (remote: string) =>
  git(NodePath.dirname(remote), `--git-dir=${remote}`, "for-each-ref");

/** Writes a file and the folders above it. */
export const write = (folder: string, name: string, content: string | Uint8Array) => {
  const file = NodePath.join(folder, name);
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  NodeFS.writeFileSync(file, content);
};

/** The text of a file, or `null` when it is not there. */
export const read = (folder: string, name: string) => {
  const file = NodePath.join(folder, name);
  return NodeFS.existsSync(file) ? NodeFS.readFileSync(file, "utf8") : null;
};

/** Every file below a folder with its SHA-256 and mode, and every link with its target. */
export const readFiles = (folder: string) => {
  const files: Record<string, string> = {};
  const walk = (below: string) => {
    for (const entry of NodeFS.readdirSync(NodePath.join(folder, below), { withFileTypes: true })) {
      const name = NodePath.posix.join(below, entry.name);
      const file = NodePath.join(folder, name);
      if (name === ".git") continue;
      if (entry.isDirectory()) walk(name);
      else if (entry.isSymbolicLink()) files[name] = `link to ${asGit(NodeFS.readlinkSync(file))}`;
      else {
        const hash = NodeCrypto.createHash("sha256").update(NodeFS.readFileSync(file));
        files[name] = `${(NodeFS.statSync(file).mode & 0o777).toString(8)} ${hash.digest("hex")}`;
      }
    }
  };
  walk("");
  return files;
};

/** The sum and mode of every file below a folder, also of those in every `.git`. */
export const sumsOf = (folder: string) => {
  const sums: Record<string, string> = {};
  for (const path of NodeFS.readdirSync(folder, { recursive: true, encoding: "utf8" })) {
    const [name, file] = [asGit(path), NodePath.join(folder, path)];
    const found = NodeFS.lstatSync(file);
    if (found.isDirectory()) sums[name] = "folder";
    else if (found.isSymbolicLink()) sums[name] = `link to ${NodeFS.readlinkSync(file)}`;
    else {
      const hash = NodeCrypto.createHash("sha256").update(NodeFS.readFileSync(file));
      sums[name] = `${found.mode} ${hash.digest("hex")}`;
    }
  }
  return sums;
};

/** What is different between two sums, by name only. */
export const namesChanged = (one: Record<string, string>, other: Record<string, string>) =>
  [...new Set([...Object.keys(one), ...Object.keys(other)])]
    .filter((name) => one[name] !== other[name])
    .toSorted();

/** The only thing that `run-1` writes into the person's repository. */
export const pins = ["", "/runs", "/runs/run-1"].map((name) => `.git/refs/combraton${name}`);

/** Everything that must not change in a person's folder: files, index, settings, branches, stashes. */
export const readProject = Effect.fn("readProject")(function* (folder: string) {
  const files = readFiles(folder);
  const bytes = (name: string) => NodeFS.readFileSync(NodePath.join(folder, ".git", name), "hex");
  const [index, config] = [bytes("index"), bytes("config")];
  const names = ["refs/heads", "refs/remotes", "refs/tags", "refs/stash"];
  return {
    files,
    index,
    config,
    head: bytes("HEAD"),
    commit: yield* git(folder, "rev-parse", "HEAD"),
    branches: yield* git(folder, "for-each-ref", ...names),
    status: yield* git(folder, "status", "--porcelain=v2", "--branch", "--untracked-files=all"),
  };
});

/** A repository with one commit of some files, and a remote that is a folder beside it. */
export const makeProject = Effect.fn("makeProject")(function* (prefix = "a project é ") {
  const fs = yield* FileSystem.FileSystem;
  const parent = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix }));
  yield* removeAtEnd(parent);
  const folder = NodePath.join(parent, "home");
  const remote = NodePath.join(parent, "remote.git");
  yield* git(parent, "init", "--quiet", "--bare", "-b", "main", remote);
  yield* git(parent, "init", "--quiet", "-b", "main", folder);
  yield* git(folder, "config", "user.name", "A Person");
  yield* git(folder, "config", "user.email", "person@example.com");
  yield* git(folder, "remote", "add", "origin", remote);
  write(folder, ".gitignore", ".env\nnode_modules/\n*.log\n");
  for (const name of ["changed", "staged", "deleted", "kept", "src/deep ü/inner"]) {
    write(folder, `${name}.txt`, `${name}\nsecond line\n`);
  }
  yield* git(folder, "add", "--all");
  yield* git(folder, "commit", "--quiet", "-m", "First");
  yield* git(folder, "push", "--quiet", "-u", "origin", "main");
  return { folder, remote, parent };
});

/** Makes a link and the folders above it. */
export const link = (folder: string, name: string, target: string) => {
  const place = NodePath.join(folder, name);
  NodeFS.mkdirSync(NodePath.dirname(place), { recursive: true });
  NodeFS.symlinkSync(target, place);
};

/** A project, and real files beside it that no run may touch. */
export const makeOutside = Effect.gen(function* () {
  const { folder, parent } = yield* makeProject();
  const outside = NodePath.join(parent, "outside");
  write(outside, "real/a.txt", "real\n");
  write(outside, "real/deep/b.txt", "deep\n");
  write(outside, "secrets.env", "SECRET=1\n");
  return { folder, outside };
});

/** The names of the settings that a repository has of its own. Git changes none that is there twice. */
export const settingsOf = Effect.fn("settingsOf")(function* (folder: string) {
  const names = yield* git(folder, "config", "--local", "--name-only", "--list");
  return names.trim().split("\n");
});

/** Runs a command in a folder, as a step of a run does. */
export const runIn = (folder: string, command: string) =>
  NodeChildProcess.execFileSync("sh", ["-c", command], { cwd: folder });

/** One changed, one staged, one deleted, one untracked and one ignored file. */
export const makeEdits = Effect.fn("makeEdits")(function* (folder: string) {
  write(folder, "changed.txt", "changed by the person\n");
  write(folder, "staged.txt", "staged by the person\n");
  yield* git(folder, "add", "staged.txt");
  NodeFS.rmSync(NodePath.join(folder, "deleted.txt"));
  write(folder, "untracked é.txt", "never committed\n");
  write(folder, ".env", "SECRET=1\n");
});

/** Makes the folder of a run from the person's files, or as the test wants it. */
export const makeRun = Effect.fn("makeRun")(function* (
  projectFolder: string,
  change: Partial<NewRunFolder> = {},
) {
  const folders = yield* RunFolders;
  const plain = { runId: "run-1", copyFiles: [], prepareCommand: null, from: null };
  return yield* folders.create({ ...plain, projectFolder, ...change });
});

/** Merges as a person does, who looks at the list of changes and then presses Merge. */
export const mergeSeen = Effect.fn("mergeSeen")(function* (merge: {
  readonly folder: string;
  readonly projectFolder: string;
}) {
  const folders = yield* RunFolders;
  const { state } = yield* folders.changes(merge.folder);
  return yield* folders.mergeInto({ ...merge, seen: state });
});
