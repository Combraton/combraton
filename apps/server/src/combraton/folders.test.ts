// oxlint-disable effecttsgo/node-builtin-import -- the tests change modes and links themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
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
  readRemote,
  tryGit,
  write,
  mergeSeen,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

describe.each(["plain-", "a project é "])("a project in a folder named %s", (prefix) => {
  it.live(
    "gives the run the person's files as they are now, and leaves theirs alone",
    () =>
      Effect.gen(function* () {
        const { folder } = yield* makeProject(prefix);
        yield* makeEdits(folder);
        write(folder, "tool.sh", "#!/bin/sh\n");
        NodeFS.chmodSync(NodePath.join(folder, "tool.sh"), 0o755);
        NodeFS.symlinkSync("kept.txt", NodePath.join(folder, "a link"));
        yield* git(folder, "mv", "kept.txt", "renamed.txt");
        const before = yield* readProject(folder);

        const run = yield* makeRun(folder);
        expect(run.prepareOutput).toBe(null);
        const { ".env": secret, ...rest } = before.files;
        expect(secret).toBeDefined();
        expect(readFiles(run.folder)).toEqual(rest);
        expect(yield* readProject(folder)).toEqual(before);
      }).pipe(Effect.scoped, Effect.provide(layerFolders)),
    slow,
  );

  it.live(
    "lets no push out of the run's folder, while the person can still push",
    () =>
      Effect.gen(function* () {
        const { folder, remote } = yield* makeProject(prefix);
        const { folder: run } = yield* makeRun(folder);
        write(run, "kept.txt", "by the agent\n");
        yield* git(run, "commit", "--all", "--quiet", "-m", "By the agent");
        const before = yield* readRemote(remote);
        yield* git(run, "remote", "add", "mine", remote);
        for (const args of [
          ["push"],
          ["push", "--force"],
          ["push", "mine", "main"],
          ["push", "--force", remote, "HEAD:main"],
          ["push", "--no-verify", "--force", remote, "HEAD:main"],
          ["push", `file://${remote}`, "HEAD:other"],
        ]) {
          expect((yield* tryGit(run, ...args)).exitCode, args.join(" ")).not.toBe(0);
        }
        // A rule of the person that is more exact than ours wins, so the hook must hold there.
        const rule = ["-c", `url.${remote}.pushInsteadOf=${remote}`];
        const refused = yield* tryGit(run, ...rule, "push", remote, "HEAD:main");
        expect(refused.exitCode).not.toBe(0);
        expect(refused.stderr).toContain("Pushing is off");
        expect(yield* readRemote(remote)).toBe(before);

        write(folder, "kept.txt", "by the person\n");
        yield* git(folder, "commit", "--all", "--quiet", "-m", "By the person");
        yield* git(folder, "push", "--quiet");
        const pushed = yield* git(folder, "rev-parse", "main");
        expect(yield* readRemote(remote)).toBe(`${pushed.trim()} commit\trefs/heads/main\n`);
      }).pipe(Effect.scoped, Effect.provide(layerFolders)),
    slow,
  );

  it.live(
    "starts a second path from a saved point, which counts from the start of the first",
    () =>
      Effect.gen(function* () {
        const folders = yield* RunFolders;
        const { folder: projectFolder } = yield* makeProject(prefix);
        yield* makeEdits(projectFolder);
        const first = yield* makeRun(projectFolder);
        write(first.folder, "one.txt", "one\n");
        const statusBefore = yield* git(first.folder, "status", "--porcelain=v2");
        const from = yield* folders.save(first.folder);
        expect(yield* git(first.folder, "status", "--porcelain=v2")).toBe(statusBefore);
        const atPoint = readFiles(first.folder);
        write(first.folder, "two.txt", "two\n");
        write(first.folder, "one.txt", "changed later\n");

        const second = yield* makeRun(projectFolder, { runId: "run-2", from });
        expect(readFiles(second.folder)).toEqual(atPoint);
        // The person finds their own last commit and no commit of ours.
        const head = yield* git(projectFolder, "rev-parse", "HEAD");
        expect(yield* git(second.folder, "rev-parse", "HEAD")).toBe(head);
        expect(yield* git(second.folder, "branch", "--show-current")).toBe("main\n");

        yield* folders.remove(first.folder);
        write(second.folder, "other.txt", "other\n");
        const { files: changes } = yield* folders.changes(second.folder);
        expect(changes.map(({ path, how }) => [path, how])).toEqual([
          ["one.txt", "added"],
          ["other.txt", "added"],
        ]);
        yield* mergeSeen({ folder: second.folder, projectFolder });
        expect(read(projectFolder, "one.txt")).toBe("one\n");
        expect(read(projectFolder, "other.txt")).toBe("other\n");
        expect(read(projectFolder, "two.txt")).toBe(null);
      }).pipe(Effect.scoped, Effect.provide(layerFolders)),
    slow,
  );
});

it.live(
  "keeps the commits an agent made on a second path, but commits nothing itself",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder } = yield* makeProject();
      const first = yield* makeRun(folder);
      write(first.folder, "kept.txt", "by the agent\n");
      yield* git(first.folder, "commit", "--all", "--quiet", "-m", "By the agent");
      write(first.folder, "loose.txt", "loose\n");
      const from = yield* folders.save(first.folder);
      const second = yield* makeRun(folder, { runId: "run-2", from });
      const log = yield* git(second.folder, "log", "--format=%an: %s");
      expect(log).toBe("A Person: By the agent\nA Person: First\n");
      expect(yield* git(second.folder, "status", "--porcelain")).toBe("?? loose.txt\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "puts files back, names them, and leaves the ignored ones, also when they are ignored no more",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: projectFolder } = yield* makeProject();
      write(projectFolder, ".env", "SECRET=1\n");
      const { folder } = yield* makeRun(projectFolder, { copyFiles: [".env"] });
      const before = readFiles(folder);
      const to = yield* folders.save(folder);

      write(folder, "kept.txt", "changed\n");
      write(folder, "new/file.txt", "new\n");
      write(folder, ".gitignore", "nothing\n");
      write(folder, ".env", "SECRET=2\n");
      NodeFS.rmSync(NodePath.join(folder, "deleted.txt"));
      yield* git(folder, "add", "--all");
      yield* git(folder, "commit", "--quiet", "-m", "By the agent");
      const names = [".gitignore", "deleted.txt", "kept.txt", "new/file.txt"];
      expect(yield* folders.restore({ folder, to })).toEqual(names);
      expect(read(folder, ".env")).toBe("SECRET=2\n");
      expect(NodeFS.existsSync(NodePath.join(folder, "new"))).toBe(false);
      write(folder, ".env", "SECRET=1\n");
      expect(readFiles(folder)).toEqual(before);
      expect(yield* folders.restore({ folder, to })).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "gives each file its own patch, whatever stands after a lone carriage return in one of them",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: projectFolder } = yield* makeProject();
      const { folder } = yield* makeRun(projectFolder);
      write(folder, "a.test.txt", "one\rdiff --git a/x b/x\n");
      write(folder, "b.test.txt", "two\rBinary files are large\n");
      write(folder, "c.test.txt", "three\n");
      const { files } = yield* folders.changes(folder);
      expect(
        files.map(({ patch }) => patch?.split("\n").filter((line) => /^\+[^+]/.test(line))),
      ).toEqual([["+one\rdiff --git a/x b/x"], ["+two\rBinary files are large"], ["+three"]]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "shows a patch for every changed file, and none for a binary one",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: projectFolder } = yield* makeProject();
      write(projectFolder, "kept.txt", "by the person\n");
      const { folder } = yield* makeRun(projectFolder);
      expect((yield* folders.changes(folder)).files).toEqual([]);
      write(folder, "kept.txt", "diff --git a/x b/x\n");
      write(folder, "picture.png", new Uint8Array([137, 80, 0, 1]));
      NodeFS.rmSync(NodePath.join(folder, "changed.txt"));
      NodeFS.symlinkSync("kept.txt", NodePath.join(folder, "changed.txt"));
      NodeFS.rmSync(NodePath.join(folder, "deleted.txt"));
      const { files: changes } = yield* folders.changes(folder);
      const patches = new Map(changes.map(({ path, patch }) => [path, patch]));
      expect(changes.map(({ path, how }) => `${how} ${path}`)).toEqual([
        "changed changed.txt",
        "removed deleted.txt",
        "changed kept.txt",
        "added picture.png",
      ]);
      expect(patches.get("kept.txt")).toMatch(/\n-by the person\n\+diff --git a\/x b\/x\n$/);
      expect(patches.get("changed.txt")).toContain("new file mode 120000");
      expect(patches.get("deleted.txt")).toContain("\n-deleted\n");
      expect(patches.get("picture.png")).toBe(null);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
