// Breaks a merge at every single file operation, and its undo too. All files must come back.
// oxlint-disable effecttsgo/node-builtin-import -- the test looks at links and folders itself
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ServerConfig from "../config.ts";
import {
  instead,
  layerFolders,
  layerFoldersIn,
  makeProject,
  makeRun,
  readFiles,
  readProject,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

/** Lets one operation inside a folder fail, and later all of them, as when a disk goes away. */
const breakDisk = Effect.fn("breakDisk")(function* (folder: string) {
  const disk = { failOnce: 0, failAlways: 0, count: 0 };
  const check = (...paths: readonly unknown[]) => {
    if (!paths.some((path) => `${path}`.startsWith(folder))) return;
    disk.count += 1;
    if (disk.count === disk.failOnce || disk.count >= disk.failAlways) throw new Error("no disk");
  };
  yield* instead("rename", (real) => async (from, to) => {
    check(from, to);
    return real(from, to);
  });
  yield* instead("link", (real) => async (from, to) => {
    check(from, to);
    return real(from, to);
  });
  yield* instead("unlink", (real) => async (path) => {
    check(path);
    return real(path);
  });
  return disk;
});

// How many operations of the undo still work after the first failure.
it.live.each([0, 1, 2, 3, 5, 8])(
  "brings all files back wherever a merge breaks, also when the undo breaks after %d steps",
  (undone) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { baseDir } = yield* ServerConfig.ServerConfig;
      const { folder: home } = yield* makeProject();
      write(home, "changed.txt", "not committed\n");
      write(home, "mine.txt", "git does not know this one\n");
      NodeFS.symlinkSync("kept.txt", NodePath.join(home, "link"));
      const { folder } = yield* makeRun(home);
      for (const name of ["changed.txt", "mine.txt", "new/one.txt"]) write(folder, name, "agent\n");
      for (const name of ["link", "deleted.txt", "kept.txt"]) {
        NodeFS.rmSync(NodePath.join(folder, name));
      }
      NodeFS.symlinkSync("mine.txt", NodePath.join(folder, "link"));
      write(folder, "kept.txt/inner.txt", "now a folder\n");
      const before = yield* readProject(home);
      const disk = yield* breakDisk(home);
      const merge = folders.mergeInto({ folder, projectFolder: home });

      let isMerged = false;
      let failures = 0;
      while (!isMerged) {
        disk.count = 0;
        disk.failOnce = failures + 1;
        disk.failAlways = failures + 2 + undone;
        isMerged = yield* Effect.match(merge, {
          onFailure: () => false,
          onSuccess: ({ merged }) => merged,
        });
        disk.failOnce = Infinity;
        disk.failAlways = Infinity;
        if (isMerged) break;
        failures += 1;
        // The server starts again, with a disk that works.
        const start = Effect.asVoid(RunFolders);
        yield* start.pipe(Effect.provide(layerFoldersIn(baseDir), { local: true }));
        expect(yield* readProject(home), `after operation ${failures}`).toEqual(before);
        expect(NodeFS.readdirSync(home).filter((name) => /combraton/.test(name))).toEqual([]);
        expect(NodeFS.existsSync(NodePath.join(home, "new"))).toBe(false);
      }
      expect(failures).toBeGreaterThan(12);
      expect(readFiles(home)).toEqual(readFiles(folder));
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
