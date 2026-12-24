// A merge changes nothing in the person's folder that the list before it did not show.
// oxlint-disable effecttsgo/node-builtin-import -- the tests change and remove files themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  instead,
  layerFolders,
  makeProject,
  makeRun,
  mergeSeen,
  read,
  readFiles,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

it.live(
  "merges nothing when the run changed a file after the person saw the list",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, "notes.txt", "never committed\n");
      const { folder } = yield* makeRun(home);
      write(folder, "new.txt", "by the agent\n");
      const { state: seen } = yield* folders.changes(folder);
      const before = readFiles(home);
      const merge = folders.mergeInto({ folder, projectFolder: home, seen });
      NodeFS.rmSync(NodePath.join(folder, "notes.txt"));
      expect(yield* merge).toEqual({ merged: false, why: "notSeen" });
      expect(readFiles(home)).toEqual(before);
      // The state is the name of the files, so it is right again when they are the same again.
      write(folder, "notes.txt", "never committed\n");
      expect(yield* merge).toEqual({ merged: true, files: ["new.txt"], kept: null });
      expect(read(home, "notes.txt")).toBe("never committed\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "writes what the person saw, also when the run changes its files during the merge",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      for (const name of ["kept.txt", "new.txt"]) write(folder, name, "seen\n");
      const { state: seen } = yield* folders.changes(folder);
      let moves = 0;
      yield* instead("rename", (real) => async (from, to) => {
        // The note is written first, so this is before any file of the person changes.
        moves += 1;
        write(folder, "kept.txt", "later\n");
        write(folder, "later.txt", "later\n");
        NodeFS.rmSync(NodePath.join(folder, "new.txt"), { force: true });
        NodeFS.rmSync(NodePath.join(folder, "changed.txt"), { force: true });
        return real(from, to);
      });
      const merge = yield* folders.mergeInto({ folder, projectFolder: home, seen });
      expect(merge).toEqual({ merged: true, files: ["kept.txt", "new.txt"], kept: null });
      expect(moves).toBeGreaterThan(0);
      expect(read(home, "kept.txt")).toBe("seen\n");
      expect(read(home, "new.txt")).toBe("seen\n");
      expect(read(home, "later.txt")).toBe(null);
      expect(read(home, "changed.txt")).toBe("changed\nsecond line\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "calls it a clash when a filter hid a part of the person's file from the list",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      yield* git(home, "config", "filter.strip.clean", "grep -v OUTPUT");
      yield* git(home, "config", "filter.strip.smudge", "cat");
      write(home, ".gitattributes", "*.nb filter=strip\n*.txt text\n");
      for (const name of ["a.nb", "gone.nb"]) write(home, name, "cell\nOUTPUT 1\n");
      write(home, "plain.nb", "cell\n");
      write(home, "windows.txt", "one\r\ntwo\r\n");
      const { folder } = yield* makeRun(home);
      write(folder, "plain.nb", "by the agent\n");
      write(folder, "windows.txt", "one\nby the agent\n");
      const merge = { folder, projectFolder: home };
      // Other line ends alone hide nothing.
      const files = ["plain.nb", "windows.txt"];
      expect(yield* mergeSeen(merge)).toEqual({ merged: true, files, kept: null });
      write(folder, "a.nb", "by the agent\n");
      NodeFS.rmSync(NodePath.join(folder, "gone.nb"));
      const before = readFiles(home);
      expect(JSON.stringify(yield* folders.changes(folder))).not.toContain("OUTPUT");
      const clash = { merged: false, why: "clash", clash: ["a.nb", "gone.nb"] };
      expect(yield* mergeSeen(merge)).toEqual(clash);
      expect(readFiles(home)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
