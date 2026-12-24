// Large files that Git LFS keeps beside git: they stay whole, and nothing of the person's changes.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at the bytes themselves
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  layerFolders,
  makeProject,
  makeRun,
  mergeSeen,
  namesChanged,
  pins,
  read,
  sumsOf,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const hasLfs = NodeChildProcess.spawnSync("git-lfs", ["version"]).status === 0;
const withLfs = it.live.skipIf(!hasLfs);

/** Lets programs in this folder be found first. What it gives takes that back. */
const putInPath = (folder: string) => () => {
  const before = process.env.PATH;
  process.env.PATH = `${folder}${NodePath.delimiter}${before}`;
  return () => {
    process.env.PATH = before;
  };
};
const large = () => NodeCrypto.randomBytes(300_000);
const bytesOf = (folder: string, name: string) => NodeFS.readFileSync(NodePath.join(folder, name));
const smallText = "version https://git-lfs.github.com/spec/v1\n";

/**
 * A project whose `.bin` files are in Git LFS. As after `git lfs install` for a whole account, it has
 * no hook and no setting of Git LFS of its own, and Git LFS would like to write both.
 */
const makeWithLfs = Effect.gen(function* () {
  const { folder: home } = yield* makeProject();
  for (const [name, command] of [
    ["clean", "git-lfs clean -- %f"],
    ["smudge", "git-lfs smudge -- %f"],
    ["process", "git-lfs filter-process"],
    ["required", "true"],
  ] as const) {
    yield* git(home, "config", `filter.lfs.${name}`, command);
  }
  write(home, ".gitattributes", "*.bin filter=lfs diff=lfs merge=lfs -text\n");
  for (const name of ["same", "edited", "changed", "removed"]) write(home, `${name}.bin`, large());
  yield* git(home, "add", "--all");
  yield* git(home, "commit", "--quiet", "-m", "Large files");
  NodeFS.rmSync(NodePath.join(home, ".git/hooks"), { recursive: true, force: true });
  yield* git(home, "config", "--unset", "lfs.repositoryformatversion");
  write(home, "edited.bin", large());
  write(home, "new.bin", large());
  return home;
});

withLfs(
  "gives a run whole files, brings whole files back, and writes nothing into the person's .git",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const home = yield* makeWithLfs;
      const before = sumsOf(home);
      expect(yield* folders.inspect(home)).toBe("ready");
      const { folder } = yield* makeRun(home);
      for (const name of ["same.bin", "edited.bin", "changed.bin", "new.bin"]) {
        expect(bytesOf(folder, name).equals(bytesOf(home, name))).toBe(true);
      }
      expect((yield* folders.changes(folder)).files).toEqual([]);
      const to = yield* folders.save(folder);
      const [changed, added] = [large(), large()];
      write(folder, "changed.bin", changed);
      write(folder, "more/added.bin", added);
      NodeFS.rmSync(NodePath.join(folder, "removed.bin"));
      yield* git(folder, "add", "--all");
      yield* git(folder, "commit", "--quiet", "-m", "By the agent");
      const merge = { folder, projectFolder: home };
      const risks = yield* folders.mergeRisks(merge);
      expect(risks).toEqual({ linesLost: [], filesLost: [], hasMovedOn: false });
      expect(namesChanged(before, sumsOf(home))).toEqual(pins);

      const files = ["changed.bin", "more/added.bin", "removed.bin"];
      expect(yield* mergeSeen(merge)).toEqual({ merged: true, files, kept: null });
      expect(bytesOf(home, "changed.bin").equals(changed)).toBe(true);
      expect(bytesOf(home, "more/added.bin").equals(added)).toBe(true);
      expect(namesChanged(before, sumsOf(home))).toEqual([...pins, "more", ...files].toSorted());
      yield* git(home, "add", "--all");
      expect(yield* git(home, "show", ":changed.bin")).toContain(smallText);

      const before2 = bytesOf(home, "same.bin");
      expect(yield* folders.restore({ folder, to })).toEqual(files);
      expect(bytesOf(folder, "same.bin").equals(before2)).toBe(true);
      expect(bytesOf(folder, "removed.bin").length).toBe(300_000);
      expect(NodeFS.existsSync(NodePath.join(folder, "more/added.bin"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "gives a second path the large files of the first one, also when the first folder is gone",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const home = yield* makeWithLfs;
      const { folder: first } = yield* makeRun(home);
      const [one, two] = [large(), large()];
      write(first, "edited.bin", one);
      write(first, "changed.bin", one);
      const from = yield* folders.save(first);
      const { folder } = yield* makeRun(home, { runId: "run-2", from });
      yield* folders.remove(first);
      expect(bytesOf(folder, "edited.bin").equals(one)).toBe(true);
      write(folder, "changed.bin", two);
      const before = sumsOf(home);
      const files = ["changed.bin", "edited.bin"];
      const merge = yield* mergeSeen({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files, kept: null });
      expect(bytesOf(home, "edited.bin").equals(one)).toBe(true);
      expect(bytesOf(home, "changed.bin").equals(two)).toBe(true);
      expect(namesChanged(before, sumsOf(home))).toEqual(files);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "works with files that were never downloaded, and brings a whole one over them",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const home = yield* makeWithLfs;
      const text = yield* git(home, "show", ":same.bin");
      const other = yield* git(home, "show", ":changed.bin");
      write(home, "same.bin", text);
      write(home, "changed.bin", other);
      yield* git(home, "add", "same.bin", "changed.bin");
      NodeFS.rmSync(NodePath.join(home, ".git/lfs"), { recursive: true });
      const { folder } = yield* makeRun(home);
      expect(read(folder, "same.bin")).toBe(text);
      expect((yield* folders.changes(folder)).files).toEqual([]);
      const whole = large();
      write(folder, "changed.bin", whole);
      const merge = yield* mergeSeen({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files: ["changed.bin"], kept: null });
      expect(bytesOf(home, "changed.bin").equals(whole)).toBe(true);
      expect(read(home, "same.bin")).toBe(text);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "never writes the small text over a whole file when the large one is lost",
  () =>
    Effect.gen(function* () {
      const home = yield* makeWithLfs;
      const { folder } = yield* makeRun(home);
      write(folder, "changed.bin", large());
      // Git reads a file that is as new as its index once more, and Git LFS would have it again.
      NodeFS.utimesSync(NodePath.join(folder, "changed.bin"), 1_000_000_000, 1_000_000_000);
      yield* git(folder, "add", "--all");
      yield* git(folder, "commit", "--quiet", "-m", "By the agent");
      NodeFS.rmSync(NodePath.join(folder, ".git/lfs"), { recursive: true });
      const before = sumsOf(home);
      const { message } = yield* Effect.flip(mergeSeen({ folder, projectFolder: home }));
      expect(message).toContain("Git LFS does not have a large file that is needed.");
      expect(namesChanged(before, sumsOf(home))).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "says before a run starts that git-lfs is missing, and changes nothing",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home, parent } = yield* makeProject();
      write(home, ".gitattributes", "*.bin filter=lfs diff=lfs merge=lfs -text\n");
      write(home, "large.bin", smallText);
      yield* git(home, "add", "--all");
      yield* git(home, "commit", "--quiet", "-m", "Large files");
      yield* git(home, "config", "filter.lfs.process", "git-lfs filter-process");
      write(parent, "bin/git-lfs", "#!/bin/sh\nexit 127\n");
      NodeFS.chmodSync(NodePath.join(parent, "bin/git-lfs"), 0o755);
      yield* Effect.acquireRelease(
        Effect.sync(putInPath(NodePath.join(parent, "bin"))),
        Effect.sync,
      );
      const before = sumsOf(home);
      const sentence =
        "This project keeps large files with Git LFS, and the program git-lfs was not found. A run would have only a small text in place of each of them, so nothing was started or changed. Install it from git-lfs.com, run git lfs install and try again.";
      expect((yield* Effect.flip(folders.inspect(home))).message).toBe(sentence);
      expect((yield* Effect.flip(makeRun(home))).message).toBe(sentence);
      const after = namesChanged(before, sumsOf(home));
      expect(after.filter((name) => !name.startsWith(".git/refs/combraton"))).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
