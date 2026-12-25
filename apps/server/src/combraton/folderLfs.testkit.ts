// A project with large files in Git LFS, and what the tests need to look at them.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at the bytes themselves
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { git, makeProject, write } from "./folderTestkit.ts";

/** A test that needs the program git-lfs. */
export const withLfs = it.live.skipIf(
  NodeChildProcess.spawnSync("git-lfs", ["version"]).status !== 0,
);

/** How each small text begins that git has in place of a large file. */
export const smallText = "version https://git-lfs.github.com/spec/v1\n";

/** The line by which a project gives its `.bin` files to Git LFS. */
export const binInLfs = "*.bin filter=lfs diff=lfs merge=lfs -text\n";

/** A new large file. */
export const large = () => NodeCrypto.randomBytes(300_000);

/** The bytes of a file. */
export const bytesOf = (folder: string, name: string) =>
  NodeFS.readFileSync(NodePath.join(folder, name));

/** Gives a variable of this process a value. What it gives back undoes that. */
const giveVariable = (name: string, value: string) => () => {
  const before = process.env[name];
  process.env[name] = value;
  return () => {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  };
};

/** Gives a variable of this process another value until the test ends. */
export const setVariable = (name: string, value: string) =>
  Effect.acquireRelease(Effect.sync(giveVariable(name, value)), Effect.sync);

/** Where programs are looked for when those in this folder come first. */
export const pathWith = (folder: string) => [folder, process.env.PATH].join(NodePath.delimiter);

/**
 * A project whose `.bin` files are in Git LFS. As after `git lfs install` for a whole account, it has
 * no hook and no setting of Git LFS of its own, and Git LFS would like to write both.
 */
export const makeWithLfs = Effect.gen(function* () {
  const { folder: home } = yield* makeProject();
  for (const [name, command] of [
    ["clean", "git-lfs clean -- %f"],
    ["smudge", "git-lfs smudge -- %f"],
    ["process", "git-lfs filter-process"],
    ["required", "true"],
  ] as const) {
    yield* git(home, "config", `filter.lfs.${name}`, command);
  }
  write(home, ".gitattributes", binInLfs);
  for (const name of ["same", "edited", "changed", "removed"]) write(home, `${name}.bin`, large());
  yield* git(home, "add", "--all");
  yield* git(home, "commit", "--quiet", "-m", "Large files");
  NodeFS.rmSync(NodePath.join(home, ".git/hooks"), { recursive: true, force: true });
  yield* git(home, "config", "--unset", "lfs.repositoryformatversion");
  write(home, "edited.bin", large());
  write(home, "new.bin", large());
  return home;
});

/** Makes two large files into those that the person never downloaded, with only their small texts. */
export const neverDownload = Effect.fn("neverDownload")(function* (home: string) {
  const names = ["same.bin", "changed.bin"];
  for (const name of names) write(home, name, yield* git(home, "show", `:${name}`));
  yield* git(home, "add", ...names);
  NodeFS.rmSync(NodePath.join(home, ".git/lfs"), { recursive: true });
});
