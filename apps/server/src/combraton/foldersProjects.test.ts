// oxlint-disable effecttsgo/node-builtin-import -- the tests change modes and links themselves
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
  read,
  readFiles,
  readProject,
  write,
  mergeSeen,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const inside = (folder: string, name: string) => NodePath.join(folder, name);

it.live(
  "works in a folder inside a larger repository",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const projectFolder = inside(home, "src");
      write(home, "kept.txt", "by the person\n");
      write(projectFolder, "a.log", "ignored\n");
      const run = yield* makeRun(projectFolder, { copyFiles: ["a.log"] });
      expect(NodePath.basename(run.folder)).toBe("src");
      expect(Object.keys(readFiles(run.folder))).toEqual(["a.log", "deep ü/inner.txt"]);
      const to = yield* folders.save(run.folder);
      write(run.folder, "deep ü/inner.txt", "by the agent\n");
      write(run.folder, "../kept.txt", "by the agent\n");
      const files = ["../kept.txt", "deep ü/inner.txt"];
      expect((yield* folders.changes(run.folder)).files.map(({ path }) => path)).toEqual(files);
      expect(yield* mergeSeen({ folder: run.folder, projectFolder })).toEqual({
        merged: true,
        files,
        kept: null,
      });
      expect(read(home, "kept.txt")).toBe("by the agent\n");
      expect(yield* folders.restore({ folder: run.folder, to })).toEqual(files);
      yield* folders.remove(run.folder);
      expect(NodeFS.existsSync(NodePath.dirname(run.folder))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "keeps the line ends of a project that uses core.autocrlf",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      yield* git(home, "config", "core.autocrlf", "true");
      write(home, "windows.txt", "one\r\ntwo\r\n");
      yield* git(home, "add", "--all");
      yield* git(home, "commit", "--quiet", "-m", "Windows");
      const { folder } = yield* makeRun(home);
      expect(read(folder, "windows.txt")).toBe("one\r\ntwo\r\n");
      expect((yield* folders.changes(folder)).files).toEqual([]);
      write(folder, "windows.txt", "one\r\n2\r\n");
      const merge = { folder, projectFolder: home };
      expect(yield* mergeSeen(merge)).toEqual({
        merged: true,
        files: ["windows.txt"],
        kept: null,
      });
      expect(read(home, "windows.txt")).toBe("one\r\n2\r\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "refuses a project with another repository inside, in one sentence",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      const { folder: other } = yield* makeProject();
      const submodule = ["submodule", "--quiet", "add", other, "libs/other"];
      yield* git(home, "-c", "protocol.file.allow=always", ...submodule);
      yield* git(home, "commit", "--quiet", "-m", "A submodule");
      const before = yield* readProject(home);
      const error = yield* Effect.flip(makeRun(home));
      expect(error.message).toBe(
        "This project has another git repository inside it (libs/other). A workflow cannot run in such a project yet.",
      );
      expect(yield* readProject(home)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "runs no hook of the person",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home, parent } = yield* makeProject();
      const names = ["pre-commit", "pre-push", "post-checkout", "post-index-change"];
      for (const name of [...names, "reference-transaction", "commit-msg"]) {
        write(home, `.git/hooks/${name}`, `#!/bin/sh\necho ${name} >> "${parent}/ran"\n`);
        NodeFS.chmodSync(inside(home, `.git/hooks/${name}`), 0o755);
      }
      const { folder } = yield* makeRun(home);
      write(folder, "kept.txt", "by the agent\n");
      yield* git(folder, "commit", "--all", "--quiet", "-m", "By the agent");
      const to = yield* folders.save(folder);
      yield* folders.restore({ folder, to });
      yield* folders.changes(folder);
      yield* mergeSeen({ folder, projectFolder: home });
      yield* folders.save(home);
      yield* folders.remove(folder);
      expect(read(parent, "ran")).toBe(null);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "keeps the start of a run when the person rewrites history and cleans up",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, "staged.txt", "only ever staged\n");
      yield* git(home, "add", "staged.txt");
      const { folder } = yield* makeRun(home);
      write(folder, "kept.txt", "by the agent\n");
      write(home, "changed.txt", "a new beginning\n");
      yield* git(home, "checkout", "--quiet", "--orphan", "fresh");
      yield* git(home, "rm", "--force", "--quiet", "--cached", "-r", ".");
      yield* git(home, "add", "changed.txt");
      yield* git(home, "commit", "--quiet", "-m", "Fresh");
      yield* git(home, "branch", "-D", "main");
      yield* git(home, "update-ref", "-d", "refs/remotes/origin/main");
      yield* git(home, "reflog", "expire", "--expire=now", "--all");
      yield* git(home, "gc", "--quiet", "--prune=now");
      expect((yield* folders.changes(folder)).files.map(({ path }) => path)).toEqual(["kept.txt"]);
      expect(yield* git(folder, "log", "--format=%s", "HEAD")).toBe("First\n");
      expect(yield* git(folder, "show", "refs/combraton/start:staged.txt")).toBe(
        "only ever staged\n",
      );
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
