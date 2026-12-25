// A project with git submodules: their files are copies in a run, and nothing of theirs ever changes.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at bytes, modes and links themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  layerFolders,
  link,
  makeProject,
  makeRun,
  mergeSeen,
  namesChanged,
  pins,
  read,
  readFiles,
  runIn,
  sumsOf,
  tryGit,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

const add = (home: string, from: string, path: string) =>
  git(home, "-c", "protocol.file.allow=always", "submodule", "--quiet", "add", from, path);

/** A project with the submodule `libs/other`, in which the person has changes of their own. */
const makeWithSubmodule = Effect.gen(function* () {
  const { folder: home } = yield* makeProject();
  const { folder: other } = yield* makeProject();
  write(other, "bin/hello.sh", "#!/bin/sh\necho hello\n");
  NodeFS.chmodSync(NodePath.join(other, "bin/hello.sh"), 0o755);
  link(other, "short", "bin/hello.sh");
  yield* git(other, "add", "--all");
  yield* git(other, "commit", "--quiet", "-m", "A command");
  yield* add(home, other, "libs/other");
  yield* git(home, "commit", "--quiet", "-m", "A submodule");
  const sub = NodePath.join(home, "libs/other");
  write(sub, "changed.txt", "by the person\n");
  write(sub, "new ü.txt", "never committed\n");
  write(sub, ".env", "SECRET=1\n");
  NodeFS.rmSync(NodePath.join(sub, "deleted.txt"));
  return { home, other, sub };
});

it.live(
  "gives a run the files of a submodule as the person has them, and changes no byte of theirs",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, sub } = yield* makeWithSubmodule;
      const before = sumsOf(home);
      const { folder } = yield* makeRun(home);
      const copy = NodePath.join(folder, "libs/other");
      const { ".env": _secret, ...theirs } = readFiles(sub);
      expect(readFiles(copy)).toEqual(theirs);
      expect(NodeFS.existsSync(NodePath.join(copy, ".git"))).toBe(false);
      expect(runIn(copy, "./short").toString()).toBe("hello\n");
      // Neither git nor the command that the brief names sees a change of the run.
      expect(yield* git(folder, "status", "--porcelain")).toBe("");
      expect(yield* git(folder, "diff", "refs/combraton/start", "--", ".")).toBe("");
      expect((yield* folders.changes(folder)).files).toEqual([]);
      expect(yield* folders.submodules!(folder)).toEqual(["libs/other"]);
      expect(yield* folders.mergeRisks({ folder, projectFolder: home })).toEqual({
        linesLost: [],
        filesLost: [],
        hasMovedOn: false,
      });
      expect(namesChanged(before, sumsOf(home))).toEqual(pins);
      yield* folders.remove(folder);
      expect(namesChanged(before, sumsOf(home)).filter((name) => name.endsWith("run-1"))).toEqual(
        [],
      );
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "keeps a change in a submodule out of the merge, and names the submodule",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home } = yield* makeWithSubmodule;
      const { folder } = yield* makeRun(home);
      const before = sumsOf(home);
      const to = yield* folders.save(folder);
      write(folder, "libs/other/kept.txt", "by the agent\n");
      write(folder, "libs/other/more.txt", "by the agent\n");
      yield* tryGit(folder, "add", "--all", "--force");
      const merge = { folder, projectFolder: home };
      expect((yield* folders.changes(folder)).files).toEqual([]);
      const { submodulesChanged } = yield* folders.mergeRisks(merge);
      expect(submodulesChanged).toEqual(["libs/other"]);
      expect(yield* mergeSeen(merge)).toEqual({ merged: true, files: [], kept: null });
      expect(namesChanged(before, sumsOf(home))).toEqual([]);

      write(folder, "kept.txt", "by the agent\n");
      expect(yield* mergeSeen(merge)).toEqual({ merged: true, files: ["kept.txt"], kept: null });
      expect(namesChanged(before, sumsOf(home))).toEqual(["kept.txt"]);
      expect(yield* folders.restore({ folder, to })).toEqual(["kept.txt"]);
      expect(read(folder, "libs/other/kept.txt")).toBe("by the agent\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live.each([
  ["removes a file in it", "rm libs/other/kept.txt"],
  ["removes it", "rm -r libs/other"],
  ["renames it", "mv libs/other libs/mine"],
  ["changes a file that git ignores and keeps", "echo more >> libs/other/forced.log"],
  ...(onWindows ? [] : [["changes only who can run a file", "chmod -x libs/other/bin/hello.sh"]]),
])(
  "names a submodule when an agent %s",
  ([, command = ""]) =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, sub } = yield* makeWithSubmodule;
      write(sub, "forced.log", "kept\n");
      yield* git(sub, "add", "--force", "forced.log");
      const { folder } = yield* makeRun(home);
      const merge = { folder, projectFolder: home };
      const before = sumsOf(home);
      expect((yield* folders.mergeRisks(merge)).submodulesChanged).toBe(undefined);
      runIn(folder, command);
      expect((yield* folders.mergeRisks(merge)).submodulesChanged).toEqual(["libs/other"]);
      const { files } = yield* folders.changes(folder);
      const listed = files.map(({ path }) => path);
      expect(listed.filter((path) => path.startsWith("libs/other"))).toEqual([]);
      expect((yield* mergeSeen(merge)).merged).toBe(true);
      const after = sumsOf(home);
      const changed = namesChanged(before, after).filter((name) => after[name] !== "folder");
      expect(changed).toEqual(listed);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "takes the submodule at the commit the person has, also when the project says another one",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, sub } = yield* makeWithSubmodule;
      yield* git(sub, "checkout", "--quiet", "--force", "HEAD^");
      const before = sumsOf(home);
      const { folder } = yield* makeRun(home);
      expect(read(folder, "libs/other/bin/hello.sh")).toBe(null);
      expect(yield* git(folder, "diff", "refs/combraton/start", "--", ".")).toBe("");
      expect((yield* folders.changes(folder)).files).toEqual([]);
      expect(namesChanged(before, sumsOf(home))).toEqual(pins);
      write(folder, "kept.txt", "by the agent\n");
      const merge = { folder, projectFolder: home };
      expect((yield* folders.mergeRisks(merge)).hasMovedOn).toBe(false);
      yield* git(sub, "checkout", "--quiet", "--force", "main");
      expect((yield* folders.mergeRisks(merge)).hasMovedOn).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "gives an empty folder for a submodule that is not checked out, and lets a command fetch it",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home } = yield* makeWithSubmodule;
      yield* git(home, "submodule", "--quiet", "deinit", "--force", "libs/other");
      const before = sumsOf(home);
      const { folder } = yield* makeRun(home);
      expect(NodeFS.readdirSync(NodePath.join(folder, "libs/other"))).toEqual([]);
      expect((yield* folders.changes(folder)).files).toEqual([]);
      const prepareCommand =
        "git -c protocol.file.allow=always submodule --quiet update --init --recursive";
      const second = yield* makeRun(home, { runId: "run-2", prepareCommand });
      expect(read(second.folder, "libs/other/kept.txt")).toBe("kept\nsecond line\n");
      const merge = { folder: second.folder, projectFolder: home };
      expect((yield* folders.mergeRisks(merge)).submodulesChanged).toBe(undefined);
      yield* folders.save(second.folder);
      write(second.folder, "libs/other/kept.txt", "by the agent\n");
      expect((yield* folders.mergeRisks(merge)).submodulesChanged).toEqual(["libs/other"]);
      expect(namesChanged(before, sumsOf(home))).toEqual([
        ...pins,
        ".git/refs/combraton/runs/run-2",
      ]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "leaves a copied submodule alone when the command that prepares a run updates submodules",
  () =>
    Effect.gen(function* () {
      const { home, sub } = yield* makeWithSubmodule;
      const prepareCommand = "git submodule update --init --recursive";
      const { folder } = yield* makeRun(home, { prepareCommand });
      const { ".env": _secret, ...theirs } = readFiles(sub);
      expect(readFiles(NodePath.join(folder, "libs/other"))).toEqual(theirs);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "copies a submodule inside a submodule, and gives a second path the person's files again",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { home, sub } = yield* makeWithSubmodule;
      const { folder: deep } = yield* makeProject();
      yield* add(sub, deep, "deep");
      write(sub, "deep/kept.txt", "deep, by the person\n");
      const before = sumsOf(home);
      const { folder } = yield* makeRun(home);
      expect(read(folder, "libs/other/deep/kept.txt")).toBe("deep, by the person\n");
      write(folder, "libs/other/deep/kept.txt", "by the agent\n");
      write(folder, "kept.txt", "by the agent\n");
      yield* git(folder, "commit", "--quiet", "--all", "-m", "By the agent");
      const from = yield* folders.save(folder);
      const second = yield* makeRun(home, { runId: "run-2", from });
      expect(read(second.folder, "libs/other/deep/kept.txt")).toBe("deep, by the person\n");
      expect(yield* folders.submodules!(second.folder)).toEqual(["libs/other"]);
      const { files } = yield* folders.changes(second.folder);
      expect(files.map(({ path }) => path)).toEqual(["kept.txt"]);
      for (const [one, changed] of [
        [folder, ["libs/other"]],
        [second.folder, undefined],
      ] as const) {
        const risks = yield* folders.mergeRisks({ folder: one, projectFolder: home });
        expect(risks.submodulesChanged).toEqual(changed);
      }
      expect(namesChanged(before, sumsOf(home))).toEqual([
        ...pins,
        ".git/refs/combraton/runs/run-2",
      ]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "refuses a link in a submodule that leads to the person's real files",
  () =>
    Effect.gen(function* () {
      const { home, sub } = yield* makeWithSubmodule;
      link(sub, "real", NodePath.join(sub, "bin"));
      const before = sumsOf(home);
      const { message } = yield* Effect.flip(makeRun(home));
      expect(message).toContain("The link libs/other/real leads to ");
      const after = namesChanged(before, sumsOf(home));
      expect(after.filter((name) => !name.startsWith(".git/refs/combraton"))).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "never writes into a repository that is in the way of a new file",
  () =>
    Effect.gen(function* () {
      const { home, other } = yield* makeWithSubmodule;
      const { folder } = yield* makeRun(home);
      write(folder, "tools/new.txt", "by the agent\n");
      // The person adds a submodule at that very place while the run works.
      yield* add(home, other, "tools");
      const before = sumsOf(home);
      expect(yield* mergeSeen({ folder, projectFolder: home })).toEqual({
        merged: false,
        why: "clash",
        clash: ["tools/new.txt"],
      });
      expect(namesChanged(before, sumsOf(home))).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "refuses a repository inside that is no submodule, and says what to do",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      const { folder: other } = yield* makeProject();
      yield* git(home, "clone", "--quiet", other, "inner");
      const before = sumsOf(home);
      expect((yield* Effect.flip(makeRun(home))).message).toBe(
        "There is another git repository in inner, and it is no submodule. Git keeps none of its files here, so a run would miss them. Let git ignore it (.gitignore), or make it a submodule (git submodule add). When git ignores it, you can tick it to give a run a copy.",
      );
      const changed = namesChanged(before, sumsOf(home));
      expect(changed.filter((name) => !name.startsWith(".git/refs/combraton"))).toEqual([]);
      yield* git(home, "add", "inner");
      yield* git(home, "commit", "--quiet", "-m", "By mistake");
      const { message } = yield* Effect.flip(makeRun(home));
      expect(message).toContain("(git rm --cached, then .gitignore), and commit that");
      write(home, ".gitignore", "inner/\n");
      yield* git(home, "rm", "--quiet", "--cached", "inner");
      const { folder } = yield* makeRun(home, { copyFiles: ["inner"] });
      expect(read(folder, "inner/kept.txt")).toBe("kept\nsecond line\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
