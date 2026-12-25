// oxlint-disable effecttsgo/node-builtin-import -- the tests change modes and links themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { onWindows } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  layerFolders,
  makeEdits,
  makeProject,
  makeRun,
  read,
  readFiles,
  readProject,
  write,
  mergeSeen,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const remove = (folder: string, name: string) => NodeFS.rmSync(NodePath.join(folder, name));
const inside = (folder: string, name: string) => NodePath.join(folder, name);

/** Lets a run and the person each change something, merges, and gives what came of it. */
const mergeAfter = Effect.fn("mergeAfter")(function* (how: {
  readonly prefix?: string;
  readonly runId?: string;
  readonly run: (folder: string) => void;
  readonly person?: (home: string) => void;
}) {
  const { folder: home } = yield* makeProject(how.prefix);
  const { folder } = yield* makeRun(home, { runId: how.runId ?? "run-1" });
  how.run(folder);
  how.person?.(home);
  const before = yield* readProject(home);
  const merge = yield* mergeSeen({ folder, projectFolder: home });
  return { home, folder, before, merge, after: yield* readProject(home) };
});

describe.each(["plain-", "a project é "])("a merge into a folder named %s", (prefix) => {
  it.live(
    "brings every kind of change as uncommitted files, and nothing else moves",
    () =>
      Effect.gen(function* () {
        const { folder: home } = yield* makeProject(prefix);
        yield* makeEdits(home);
        write(home, "windows.txt", "one\r\ntwo\r\n");
        write(home, "private.txt", "for me only\n");
        NodeFS.chmodSync(inside(home, "private.txt"), 0o600);
        const { folder } = yield* makeRun(home);

        write(folder, "changed.txt", "by the agent\n");
        write(folder, "staged.txt", "by the agent\n");
        write(folder, "windows.txt", "one\r\n2\r\n");
        write(folder, "private.txt", "for me too\n");
        write(folder, "empty.txt", "");
        write(folder, "picture.png", new Uint8Array([0, 255, 13, 10, 0]));
        NodeFS.chmodSync(inside(folder, "untracked é.txt"), 0o755);
        NodeFS.symlinkSync("empty.txt", inside(folder, "a link"));
        yield* git(folder, "mv", "src/deep ü/inner.txt", "moved.txt");
        yield* git(folder, "commit", "--all", "--quiet", "-m", "An agent may commit");
        // The person goes on in files that the run leaves alone.
        write(home, "kept.txt", "meanwhile\n");
        write(home, "mine.txt", "meanwhile\n");
        const before = yield* readProject(home);

        const files = [
          "a link",
          "changed.txt",
          "empty.txt",
          "moved.txt",
          "picture.png",
          "private.txt",
          "src/deep ü/inner.txt",
          "staged.txt",
          // Only its mode is new, and Windows has none.
          ...(onWindows ? [] : ["untracked é.txt"]),
          "windows.txt",
        ];
        const merge = { folder, projectFolder: home };
        expect(yield* mergeSeen(merge)).toEqual({ merged: true, files, kept: null });
        const after = yield* readProject(home);
        const { "kept.txt": kept, "mine.txt": mine, ".env": env, ...merged } = after.files;
        expect([kept, mine, env]).toEqual([
          before.files["kept.txt"],
          before.files["mine.txt"],
          before.files[".env"],
        ]);
        const { "kept.txt": _, ...expected } = readFiles(folder);
        expect(merged).toEqual({
          ...expected,
          "private.txt": expected["private.txt"]?.replace(/^644/, "600"),
        });
        expect(NodeFS.existsSync(inside(home, "src"))).toBe(false);
        const { files: _files, status: _status, ...rest } = before;
        expect(after).toMatchObject(rest);

        // Pressing Merge once more changes nothing.
        expect(yield* mergeSeen(merge)).toEqual({ merged: true, files, kept: null });
        expect(yield* readProject(home)).toEqual(after);
      }).pipe(Effect.scoped, Effect.provide(layerFolders)),
    slow,
  );

  const byThePerson = (name: string) => (home: string) => write(home, name, "by the person\n");
  it.live.each<{
    readonly by: string;
    readonly clash: string;
    readonly person: (home: string) => void;
  }>([
    { by: "an edit", clash: "kept.txt", person: byThePerson("kept.txt") },
    { by: "a deleted file", clash: "kept.txt", person: (home) => remove(home, "kept.txt") },
    { by: "a new file", clash: "new.txt", person: byThePerson("new.txt") },
    { by: "a new ignored file", clash: "new.log", person: byThePerson("new.log") },
    { by: "a file in place of a folder", clash: "lib/a.txt", person: byThePerson("lib") },
    {
      by: "a new link",
      clash: "lib/a.txt",
      person: (home) => NodeFS.symlinkSync("..", inside(home, "lib")),
    },
    // Windows has no modes.
    ...(onWindows
      ? []
      : [
          {
            by: "a new mode",
            clash: "kept.txt",
            person: (home: string) => NodeFS.chmodSync(inside(home, "kept.txt"), 0o755),
          },
        ]),
  ])(
    "touches nothing after a clash by $by",
    ({ clash, person }) =>
      Effect.gen(function* () {
        const run = (folder: string) => {
          write(folder, ".gitignore", ".env\n");
          for (const name of ["kept.txt", "new.txt", "new.log", "lib/a.txt", "changed.txt"]) {
            write(folder, name, "by the agent\n");
          }
        };
        const { before, after, merge } = yield* mergeAfter({ prefix, run, person });
        expect(merge).toEqual({ merged: false, why: "clash", clash: [clash] });
        expect(after).toEqual(before);
      }).pipe(Effect.scoped, Effect.provide(layerFolders)),
    slow,
  );
});

it.live(
  "sees a clash in what the person staged, but not in what they committed as it was",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      yield* makeEdits(home);
      const { folder } = yield* makeRun(home);
      write(folder, "changed.txt", "by the agent\n");
      write(folder, "kept.txt", "by the agent\n");
      // Staged, and then the file itself was put back to what it was.
      write(home, "kept.txt", "half an idea\n");
      yield* git(home, "add", "kept.txt");
      write(home, "kept.txt", "kept\nsecond line\n");
      const merge = { folder, projectFolder: home };
      expect(yield* mergeSeen(merge)).toEqual({ merged: false, why: "clash", clash: ["kept.txt"] });

      yield* git(home, "reset", "--quiet", "kept.txt");
      yield* git(home, "add", "changed.txt");
      yield* git(home, "commit", "--quiet", "-m", "By the person");
      const files = ["changed.txt", "kept.txt"];
      expect(yield* mergeSeen(merge)).toEqual({ merged: true, files, kept: null });
      expect(read(home, "changed.txt")).toBe("by the agent\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "is fine with a file that both changed in the same way",
  () =>
    Effect.gen(function* () {
      const both = (folder: string) => {
        write(folder, "kept.txt", "the same\n");
        write(folder, "new.txt", "the same\n");
        remove(folder, "deleted.txt");
      };
      const { before, after, merge } = yield* mergeAfter({ run: both, person: both });
      expect(merge).toEqual({
        merged: true,
        files: ["deleted.txt", "kept.txt", "new.txt"],
        kept: null,
      });
      expect(after).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "turns a folder into a file and a file into a folder, unless the person put something there",
  () =>
    Effect.gen(function* () {
      const run = (folder: string) => {
        NodeFS.rmSync(inside(folder, "src"), { recursive: true });
        write(folder, "src", "now a file\n");
        remove(folder, "kept.txt");
        write(folder, "kept.txt/inner.txt", "now a folder\n");
      };
      const done = yield* mergeAfter({ run });
      expect(done.merge.merged).toBe(true);
      expect(done.after.files).toEqual(readFiles(done.folder));

      const person = (home: string) => write(home, "src/a.log", "ignored, but mine\n");
      const { before, after, merge } = yield* mergeAfter({ runId: "run-2", run, person });
      expect(merge).toEqual({ merged: false, why: "clash", clash: ["src"] });
      expect(after).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "does not lose a file whose name only changed its capital letters",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      yield* git(folder, "mv", "kept.txt", "KEPT.txt");
      const merge = yield* mergeSeen({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files: ["KEPT.txt", "kept.txt"], kept: null });
      const names = NodeFS.readdirSync(home).filter((name) => /kept/i.test(name));
      expect(names).toEqual(["KEPT.txt"]);
      expect(read(home, "KEPT.txt")).toBe("kept\nsecond line\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

// Windows cannot lock a folder in this way. `foldersEveryStep` breaks every single step there too.
it.live.skipIf(onWindows)(
  "puts everything back when a folder cannot be written halfway",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      write(home, "locked/file.txt", "locked\n");
      const { folder } = yield* makeRun(home);
      for (const name of ["changed.txt", "a new/one.txt", "locked/file.txt", "z.txt"]) {
        write(folder, name, "by the agent\n");
      }
      remove(folder, "deleted.txt");
      NodeFS.chmodSync(inside(home, "locked"), 0o555);
      const before = yield* readProject(home);
      const error = yield* Effect.flip(mergeSeen({ folder, projectFolder: home }));
      expect(error.message).toBe("The files could not be written, so nothing was changed.");
      expect(yield* readProject(home)).toEqual(before);
      expect(NodeFS.readdirSync(home).toSorted()).toEqual([
        ".git",
        ".gitignore",
        "changed.txt",
        "deleted.txt",
        "kept.txt",
        "locked",
        "src",
        "staged.txt",
      ]);
      NodeFS.chmodSync(inside(home, "locked"), 0o755);
      yield* mergeSeen({ folder, projectFolder: home });
      expect(read(home, "locked/file.txt")).toBe("by the agent\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
