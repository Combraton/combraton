// oxlint-disable effecttsgo/node-builtin-import -- the tests change modes and links themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerConfig from "../config.ts";
import {
  git,
  layerFolders,
  makeProject,
  makeRun,
  mergeSeen,
  read,
  readFiles,
  readProject,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

it.live(
  "copies only the ignored files that are allowed, and lists each ignored folder once",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder, parent } = yield* makeProject();
      write(folder, ".env", "SECRET=1\n");
      write(folder, "other.log", "log\n");
      write(folder, "only logs/a.log", "log\n");
      write(folder, "node_modules/tool/run.js", "run\n");
      NodeFS.mkdirSync(NodePath.join(folder, "node_modules/.bin"));
      NodeFS.symlinkSync("../tool/run.js", NodePath.join(folder, "node_modules/.bin/run"));
      write(parent, "outside.log", "outside\n");
      const ignored = [".env", "node_modules", "only logs/a.log", "other.log"];
      expect(yield* folders.ignoredFiles(folder)).toEqual(ignored);

      const copyFiles = [".env", "node_modules", "../outside.log", "gone.log"];
      const run = yield* makeRun(folder, { copyFiles });
      expect(read(run.folder, ".env")).toBe("SECRET=1\n");
      expect(read(run.folder, "other.log")).toBe(null);
      expect(readFiles(run.folder)["node_modules/.bin/run"]).toBe("link to ../tool/run.js");
      expect((yield* folders.changes(run.folder)).files).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "never shows or merges a copied file, also from deep inside a folder of the project",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder } = yield* makeProject();
      const home = NodePath.join(folder, "src");
      write(home, "app/.env", "SECRET=1\n");
      const run = yield* makeRun(home, { copyFiles: ["app/.env"] });
      write(run.folder, "app/.env", "SECRET=2\n");
      write(NodePath.dirname(run.folder), ".gitignore", "nothing\n");
      const { files } = yield* folders.changes(run.folder);
      expect(files.map(({ path }) => path)).toEqual(["../.gitignore"]);
      expect(yield* mergeSeen({ folder: run.folder, projectFolder: home })).toMatchObject({
        merged: true,
      });
      expect(read(home, "app/.env")).toBe("SECRET=1\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "brings a file with a very long path into the run and back",
  () =>
    Effect.gen(function* () {
      const { folder } = yield* makeProject();
      // In the project it fits into the 260 letters that Windows allows by default, in a run not.
      const long = `${"long/".repeat(30)}file.txt`;
      write(folder, long, "by the person\n");
      yield* git(folder, "add", "--all");
      yield* git(folder, "commit", "--quiet", "-m", "A long path");
      const run = yield* makeRun(folder);
      write(run.folder, long, "by the agent\n");
      expect(yield* git(run.folder, "status", "--porcelain")).toBe(` M ${long}\n`);
      expect(yield* mergeSeen({ folder: run.folder, projectFolder: folder })).toMatchObject({
        merged: true,
        files: [long],
      });
      expect(read(folder, long)).toBe("by the agent\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "runs the preparing command once in the new folder, and starts afresh after it failed",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder } = yield* makeProject();
      const failing = makeRun(folder, { prepareCommand: "echo out&& echo wrong>&2&& exit 3" });
      expect(yield* Effect.flip(failing)).toMatchObject({
        why: "prepareFailed",
        message: "The command that prepares the folder failed.",
        // The shell of Windows ends its lines in its own way.
        output: expect.stringMatching(/^out ?\r?\nwrong\r?\n$/),
      });
      expect(yield* git(folder, "for-each-ref", "refs/combraton")).toBe("");

      write(folder, "kept.txt", "newer\n");
      const command = { prepareCommand: `sh -c "echo once >> made.log; cat kept.txt"` };
      const run = yield* makeRun(folder, command);
      expect(run.prepareOutput).toBe("newer\n");
      write(run.folder, "work.txt", "work\n");
      // A server that restarted asks again. The work in the folder must stay.
      expect(yield* makeRun(folder, command)).toEqual(run);
      expect(read(run.folder, "work.txt")).toBe("work\n");
      expect(read(run.folder, "made.log")).toBe("once\n");
      const { folder: other } = yield* makeProject();
      expect((yield* Effect.flip(makeRun(other))).message).toContain("Another project");
      yield* folders.remove(run.folder);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "tells apart a project without git, without a commit, and one that is gone",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder, parent, remote } = yield* makeProject();
      expect(yield* folders.inspect(folder)).toBe("ready");
      expect(yield* folders.inspect(NodePath.join(folder, "src"))).toBe("ready");
      expect(yield* folders.inspect(remote)).toBe("notGit");
      write(folder, "node_modules/a/b.js", "");
      expect(yield* folders.inspect(NodePath.join(folder, "node_modules/a"))).toBe("notGit");
      const empty = NodePath.join(parent, "empty");
      yield* git(parent, "init", "--quiet", empty);
      expect(yield* folders.inspect(empty)).toBe("noCommit");
      const gone = yield* Effect.flip(folders.inspect(NodePath.join(parent, "gone")));
      expect(gone.why).toBe("folderMissing");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "removes only the folder of a run that is not open",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const sql = yield* SqlClient.SqlClient;
      const { worktreesDir } = yield* ServerConfig.ServerConfig;
      const { folder: projectFolder } = yield* makeProject();
      const { folder } = yield* makeRun(projectFolder);
      const runs = NodePath.resolve(folder, "../..");
      // For a path of two levels, the app would put a missing folder back as a worktree.
      expect(NodePath.relative(worktreesDir, folder)).toBe(
        NodePath.join("combraton-runs/run-1/files"),
      );
      const chat = NodePath.join(worktreesDir, "project", "chat");
      write(chat, "work.txt", "work\n");
      NodeFS.symlinkSync(projectFolder, NodePath.join(runs, "linked"));
      const before = yield* readProject(projectFolder);
      for (const wrong of [
        projectFolder,
        chat,
        worktreesDir,
        runs,
        `${runs}/`,
        NodePath.dirname(folder),
        `${folder}/../../../project/chat`,
        NodePath.join(runs, "linked"),
        NodePath.join(runs, "linked", "src"),
        NodePath.join(runs, "linked", "files"),
        "run-1",
        "/",
        "",
      ]) {
        const error = yield* Effect.flip(folders.remove(wrong));
        expect(error.message, wrong).toContain("so it stays");
      }
      expect(yield* readProject(projectFolder)).toEqual(before);
      expect(read(chat, "work.txt")).toBe("work\n");

      const event = (number: number, type: string) => sql`
        INSERT INTO run_events (run_id, number, at, event)
        VALUES ('run-1', ${number}, '2026-12-24T10:00:00.000Z', ${`{"type":"${type}"}`})
      `;
      yield* event(1, "paused");
      expect(yield* Effect.flip(folders.remove(folder))).toMatchObject({ why: "notNow" });
      expect(NodeFS.existsSync(folder)).toBe(true);
      yield* event(2, "ended");
      yield* folders.remove(folder);
      yield* folders.remove(folder);
      expect(NodeFS.readdirSync(runs)).toEqual(["linked"]);
      expect(yield* git(projectFolder, "for-each-ref", "refs/combraton")).toBe("");
      expect(yield* Effect.flip(folders.save(folder))).toMatchObject({ why: "folderMissing" });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
