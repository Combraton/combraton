// Calls that must be refused, and calls that come at the same time.
// oxlint-disable effecttsgo/node-builtin-import -- the tests change rights and look at the disk
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import * as VcsProcess from "../vcs/VcsProcess.ts";
import { unpinCommit } from "./folderRepository.ts";
import {
  git,
  instead,
  layerFolders,
  makeProject,
  makeRun,
  read,
  readFiles,
  readProject,
  write,
  mergeSeen,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const askStatus = NodeUtil.promisify(NodeChildProcess.execFile);

it.live(
  "merges a run only into its own project, and restores only in the folder of a run",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home, parent } = yield* makeProject();
      const { folder: other } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      write(folder, "kept.txt", "by the agent\n");
      const before = yield* readProject(other);
      const wrong = mergeSeen({ folder, projectFolder: other });
      expect((yield* Effect.flip(wrong)).message).toContain("another project");
      expect(yield* readProject(other)).toEqual(before);

      const to = yield* folders.save(home);
      write(home, "changed.txt", "by the person\n");
      const restore = folders.restore({ folder: home, to });
      expect(yield* Effect.flip(restore)).toMatchObject({ why: "notFound" });
      expect(read(home, "changed.txt")).toBe("by the person\n");

      // A second worktree belongs to the same project.
      const worktree = NodePath.join(parent, "worktree");
      yield* git(home, "worktree", "add", "--quiet", "-b", "side", worktree);
      const merge = yield* mergeSeen({ folder, projectFolder: worktree });
      expect(merge).toEqual({ merged: true, files: ["kept.txt"], kept: null });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "removes folders without the right to write, also after a failed command",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const locked = `sh -c "mkdir -p mod/ro && touch mod/ro/file && chmod 555 mod/ro mod"`;
      const failing = makeRun(home, { prepareCommand: `${locked} && exit 1` });
      expect(yield* Effect.flip(failing)).toMatchObject({ why: "prepareFailed" });
      const { folder } = yield* makeRun(home, { prepareCommand: locked });
      yield* folders.remove(folder);
      expect(NodeFS.existsSync(NodePath.dirname(folder))).toBe(false);
      expect(yield* git(home, "for-each-ref", "refs/combraton")).toBe("");
      // Once more is fine, also when nothing is there any more.
      yield* folders.remove(folder);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "lets go of the person's commit also when another git works in the project just then",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      yield* makeRun(home);
      // A git that broke off leaves this one behind. Every merge would wait for it.
      write(home, ".git/packed-refs.lock", "");
      const began = yield* Effect.clockWith((clock) => clock.currentTimeMillis);
      yield* unpinCommit(home, "run-1");
      const ended = yield* Effect.clockWith((clock) => clock.currentTimeMillis);
      expect(ended - began).toBeLessThan(8_000);
      expect(yield* git(home, "for-each-ref", "refs/combraton")).toContain("run-1");
      NodeFS.rmSync(NodePath.join(home, ".git/packed-refs.lock"));

      const lock = ".git/refs/combraton/runs/run-1.lock";
      write(home, lock, "");
      const real = yield* VcsProcess.VcsProcess;
      // The other git is done right after ours was refused.
      const refusedOnce: typeof real = {
        ...real,
        run: (call) =>
          Effect.tap(real.run(call), ({ exitCode }) =>
            Effect.sync(() => exitCode !== 0 && NodeFS.rmSync(NodePath.join(home, lock))),
          ),
      };
      yield* unpinCommit(home, "run-1").pipe(
        Effect.provideService(VcsProcess.VcsProcess, refusedOnce),
      );
      expect(yield* git(home, "for-each-ref", "refs/combraton")).toBe("");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "removes such a folder also when it is just going as its rights are changed",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const locked = "mkdir mod && touch mod/file && chmod 555 mod";
      const { folder } = yield* makeRun(home, { prepareCommand: locked });
      yield* instead("chmod", (real) => async (path, mode) => {
        await real(path, mode);
        // What a Mac says about a folder that another call is removing.
        if (`${path}`.endsWith("mod")) throw Object.assign(new Error("no"), { code: "EINVAL" });
      });
      yield* folders.remove(folder);
      expect(NodeFS.existsSync(NodePath.dirname(folder))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "makes one folder when the same run is asked for twice at once",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      const command = { prepareCommand: "echo once >> made.log" };
      const both = [makeRun(home, command), makeRun(home, command)];
      const [one, two] = yield* Effect.all(both, { concurrency: 2 });
      expect(one).toEqual(two);
      // The shell of Windows writes the end of the line in its own way.
      expect(read(one?.folder ?? "", "made.log")?.trim()).toBe("once");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "does not take the name of a run in other letters for the same run",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const sql = yield* SqlClient.SqlClient;
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      yield* sql`
        INSERT INTO run_events (run_id, number, at, event)
        VALUES ('run-1', 1, '2026-12-24T10:00:00.000Z', '{"type":"paused"}')
      `;
      const files = readFiles(folder);
      const other = folder.replace("run-1", "RUN-1");
      // On a disk that tells them apart there is no such folder, and removing nothing is fine.
      yield* folders.remove(other).pipe(Effect.ignore);
      expect(readFiles(folder)).toEqual(files);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "starts no run from the middle of a merge",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      for (const name of ["changed.txt", "kept.txt", "staged.txt"]) write(folder, name, "agent\n");
      let hasBegun: () => void = () => undefined;
      const begun = new Promise<void>((resolve) => {
        hasBegun = resolve;
      });
      yield* instead("link", (real) => async (from, to) => {
        hasBegun();
        // Meanwhile a call that does not wait would read half of the files.
        for (let call = 0; call < 20; call += 1) await askStatus("git", ["status"], { cwd: home });
        return real(from, to);
      });
      const second = Effect.andThen(
        Effect.promise(() => begun),
        makeRun(home, { runId: "run-2" }),
      );
      const merge = mergeSeen({ folder, projectFolder: home });
      const [, made] = yield* Effect.all([merge, second], { concurrency: 2 });
      expect(readFiles(made.folder)).toEqual(readFiles(folder));
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "adds no file to the person's repository when it uses a split index",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      yield* git(home, "config", "core.splitIndex", "true");
      yield* git(home, "config", "splitIndex.maxPercentChange", "0");
      yield* git(home, "update-index", "--split-index");
      const list = () => NodeFS.readdirSync(NodePath.join(home, ".git")).toSorted();
      const before = list();
      const { folder } = yield* makeRun(home);
      write(folder, "kept.txt", "by the agent\n");
      yield* mergeSeen({ folder, projectFolder: home });
      expect(list()).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "does not blame the disk for files that git has not downloaded",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      const object = (yield* git(home, "rev-parse", "HEAD:src/deep ü/inner.txt")).trim();
      // As in a clone with a filter: git knows the file, but does not have it.
      yield* git(home, "sparse-checkout", "set", "none");
      NodeFS.rmSync(NodePath.join(home, ".git/objects", object.slice(0, 2), object.slice(2)));
      const { message } = yield* Effect.flip(makeRun(home));
      expect(message).toContain("has not downloaded all files");
      expect(message).not.toContain("disk");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
