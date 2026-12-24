// oxlint-disable effecttsgo/node-builtin-import -- the tests change links and folders themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { RunFolders } from "@combraton/runner";
import { CheckpointRef } from "@combraton-base/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as CheckpointStore from "../checkpointing/CheckpointStore.ts";
import * as VcsDriverRegistry from "../vcs/VcsDriverRegistry.ts";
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
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const layerWithChats = CheckpointStore.layer.pipe(
  Layer.provide(VcsDriverRegistry.layer),
  Layer.provideMerge(layerFolders),
  Layer.provideMerge(NodeCrypto.layer),
);

/** A point as the app makes one itself after each turn of a chat. */
const savePointOfChat = Effect.fn("savePointOfChat")(function* (folder: string, turn: number) {
  const store = yield* CheckpointStore.CheckpointStore;
  const checkpointRef = CheckpointRef.make(`refs/combraton/checkpoints/chat/turn/${turn}`);
  yield* store.captureCheckpoint({ cwd: folder, checkpointRef });
  return { folder, ref: checkpointRef };
});

it.live(
  "understands the points that a chat makes in the folder of a run",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      yield* makeEdits(home);
      const { folder } = yield* makeRun(home);
      write(folder, "one.txt", "one\n");
      const to = yield* savePointOfChat(folder, 1);
      const atPoint = readFiles(folder);
      write(folder, "one.txt", "later\n");
      write(folder, "two.txt", "two\n");

      const second = yield* makeRun(home, { runId: "run-2", from: to });
      expect(readFiles(second.folder)).toEqual(atPoint);
      const changes = yield* folders.changes(second.folder);
      expect(changes.map(({ path }) => path)).toEqual(["one.txt"]);
      expect(yield* folders.restore({ folder, to })).toEqual(["one.txt", "two.txt"]);
      expect(readFiles(folder)).toEqual(atPoint);
    }).pipe(Effect.scoped, Effect.provide(layerWithChats)),
  slow,
);

it.live(
  "starts a run where a chat in the person's own folder stopped",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      write(home, "chat.txt", "by the chat\n");
      const from = yield* savePointOfChat(home, 1);
      write(home, "chat.txt", "by the person\n");
      const before = yield* readProject(home);
      const { folder } = yield* makeRun(home, { from });
      expect(read(folder, "chat.txt")).toBe("by the chat\n");
      expect(yield* folders.changes(folder)).toEqual([]);
      write(folder, "chat.txt", "by the run\n");
      write(folder, "new.txt", "by the run\n");
      const merge = yield* folders.mergeInto({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: false, clash: ["chat.txt"] });
      expect(yield* readProject(home)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerWithChats)),
  slow,
);

it.live(
  "restores from another repository, and keeps what it took away as a point",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: first } = yield* makeProject();
      const { folder: project } = yield* makeProject();
      const { folder: second } = yield* makeRun(project);
      write(first, "never committed é.txt", "loose\n");
      const to = yield* folders.save(first);
      write(second, "kept.txt", "precious\n");
      expect(yield* folders.restore({ folder: second, to })).toEqual([
        "kept.txt",
        "never committed é.txt",
      ]);
      expect(readFiles(second)).toEqual(readFiles(first));
      const [ref = ""] = (yield* git(
        second,
        "for-each-ref",
        "--format=%(refname)",
        "refs/combraton/points",
      )).split("\n");
      yield* folders.restore({ folder: second, to: { folder: second, ref } });
      expect(read(second, "kept.txt")).toBe("precious\n");
      const gone = folders.restore({ folder: second, to: { folder: second, ref: "refs/none" } });
      expect(yield* Effect.flip(gone)).toMatchObject({ why: "notFound" });
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "takes files along that git was told not to look at, and files in the middle of a merge",
  () =>
    Effect.gen(function* () {
      const { folder: home } = yield* makeProject();
      yield* git(home, "checkout", "--quiet", "-b", "other");
      write(home, "changed.txt", "other\n");
      yield* git(home, "commit", "--all", "--quiet", "-m", "Other");
      yield* git(home, "checkout", "--quiet", "main");
      write(home, "changed.txt", "main\n");
      yield* git(home, "commit", "--all", "--quiet", "-m", "Main");
      yield* git(home, "merge", "other").pipe(Effect.exit);
      expect(read(home, "changed.txt")).toContain("<<<<<<<");
      yield* git(home, "update-index", "--assume-unchanged", "kept.txt");
      yield* git(home, "update-index", "--skip-worktree", "staged.txt");
      write(home, "kept.txt", "hidden from git\n");
      write(home, "staged.txt", "hidden from git\n");
      const before = yield* readProject(home);
      const { folder } = yield* makeRun(home);
      expect(readFiles(folder)).toEqual(before.files);
      expect(yield* readProject(home)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "works from a worktree of the person, and with names that mean something to git or a shell",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: main, parent } = yield* makeProject();
      const home = NodePath.join(parent, "a worktree");
      yield* git(main, "worktree", "add", "--quiet", "-b", "side", home);
      write(home, "kept.txt", "in the worktree\n");
      const { folder } = yield* makeRun(home);
      expect(read(folder, "kept.txt")).toBe("in the worktree\n");
      expect(yield* git(folder, "branch", "--show-current")).toBe("side\n");
      const names = ["$(x).txt", "'q\".txt", "*.txt", "-n", ":(top)a", "[a].txt", "two\nlines"];
      for (const name of names) write(folder, name, "strange\n");
      const to = yield* folders.save(folder);
      const merge = yield* folders.mergeInto({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: true, files: names, kept: null });
      for (const name of names) expect(read(home, name)).toBe("strange\n");
      for (const name of names) NodeFS.rmSync(NodePath.join(folder, name));
      write(folder, ":new", "new\n");
      expect(yield* folders.restore({ folder, to })).toEqual([...names, ":new"].toSorted());
      expect(readFiles(folder)).toEqual(readFiles(home));
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "stops when the person saves a file while the merge gets ready",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: home } = yield* makeProject();
      // A filter of the project runs while the new files are made. This one plays the person.
      write(home, ".gitattributes", "kept.txt filter=person\n");
      yield* git(home, "config", "filter.person.clean", "cat");
      yield* git(home, "config", "filter.person.smudge", "cat");
      const { folder } = yield* makeRun(home);
      write(folder, "kept.txt", "by the agent\n");
      const types = `echo "typed just now" > "${home}/kept.txt"; cat`;
      yield* git(folder, "config", "filter.person.smudge", types);
      const merge = yield* folders.mergeInto({ folder, projectFolder: home });
      expect(merge).toEqual({ merged: false, clash: ["kept.txt"] });
      expect(read(home, "kept.txt")).toBe("typed just now\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
