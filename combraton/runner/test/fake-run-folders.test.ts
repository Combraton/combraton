import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as FileSystem from "effect/FileSystem";

import { type NewRunFolder, RunFolders, StepRunner } from "../src/index.ts";
import { readFolder, writeFolder } from "../src/testing/folder-files.ts";
import { layerFakeRunFolders, layerFakeStepRunner } from "../src/testing/index.ts";

const layerFakes = Layer.mergeAll(
  layerFakeRunFolders,
  layerFakeStepRunner(({ folder, brief }) =>
    writeFolder(folder, new Map([[brief, "new"]])).pipe(Effect.as({ result: "Wrote it" })),
  ),
).pipe(Layer.provideMerge(NodeServices.layer));

/** A project with a file, an ignored file and a loose one. */
const makeProject = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const projectFolder = yield* fs.makeTempDirectoryScoped({ prefix: "a project é " });
  yield* writeFolder(
    projectFolder,
    new Map([
      ["old.txt", "old"],
      [".gitignore", ".env\nbuild\n"],
      [".env", "secret"],
      ["build/a.js", "a"],
    ]),
  );
  const input: NewRunFolder = {
    runId: "run-1",
    projectFolder,
    copyFiles: [".env"],
    prepareCommand: null,
    from: null,
  };
  return input;
});
const put = (folder: string, name: string, text: string) =>
  writeFolder(folder, new Map([[name, text]]));

it.live("a second path from step 2 still counts from the start of the first", () =>
  Effect.gen(function* () {
    const folders = yield* RunFolders;
    const runner = yield* StepRunner;
    const input = yield* makeProject;
    const { folder } = yield* folders.create(input);
    const write = Effect.fnUntraced(function* (inFolder: string, name: string) {
      const step = yield* runner.startStep({
        key: `${inFolder}/${name}`,
        projectId: "project",
        kind: "agent",
        folder: inFolder,
        title: name,
        agent: "codex",
        brief: name,
        files: "changes",
      });
      yield* runner.waitForStep(step);
      return step;
    });
    yield* write(folder, "one.txt");
    const two = yield* write(folder, "two.txt");
    yield* write(folder, "three.txt");

    const { files: from } = yield* runner.savePoint({ chatId: two.chatId });
    const second = yield* folders.create({ ...input, runId: "run-2", from });
    yield* write(second.folder, "other.txt");
    const names = ["one.txt", "other.txt", "two.txt"];
    const { state: seen, files } = yield* folders.changes(second.folder);
    expect(files.map(({ path }) => path)).toEqual(names);
    const merge = { folder: second.folder, projectFolder: input.projectFolder, seen };
    expect(yield* folders.mergeInto(merge)).toEqual({ merged: true, files: names, kept: null });
    const project = yield* readFolder(input.projectFolder);
    expect([...project.keys()]).toEqual(expect.arrayContaining(names));
    expect(project.has("three.txt")).toBe(false);
  }).pipe(Effect.scoped, Effect.provide(layerFakes)),
);

it.live("keeps what the person changed after the chat that became step one", () =>
  Effect.gen(function* () {
    const input = yield* makeProject;
    const { projectFolder } = input;
    const layerWithChat = layerFakeStepRunner(() => Effect.succeed({}), { chat: projectFolder });
    yield* Effect.gen(function* () {
      const folders = yield* RunFolders;
      const runner = yield* StepRunner;
      const point = yield* runner.savePoint({ chatId: "chat" });
      yield* put(projectFolder, "old.txt", "by the person");
      const { folder } = yield* folders.create(input);

      yield* runner.branchFrom(point, folder, "run-2/a/1");
      expect((yield* readFolder(folder)).get("old.txt")).toBe("by the person");
      const { state: seen } = yield* folders.changes(folder);
      expect(yield* folders.mergeInto({ folder, projectFolder, seen })).toEqual({
        merged: true,
        files: [],
        kept: null,
      });
      expect((yield* readFolder(projectFolder)).get("old.txt")).toBe("by the person");
    }).pipe(Effect.provide(layerWithChat));
  }).pipe(Effect.scoped, Effect.provide(layerFakes)),
);

it.live("puts files back and says which, and leaves the ignored ones", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const folders = yield* RunFolders;
    const { folder } = yield* folders.create(yield* makeProject);
    const before = yield* readFolder(folder);
    expect([...before.keys()]).toEqual([".env", ".gitignore", "old.txt"]);
    const to = yield* folders.save(folder);

    yield* put(folder, "new.txt", "new");
    yield* put(folder, ".env", "changed");
    yield* fs.remove(`${folder}/old.txt`);
    expect(yield* folders.restore({ folder, to })).toEqual(["new.txt", "old.txt"]);
    expect(yield* readFolder(folder)).toEqual(new Map([...before, [".env", "changed"]]));
    expect(yield* folders.restore({ folder, to })).toEqual([]);
  }).pipe(Effect.scoped, Effect.provide(layerFakes)),
);

it.live("touches nothing after a clash", () =>
  Effect.gen(function* () {
    const folders = yield* RunFolders;
    const input = yield* makeProject;
    const { projectFolder } = input;
    const { folder } = yield* folders.create(input);
    yield* put(folder, "new.txt", "new");
    yield* put(folder, "old.txt", "by the agent");
    yield* put(projectFolder, "old.txt", "by the person");
    const before = yield* readFolder(projectFolder);
    const { state: seen } = yield* folders.changes(folder);
    const merge = { folder, projectFolder, seen };
    const clash = { merged: false, why: "clash", clash: ["old.txt"] };
    expect(yield* folders.mergeInto(merge)).toEqual(clash);
    yield* put(folder, "new.txt", "newer than what the person saw");
    expect(yield* folders.mergeInto(merge)).toEqual({ merged: false, why: "notSeen" });
    expect(yield* readFolder(projectFolder)).toEqual(before);
  }).pipe(Effect.scoped, Effect.provide(layerFakes)),
);

it.live("asks for a git project, lists the ignored files and shows why preparing failed", () =>
  Effect.gen(function* () {
    const folders = yield* RunFolders;
    const input = yield* makeProject;
    expect(yield* folders.inspect(input.projectFolder)).toBe("notGit");
    yield* put(input.projectFolder, ".git/HEAD", "");
    expect(yield* folders.inspect(input.projectFolder)).toBe("ready");
    expect(yield* folders.ignoredFiles(input.projectFolder)).toEqual([".env", "build/a.js"]);
    const error = yield* Effect.flip(folders.create({ ...input, prepareCommand: "false" }));
    expect(error).toMatchObject({ why: "prepareFailed", output: "false: it did not work" });
    const ready = yield* folders.create({ ...input, prepareCommand: "npm install" });
    expect(ready.prepareOutput).toBe("npm install: done");
    yield* folders.remove(ready.folder);
    yield* folders.remove(ready.folder);
    expect(yield* Effect.flip(folders.save(ready.folder))).toMatchObject({ why: "folderMissing" });
  }).pipe(Effect.scoped, Effect.provide(layerFakes)),
);
