// What is different between two moments of a run, while an agent may still be writing.
// oxlint-disable effecttsgo/node-builtin-import -- the tests change, move and remove files themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { git, layerFolders, makeProject, makeRun, readFiles, write } from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const manyLines = (count: number, word: string) =>
  Array.from({ length: count }, (_, at) => `${word} ${at}\n`).join("");

const begin = Effect.gen(function* () {
  const folders = yield* RunFolders;
  const { folder: home } = yield* makeProject();
  write(home, ".env", "SECRET=1\n");
  const { folder } = yield* makeRun(home, { copyFiles: [".env"] });
  return { folders, home, folder };
});

it.live(
  "says of each file how it is different, with the numbers of its lines and no lines",
  () =>
    Effect.gen(function* () {
      const { folders, folder } = yield* begin;
      const before = readFiles(folder);
      const none = yield* folders.compare({ folder, from: "start", to: "now" });
      expect(none).toEqual({ state: (yield* folders.changes(folder)).state, files: [] });
      expect(readFiles(folder)).toEqual(before);

      write(folder, "changed.txt", "changed\nthird line\nfourth line\n");
      write(folder, "new é/with ü.txt", "one\ntwo\n");
      write(folder, "a picture.bin", Uint8Array.from([0, 1, 2]));
      write(folder, "empty.txt", "");
      write(folder, ".env", "SECRET=2\n");
      write(folder, "ignored.log", "nobody counts it\n");
      NodeFS.rmSync(NodePath.join(folder, "deleted.txt"));
      NodeFS.renameSync(NodePath.join(folder, "kept.txt"), NodePath.join(folder, "moved to.txt"));
      const { state, files } = yield* folders.compare({ folder, from: "start", to: "now" });
      expect(state).toBe((yield* folders.changes(folder)).state);
      expect(files).toEqual([
        { path: "a picture.bin", how: "added", added: null, removed: null },
        { path: "changed.txt", how: "changed", added: 2, removed: 1 },
        { path: "deleted.txt", how: "removed", added: 0, removed: 2 },
        { path: "empty.txt", how: "added", added: 0, removed: 0 },
        { path: "moved to.txt", movedFrom: "kept.txt", how: "renamed", added: 0, removed: 0 },
        { path: "new é/with ü.txt", how: "added", added: 2, removed: 0 },
      ]);
      // The same moment once more, by its name and without looking at the folder.
      write(folder, "later.txt", "later\n");
      const again = yield* folders.compare({ folder, from: "start", to: { state } });
      expect(again).toEqual({ state, files });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "gives the lines of one file between two points, so each step has only its own",
  () =>
    Effect.gen(function* () {
      const { folders, folder } = yield* begin;
      write(folder, "both ü.txt", "by the first\n");
      const between = yield* folders.save(folder);
      write(folder, "both ü.txt", "by the first\nby the second\n");
      const which = { folder, path: "both ü.txt" };
      const first = yield* folders.linesOf({ ...which, from: "start", to: between });
      expect(first?.patch).toContain("+by the first\n");
      expect(first?.patch).not.toContain("second");
      const second = yield* folders.linesOf({ ...which, from: between, to: "now" });
      expect(second).toMatchObject({ how: "changed", added: 1, removed: 0, isCut: false });
      expect(second).toMatchObject({ noLines: null, bytesBefore: 13, bytesNow: 27 });
      expect(second?.patch).toMatch(/^diff --git a\/both ü\.txt b\/both ü\.txt\n/);
      expect(second?.patch).toContain("@@ -1 +1,2 @@\n by the first\n+by the second\n");
      const whole = yield* folders.linesOf({ ...which, from: "start", to: "now" });
      expect(whole).toMatchObject({ how: "added", bytesBefore: null, added: 2 });
      expect(yield* folders.patchesBetween({ folder, from: between, to: "now" })).toEqual([
        { path: "both ü.txt", how: "changed", patch: second?.patch },
      ]);
      const untouched = { folder, path: "kept.txt", from: "start", to: "now" } as const;
      expect(yield* folders.linesOf(untouched)).toBe(null);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "says why a file has no lines to show, and gives only the beginning of a very long patch",
  () =>
    Effect.gen(function* () {
      const { folders, folder } = yield* begin;
      write(folder, "a picture.bin", Uint8Array.from([0, 1, 2]));
      write(folder, "empty.txt", "");
      write(folder, "huge.txt", "x".repeat(21 * 1024 * 1024));
      write(folder, "long.txt", manyLines(6000, "line"));
      write(folder, "one line.json", "y".repeat(3 * 1024 * 1024));
      NodeFS.renameSync(NodePath.join(folder, "kept.txt"), NodePath.join(folder, "moved.txt"));
      const linesOf = (path: string) => folders.linesOf({ folder, from: "start", to: "now", path });
      expect(yield* linesOf("a picture.bin")).toMatchObject({
        patch: null,
        noLines: "notText",
        bytesNow: 3,
      });
      expect(yield* linesOf("empty.txt")).toMatchObject({ patch: null, noLines: "sameText" });
      expect(yield* linesOf("huge.txt")).toMatchObject({ patch: null, noLines: "tooLarge" });
      expect(yield* linesOf("one line.json")).toMatchObject({ patch: null, noLines: "tooLarge" });
      expect(yield* linesOf("moved.txt")).toMatchObject({
        how: "renamed",
        movedFrom: "kept.txt",
        patch: null,
        noLines: "sameText",
      });
      const long = yield* linesOf("long.txt");
      expect(long).toMatchObject({ added: 6000, isCut: true, noLines: null });
      const lines = long?.patch?.split("\n") ?? [];
      expect(lines.filter((line) => /^\+line/.test(line))).toHaveLength(200);
      expect(lines).toContain("@@ -0,0 +1,200 @@");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "takes a name for a name, whatever git would read in it, and shows no copied file",
  () =>
    Effect.gen(function* () {
      const { folders, folder } = yield* begin;
      // Windows allows no star in a name.
      const names = ["[a].txt", ...(onWindows ? [] : ["[a]*.txt"])];
      for (const name of names) write(folder, name, "a pattern\n");
      write(folder, "a.txt", "found by it\n");
      write(folder, ".env", "SECRET=2\n");
      const linesOf = (path: string) => folders.linesOf({ folder, from: "start", to: "now", path });
      for (const name of names) {
        const patch = (yield* linesOf(name))?.patch;
        expect(patch, name).toContain("+a pattern\n");
        expect(patch, name).not.toContain("found by it");
      }
      for (const path of ["*", ":/", ".env", "../a.txt", "--stat", ""]) {
        expect(yield* linesOf(path), path).toBe(null);
      }
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "still answers when an agent made a repository inside, and sees a project in a folder of one",
  () =>
    Effect.gen(function* () {
      const { folders, home, folder } = yield* begin;
      write(folder, "inner/file.txt", "inside\n");
      yield* git(NodePath.join(folder, "inner"), "init", "--quiet");
      yield* git(NodePath.join(folder, "inner"), "add", "--all");
      const names = ["-c", "user.name=A", "-c", "user.email=a@example.com"];
      yield* git(NodePath.join(folder, "inner"), ...names, "commit", "--quiet", "-m", "In");
      write(folder, "beside.txt", "beside\n");
      const { files } = yield* folders.compare({ folder, from: "start", to: "now" });
      expect(files.map(({ path }) => path)).toEqual(["beside.txt", "inner"]);

      const below = yield* makeRun(NodePath.join(home, "src"), { runId: "run-2" });
      write(below.folder, "../at the top.txt", "top\n");
      write(below.folder, "here.txt", "here\n");
      const which = { folder: below.folder, from: "start", to: "now" } as const;
      const seen = (yield* folders.compare(which)).files.map(({ path }) => path);
      expect(seen).toEqual(["../at the top.txt", "here.txt"]);
      const top = yield* folders.linesOf({ ...which, path: "../at the top.txt" });
      expect(top?.patch).toContain("+top\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
