// Large files that Git LFS keeps beside git: they stay whole, and nothing of the person's changes.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at the bytes themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  binInLfs,
  bytesOf,
  large,
  makeWithLfs,
  neverDownload,
  pathWith,
  setVariable,
  smallText,
  withLfs,
} from "./folderLfs.testkit.ts";
import {
  git,
  layerFolders,
  makeProject,
  makeRun,
  mergeSeen,
  namesChanged,
  pins,
  read,
  settingsOf,
  sumsOf,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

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
      const all = yield* settingsOf(folder);
      expect(all).toEqual([...new Set(all)]);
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
      yield* neverDownload(home);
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

it.live(
  "says before a run starts that git-lfs is missing, and changes nothing",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home, parent } = yield* makeProject();
      write(home, ".gitattributes", binInLfs);
      write(home, "large.bin", smallText);
      yield* git(home, "add", "--all");
      yield* git(home, "commit", "--quiet", "-m", "Large files");
      yield* git(home, "config", "filter.lfs.process", "git-lfs filter-process");
      write(parent, "bin/git-lfs", "#!/bin/sh\nexit 127\n");
      NodeFS.chmodSync(NodePath.join(parent, "bin/git-lfs"), 0o755);
      yield* setVariable("PATH", pathWith(NodePath.join(parent, "bin")));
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
