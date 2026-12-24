// What must never happen: a file of the person that is gone after a merge, whatever goes wrong.
// oxlint-disable effecttsgo/node-builtin-import -- the tests save files in the middle of a merge
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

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
  read,
  readFiles,
  readProject,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 90_000 };
const child = NodeURL.fileURLToPath(new URL("./folderCutOff.testkit.ts", import.meta.url));
const names = ["changed.txt", "kept.txt", "mine.txt", "new/one.txt", "staged.txt"];
const workFolders = (home: string) =>
  NodeFS.readdirSync(home).filter((name) => name.startsWith(".combraton-"));

/** A project with work that is in no commit, and a run that changed the same files. */
const makeBoth = Effect.fn("makeBoth")(function* () {
  const { folder: home } = yield* makeProject();
  write(home, "changed.txt", "not committed\n");
  write(home, "mine.txt", "git does not know this one\n");
  NodeFS.mkdirSync(NodePath.join(home, "empty/inner"), { recursive: true });
  const { folder } = yield* makeRun(home);
  for (const name of names) write(folder, name, "by the agent\n");
  NodeFS.rmSync(NodePath.join(folder, "deleted.txt"));
  write(folder, "empty", "now a file\n");
  return { home, folder };
});

it.live.each([1, 2, 3, 5, 6])(
  "brings every file back when the server was ended after rename %d",
  (renames) =>
    Effect.gen(function* () {
      const { baseDir } = yield* ServerConfig.ServerConfig;
      const { home, folder } = yield* makeBoth();
      const before = yield* readProject(home);
      const ended = NodeChildProcess.spawnSync(
        process.execPath,
        [child, baseDir, folder, home, `${renames}`],
        { encoding: "utf8" },
      );
      expect(ended.signal, ended.stderr).toBe("SIGKILL");
      expect(readFiles(home)).not.toEqual(before.files);

      const again = Effect.gen(function* () {
        const folders = yield* RunFolders;
        expect(yield* readProject(home)).toEqual(before);
        expect(workFolders(home)).toEqual([]);
        expect(NodeFS.existsSync(NodePath.join(home, "empty/inner"))).toBe(true);
        expect(NodeFS.existsSync(NodePath.join(home, "new"))).toBe(false);
        const merge = yield* folders.mergeInto({ folder, projectFolder: home });
        expect(merge.merged).toBe(true);
        expect(read(home, "mine.txt")).toBe("by the agent\n");
      });
      // `local` makes a new service, as a server that starts again does.
      yield* again.pipe(Effect.provide(layerFoldersIn(baseDir), { local: true }));
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "undoes a merge that was cut off before the next one, and leaves what the person wrote since",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { baseDir } = yield* ServerConfig.ServerConfig;
      const { home, folder } = yield* makeBoth();
      NodeChildProcess.spawnSync(process.execPath, [child, baseDir, folder, home, "4"]);
      write(home, "changed.txt", "typed after the power cut\n");
      const merge = folders.mergeInto({ folder, projectFolder: home });
      const { message } = yield* Effect.flip(merge);
      const [work = ""] = workFolders(home);
      expect(message).toContain(NodePath.join(home, work, "old"));
      expect(message).toContain("changed.txt");
      expect(read(home, "changed.txt")).toBe("typed after the power cut\n");
      expect(read(home, "mine.txt")).toBe("git does not know this one\n");
      const old = Object.values(readFiles(NodePath.join(home, work, "old")));
      expect(old).toHaveLength(1);
      // Told once. From now on it is a normal clash, and the old file stays where it is.
      expect(yield* merge).toEqual({ merged: false, clash: ["changed.txt"] });
      expect(workFolders(home)).toEqual([work]);
      expect(yield* folders.ignoredFiles(home)).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "never loses what the person saves between the last look and the renames",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, folder } = yield* makeBoth();
      const before = readFiles(home);
      let isSaved = false;
      yield* instead("rename", (real) => async (from, to) => {
        if (!isSaved && `${from}`.startsWith(home)) {
          isSaved = true;
          write(home, "kept.txt", "typed just now\n");
        }
        return real(from, to);
      });
      const merge = yield* folders.mergeInto({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: false, clash: ["kept.txt"] });
      expect(read(home, "kept.txt")).toBe("typed just now\n");
      expect({ ...readFiles(home), "kept.txt": before["kept.txt"] }).toEqual(before);
      expect(workFolders(home)).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "never writes over a file that appears at the last moment, also where links do not work",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, folder } = yield* makeBoth();
      const before = readFiles(home);
      const noLinks: () => Promise<void> = async () => {
        if (!NodeFS.existsSync(NodePath.join(home, "changed.txt"))) {
          write(home, "new/one.txt", "typed just now\n");
        }
        throw Object.assign(new Error("no links here"), { code: "ENOTSUP" });
      };
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* instead("link", () => noLinks);
          const merge = yield* folders.mergeInto({ folder, projectFolder: home });
          expect(merge).toEqual({ merged: false, clash: ["new/one.txt"] });
        }),
      );
      expect(read(home, "new/one.txt")).toBe("typed just now\n");
      NodeFS.rmSync(NodePath.join(home, "new"), { recursive: true });
      expect(readFiles(home)).toEqual(before);

      yield* instead("link", (real) => async (from, to) => {
        if (`${to}`.startsWith(home)) throw Object.assign(new Error("no"), { code: "ENOTSUP" });
        return real(from, to);
      });
      const merge = yield* folders.mergeInto({ folder, projectFolder: home });
      expect(merge.merged).toBe(true);
      expect(readFiles(home)).toEqual(readFiles(folder));
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "keeps the file that an editor wrote into while the merge took it away",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, folder } = yield* makeBoth();
      const open = NodeFS.openSync(NodePath.join(home, "kept.txt"), "a");
      // The last file is in place, and the old ones are not deleted yet.
      yield* instead("link", (real) => async (from, to) => {
        await real(from, to);
        if (`${to}`.endsWith("staged.txt")) NodeFS.writeSync(open, "typed just now\n");
      });
      const merge = folders.mergeInto({ folder, projectFolder: home });
      const { message } = yield* Effect.flip(merge);
      NodeFS.closeSync(open);
      const [work = ""] = workFolders(home);
      expect(message).toContain("The new files are in place");
      expect(message).toContain(NodePath.join(home, work, "old"));
      const old = NodeFS.readdirSync(NodePath.join(home, work, "old"), { recursive: true });
      const kept = old.map(String).find((name) => name.endsWith("kept.txt")) ?? "";
      expect(read(NodePath.join(home, work, "old"), kept)).toContain("typed just now\n");
      expect(read(home, "kept.txt")).toBe("by the agent\n");
      expect((yield* merge).merged).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "puts back what it can when undoing fails for one file, and never over a new one",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, folder } = yield* makeBoth();
      const before = readFiles(home);
      yield* instead("link", (real) => async (from, to) => {
        if (`${to}`.endsWith("mine.txt")) {
          write(home, "mine.txt", "typed just now\n");
          throw new Error("the disk is gone");
        }
        return real(from, to);
      });
      const merge = folders.mergeInto({ folder, projectFolder: home });
      const { message } = yield* Effect.flip(merge);
      const [work = ""] = workFolders(home);
      expect(message).toContain(NodePath.join(home, work, "old"));
      const { [`${work}/.gitignore`]: _, ...files } = readFiles(home);
      const old = Object.keys(files).filter((name) => name.startsWith(work) && /old/.test(name));
      expect(old).toHaveLength(1);
      expect(files[old[0] ?? ""]).toBe(before["mine.txt"]);
      expect(read(home, "mine.txt")).toBe("typed just now\n");
      for (const name of ["changed.txt", "deleted.txt", "kept.txt", "staged.txt"]) {
        expect(files[name], name).toBe(before[name]);
      }
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "puts the other files back when the disk refuses one, and that one at the next start",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { baseDir } = yield* ServerConfig.ServerConfig;
      const { home, folder } = yield* makeBoth();
      const before = yield* readProject(home);
      let refuses = true;
      yield* instead("link", (real) => async (from, to) => {
        if (refuses && `${to}` === NodePath.join(home, "mine.txt")) throw new Error("no disk");
        return real(from, to);
      });
      const merge = folders.mergeInto({ folder, projectFolder: home });
      const { message } = yield* Effect.flip(merge);
      expect(message).toMatch(/not everything could be put back\..*: mine\.txt$/);
      const { "mine.txt": _, ...others } = before.files;
      expect(readFiles(home)).toMatchObject(others);
      expect(NodeFS.existsSync(NodePath.join(home, "mine.txt"))).toBe(false);

      refuses = false;
      const start = Effect.asVoid(RunFolders);
      yield* start.pipe(Effect.provide(layerFoldersIn(baseDir), { local: true }));
      expect(yield* readProject(home)).toEqual(before);
      expect(workFolders(home)).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
