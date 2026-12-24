// Files that git does not show, or that change all the time, must not be lost or stop a run.
// oxlint-disable effecttsgo/node-builtin-import -- the tests move, link and remove files themselves
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ServerConfig from "../config.ts";
import {
  git,
  instead,
  layerFolders,
  layerFoldersIn,
  makeProject,
  makeRun,
  read,
  readFiles,
  write,
  mergeSeen,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const nobody = ["-c", "user.name=A", "-c", "user.email=a@example.com"];

it.live.each(["a first run", "a chat"])(
  "never deletes a copied file that the point of %s still has",
  (whose) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, ".gitignore", "*.log\n");
      write(home, ".env", "SECRET=1\n");
      const first = whose === "a chat" ? home : (yield* makeRun(home)).folder;
      const from = yield* folders.save(first);
      write(home, ".gitignore", "*.log\n.env\n");
      const { folder } = yield* makeRun(home, { runId: "run-2", from, copyFiles: [".env"] });
      write(folder, "new.txt", "by the agent\n");
      const { files: changes } = yield* folders.changes(folder);
      expect(changes.map(({ path }) => path)).toEqual(["new.txt"]);
      const merge = yield* mergeSeen({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files: ["new.txt"], kept: null });
      expect(read(home, ".env")).toBe("SECRET=1\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "never deletes a file because the agent made git ignore it",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, "notes.txt", "never committed\n");
      const { folder } = yield* makeRun(home);
      write(folder, ".gitignore", "notes.txt\nkept.txt\ndeleted.txt\n");
      yield* git(folder, "rm", "--quiet", "--cached", "kept.txt");
      NodeFS.rmSync(NodePath.join(folder, "deleted.txt"));
      const files = [".gitignore", "deleted.txt"];
      expect((yield* folders.changes(folder)).files.map(({ path }) => path)).toEqual(files);
      // A second path from here knows the files too.
      const from = yield* folders.save(folder);
      const second = yield* makeRun(home, { runId: "run-2", from });
      expect(read(second.folder, "notes.txt")).toBe("never committed\n");
      const merge = yield* mergeSeen({ folder: second.folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files, kept: null });
      expect(read(home, "notes.txt")).toBe("never committed\n");
      expect(read(home, "kept.txt")).toBe("kept\nsecond line\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "counts the files of a repository inside once its .git is gone, also after a commit",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      // The run starts with a file that is in no commit, in the folder that becomes a repository.
      write(home, "inner/work.txt", "work\n");
      const { folder } = yield* makeRun(home);
      const inner = NodePath.join(folder, "inner");
      yield* git(inner, "init", "--quiet");
      yield* git(inner, "add", "--all");
      yield* git(inner, ...nobody, "commit", "--quiet", "-m", "Inner");
      yield* git(folder, "add", "inner");
      yield* git(folder, ...nobody, "commit", "--quiet", "-m", "Outer");
      yield* git(folder, "worktree", "add", "--quiet", "tree");
      const sentence = (name: string) =>
        `There is a git repository of its own in ${name}, and its files cannot be kept. Remove ${name}/.git and try again.`;
      yield* folders.changes(folder);
      const merge = mergeSeen({ folder, projectFolder: home });
      for (const call of [Effect.asVoid(folders.save(folder)), Effect.asVoid(merge)]) {
        expect((yield* Effect.flip(call)).message).toBe(sentence("inner"));
      }
      NodeFS.rmSync(NodePath.join(inner, ".git"), { recursive: true });
      expect((yield* Effect.flip(folders.save(folder))).message).toBe(sentence("tree"));
      NodeFS.rmSync(NodePath.join(folder, "tree/.git"));
      const { ref } = yield* folders.save(folder);
      const names = yield* git(folder, "ls-tree", "-r", "--name-only", ref);
      expect(names).toContain("inner/work.txt");
      expect(names).toContain("tree/kept.txt");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

/** A program that an agent left running. It writes into two files without a pause. */
const startWriting = (folder: string) =>
  Effect.acquireRelease(
    Effect.promise(async () => {
      const loop = "echo ready; while :; do echo x >> new.out; echo x >> old.out; done";
      const program = NodeChildProcess.spawn("/bin/sh", ["-c", loop], { cwd: folder });
      await new Promise((ready) => program.stdout.once("data", ready));
      return program;
    }),
    (program) => Effect.sync(() => program.kill("SIGKILL")),
  );

it.live(
  "restores while a program goes on writing",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      write(folder, "old.out", "at the point\n");
      const to = yield* folders.save(folder);
      write(folder, "new.out", "since then\n");
      yield* startWriting(folder);
      for (const text of ["one\n", "two\n", "three\n", "four\n", "five\n"]) {
        write(folder, "kept.txt", text);
        expect(yield* folders.restore({ folder, to })).toContain("kept.txt");
        expect(read(folder, "kept.txt")).toBe("kept\nsecond line\n");
      }
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "keeps in a point what was written right before a file is restored",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      const { folder } = yield* makeRun(home);
      write(folder, "old.out", "at the point\n");
      const to = yield* folders.save(folder);
      write(folder, "old.out", "later\n");
      write(folder, "new.out", "later\n");
      const newest: Record<string, string> = {};
      yield* instead("rename", (real) => async (from, target) => {
        const name = NodePath.basename(`${from}`);
        if (NodePath.dirname(`${from}`) === folder && name.endsWith(".out")) {
          newest[name] = `newest of ${name}\n`;
          write(folder, name, newest[name] ?? "");
        }
        return real(from, target);
      });
      expect(yield* folders.restore({ folder, to })).toEqual(["new.out", "old.out"]);
      expect(read(folder, "old.out")).toBe("at the point\n");
      expect(read(folder, "new.out")).toBe(null);
      expect(Object.keys(newest)).toEqual(["new.out", "old.out"]);
      const refs = yield* git(
        folder,
        "for-each-ref",
        "--format=%(refname)",
        "refs/combraton/points",
      );
      const kept = yield* Effect.forEach(refs.trim().split("\n"), (ref) =>
        git(folder, "grep", "-h", "newest of", ref).pipe(
          Effect.catchDefect(() => Effect.succeed("")),
        ),
      );
      expect(kept).toContain("newest of new.out\nnewest of old.out\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "remembers a merge that was cut off when the run is removed while the disk is away",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { baseDir } = yield* ServerConfig.ServerConfig;
      const { folder: home } = yield* makeProject();
      write(home, "changed.txt", "by the person\n");
      const before = readFiles(home);
      const { folder } = yield* makeRun(home);
      write(folder, "changed.txt", "by the agent\n");
      write(folder, "kept.txt", "by the agent\n");
      const away = `${home} away`;
      yield* instead("rename", (real) => async (from, to) => {
        if (`${from}` === NodePath.join(home, "kept.txt")) NodeFS.renameSync(home, away);
        return real(from, to);
      });
      const merge = mergeSeen({ folder, projectFolder: home });
      expect((yield* Effect.flip(merge)).message).toMatch(/Connect its disk and try again\.$/);
      yield* folders.remove(folder);
      expect(NodeFS.existsSync(folder)).toBe(false);
      NodeFS.renameSync(away, home);
      expect(read(home, "changed.txt")).toBe("by the agent\n");
      const start = Effect.asVoid(RunFolders);
      yield* start.pipe(Effect.provide(layerFoldersIn(baseDir), { local: true }));
      expect(readFiles(home)).toEqual(before);
      expect(NodeFS.existsSync(NodePath.dirname(folder))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "goes on when an agent has only a part of the files in its folder",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, "docs/notes.txt", "never committed\n");
      write(home, "docs/deep/notes.txt", "never committed\n");
      const { folder } = yield* makeRun(home);
      yield* git(folder, "sparse-checkout", "set", "src");
      write(folder, "docs/notes.txt", "by the agent\n");
      const { files } = yield* folders.changes(folder);
      expect(files.map(({ path }) => path)).toEqual(["docs/notes.txt"]);
      yield* folders.save(folder);
      const merge = yield* mergeSeen({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files: ["docs/notes.txt"], kept: null });
      expect(read(home, "docs/deep/notes.txt")).toBe("never committed\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
