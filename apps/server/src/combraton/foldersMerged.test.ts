// A merge that went through while nobody could say so any more, as when the app is ended right then.
// oxlint-disable effecttsgo/node-builtin-import -- the tests end a process and hold a file open
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ServerConfig from "../config.ts";
import {
  layerFolders,
  layerFoldersIn,
  makeProject,
  makeRun,
  mergeSeen,
  readFiles,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const child = NodeURL.fileURLToPath(new URL("./folderCutOff.testkit.ts", import.meta.url));

/** Merges a run in a process that ends right after the last file is in place. */
const mergeAndEnd = Effect.fn("mergeAndEnd")(function* () {
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const { folder: home } = yield* makeProject();
  const { folder } = yield* makeRun(home);
  for (const name of ["changed.txt", "new/one.txt"]) write(folder, name, "by the agent\n");
  const args = [child, baseDir, folder, home, "all"];
  const ended = NodeChildProcess.spawnSync(process.execPath, args, { encoding: "utf8" });
  expect(ended.signal, ended.stderr).toBe("SIGKILL");
  const inRunsHome = <A, E>(work: Effect.Effect<A, E, RunFolders>) =>
    work.pipe(Effect.provide(layerFoldersIn(baseDir), { local: true }));
  return { home, folder, start: inRunsHome(Effect.asVoid(RunFolders)) };
});

it.live(
  "is found again, and what the person wrote since stays",
  () =>
    Effect.gen(function* () {
      const { home, folder, start } = yield* mergeAndEnd();
      yield* start;
      write(home, "changed.txt", "by the agent\nand more by the person\n");
      const before = readFiles(home);
      const merged = { merged: true, files: ["changed.txt", "new/one.txt"], kept: null };
      expect(yield* mergeSeen({ folder, projectFolder: home })).toEqual(merged);
      expect(readFiles(home)).toEqual(before);

      // Another state of the run was never merged.
      write(folder, "changed.txt", "by the agent, later\n");
      const clash = { merged: false, why: "clash", clash: ["changed.txt"] };
      expect(yield* mergeSeen({ folder, projectFolder: home })).toEqual(clash);
      expect(readFiles(home)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "still says where the old files are that an editor wrote into",
  () =>
    Effect.gen(function* () {
      const { home, folder, start } = yield* mergeAndEnd();
      const [work = ""] = NodeFS.readdirSync(home).filter((name) => name.startsWith(".combraton-"));
      const old = NodePath.join(home, work, "old");
      const moved = NodeFS.readdirSync(old, { recursive: true }).map(String);
      NodeFS.appendFileSync(
        NodePath.join(old, moved.find((name) => name.endsWith("changed.txt")) ?? ""),
        "typed just then\n",
      );
      yield* start;
      const merged = { merged: true, files: ["changed.txt", "new/one.txt"], kept: old };
      const merge = mergeSeen({ folder, projectFolder: home });
      expect(yield* merge).toEqual(merged);
      write(home, "changed.txt", "by the person\n");
      expect(yield* merge).toEqual(merged);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

const takenBack: Record<string, (home: string) => void> = {
  "took one file away": (home) => NodeFS.rmSync(NodePath.join(home, "new/one.txt")),
  "took all of it back": (home) => {
    write(home, "changed.txt", "changed\nsecond line\n");
    NodeFS.rmSync(NodePath.join(home, "new"), { recursive: true });
  },
  "took all of it back and wrote their own": (home) => {
    write(home, "changed.txt", "by the person\n");
    write(home, "new/one.txt", "by the person\n");
  },
};

it.live.each(Object.entries(takenBack))(
  "writes nothing more when the person %s since",
  ([, change]) =>
    Effect.gen(function* () {
      const { home, folder, start } = yield* mergeAndEnd();
      yield* start;
      change(home);
      const before = readFiles(home);
      expect(yield* mergeSeen({ folder, projectFolder: home })).toMatchObject({ merged: true });
      expect(readFiles(home)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "leaves nothing behind when the run is removed before the next start",
  () =>
    Effect.gen(function* () {
      const { home, folder, start } = yield* mergeAndEnd();
      NodeFS.rmSync(folder, { recursive: true });
      yield* start;
      expect(NodeFS.existsSync(NodePath.dirname(folder))).toBe(false);
      expect(NodeFS.readdirSync(home).filter((name) => name.startsWith(".combraton-"))).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
