// The app is ended while a path goes into the person's folder. After it nothing may be told that is
// not so, and the other path may not go there too.
// oxlint-disable effecttsgo/node-builtin-import -- the tests copy the database file themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  agentStep,
  checkStep,
  foldersOf,
  isOver,
  isPaused,
  makePlace,
  onThisComputer,
  type OpenApp,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { read, readFiles, write } from "./folderTestkit.ts";

const slow = 60_000;
const steps = [
  agentStep("plan"),
  agentStep("build", { after: ["plan"] }),
  checkStep("check", "a.txt", ["build"]),
];
const agents = { "The build": writes("a.txt", () => "good\n") };

type MergeInto = OpenApp["folders"]["mergeInto"];

/** The database as it was at one moment, put back later, as a power cut would leave it. */
const cutOffIn = (data: string) => {
  const parts = ["", "-wal", "-shm"].map((end) => `${data}/combraton.sqlite${end}`);
  const kept = `${data}/at the cut`;
  return {
    keep: () => {
      NodeFS.mkdirSync(kept);
      for (const [at, part] of parts.slice(0, 2).entries()) {
        if (NodeFS.existsSync(part)) NodeFS.copyFileSync(part, `${kept}/${at}`);
      }
    },
    putBack: () => {
      for (const [at, part] of parts.entries()) {
        NodeFS.rmSync(part, { force: true });
        if (NodeFS.existsSync(`${kept}/${at}`)) NodeFS.copyFileSync(`${kept}/${at}`, part);
      }
    },
  };
};

/** Lets something happen around the real merge of the files. */
const around = (
  { folders }: OpenApp,
  change: (merge: ReturnType<MergeInto>) => ReturnType<MergeInto>,
) => {
  const real = folders.mergeInto;
  Object.assign(folders, { mergeInto: (what: Parameters<MergeInto>[0]) => change(real(what)) });
};

const unknown = "The first path began to go into your folder, and nobody saw the end of it.";
const cutOff = `${unknown} Press Merge on the first path once more. That clears it up. If that does not help, start a new run.`;
const sayNo = <A, E extends { readonly message: string }>(call: Effect.Effect<A, E>) =>
  Effect.map(Effect.flip(call), ({ message }) => message);

const noDisk = new RunnerError({ why: "failed", message: "No disk." });

/** Two paths that are over, and how both would be merged. */
const twoPaths = Effect.fnUntraced(function* (app: OpenApp) {
  const { workId, runId } = yield* startWork(app, steps);
  yield* app.until(workId, "first", isOver);
  const second = yield* app.server.branchFrom(branch(runId));
  yield* app.until(workId, "second", isOver);
  return { workId, first: runId, second: second.runId };
});

const mergeNow = Effect.fnUntraced(function* ({ server }: OpenApp, runId: string) {
  const { state } = yield* server.toMerge({ runId });
  return yield* server.merge({ runId, seen: state });
});

const branch = (runId: string) =>
  ({ runId, stepId: "plan", kind: "branch", note: "", by: null }) as const;

describe("a merge that was cut off", () => {
  it.live(
    "after the files were in place is found again, and only that path can go there",
    () =>
      Effect.gen(function* () {
        const { project, data, open } = yield* makePlace(agents);
        const cut = cutOffIn(data);
        const ids = yield* open((app) =>
          Effect.gen(function* () {
            const { workId, runId } = yield* startWork(app, steps);
            yield* app.until(workId, "first", isOver);
            const second = yield* app.server.branchFrom(branch(runId));
            yield* app.until(workId, "second", isOver);
            around(
              app,
              Effect.tap(() => Effect.sync(cut.keep)),
            );
            const { state } = yield* app.server.toMerge({ runId });
            yield* app.server.merge({ runId, seen: state });
            return { workId, first: runId, second: second.runId };
          }),
        );
        cut.putBack();
        write(project.folder, "a.txt", "good\nand more by the person\n");
        const mine = readFiles(project.folder);
        yield* open(({ server, until }) =>
          Effect.gen(function* () {
            yield* until(ids.workId, "first", ({ now }) => now === cutOff);
            expect((yield* server.receipt({ runId: ids.first })).mergedAt).toBe(null);
            const other = server.toMerge({ runId: ids.second });
            expect(yield* sayNo(other)).toBe(unknown);
            expect(yield* sayNo(server.merge({ runId: ids.second, seen: "any" }))).toBe(unknown);

            const { state } = yield* server.toMerge({ runId: ids.first });
            const merged = { result: "merged", files: ["a.txt"], kept: null };
            expect(yield* server.merge({ runId: ids.first, seen: state })).toEqual(merged);
            expect(readFiles(project.folder)).toEqual(mine);
            expect((yield* server.receipt({ runId: ids.first })).mergedAt).not.toBe(null);
            yield* until(ids.workId, "first", ({ now }) => now !== cutOff);
            expect(yield* sayNo(other)).toContain("is in your folder already");
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "keeps a paused path from going on, until the person presses Merge once more",
    () =>
      Effect.gen(function* () {
        const { project, data, open } = yield* makePlace({
          "The build": writes("b.txt", () => "good\n"),
        });
        const cut = cutOffIn(data);
        const ids = yield* open((app) =>
          Effect.gen(function* () {
            const { workId, runId } = yield* startWork(app, steps);
            yield* app.until(workId, "first", isPaused);
            // The power goes before the first file.
            around(app, () => Effect.andThen(Effect.sync(cut.keep), Effect.fail(noDisk)));
            const { state } = yield* app.server.toMerge({ runId });
            yield* Effect.flip(app.server.merge({ runId, seen: state }));
            return { workId, runId };
          }),
        );
        cut.putBack();
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = ids;
            const { pause } = yield* until(workId, "first", isPaused);
            expect(pause).toMatchObject({ text: cutOff, actions: ["end"] });
            const goOn = server.continueRun({ runId, redo: false, note: "" });
            expect(yield* sayNo(goOn)).toBe(unknown);
            expect(yield* sayNo(server.branchFrom(branch(runId)))).toBe(unknown);
            const { state } = yield* server.toMerge({ runId });
            expect(yield* server.merge({ runId, seen: state })).toMatchObject({ result: "merged" });
            expect(read(project.folder, "b.txt")).toBe("good\n");
            expect(yield* until(workId, "first", isOver)).toMatchObject({ state: "ended" });
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "leaves the other path free when nothing went over",
    () =>
      Effect.gen(function* () {
        const { project, open } = yield* makePlace(agents);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = yield* startWork(app, steps);
            yield* until(workId, "first", isOver);
            const second = yield* server.branchFrom(branch(runId));
            yield* until(workId, "second", isOver);
            const other = server.toMerge({ runId: second.runId });
            const { state } = yield* server.toMerge({ runId });

            write(project.folder, "a.txt", "by the person\n");
            const clash = { result: "clash", files: ["a.txt"] };
            expect(yield* server.merge({ runId, seen: state })).toEqual(clash);
            expect((yield* other).files).toHaveLength(1);

            around(app, () => Effect.fail(noDisk));
            expect(yield* sayNo(server.merge({ runId, seen: state }))).toBe("No disk.");
            expect((yield* other).files).toHaveLength(1);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "before the first file leaves both paths free, once the person looked at the first one",
    () =>
      Effect.gen(function* () {
        const { data, open } = yield* makePlace(agents);
        const cut = cutOffIn(data);
        const { workId, first, second } = yield* open((app) =>
          Effect.gen(function* () {
            const ids = yield* twoPaths(app);
            around(app, () => Effect.andThen(Effect.sync(cut.keep), Effect.fail(noDisk)));
            yield* Effect.flip(mergeNow(app, ids.first));
            return ids;
          }),
        );
        cut.putBack();
        yield* open((app) =>
          Effect.gen(function* () {
            const other = app.server.toMerge({ runId: second });
            expect(yield* sayNo(other)).toBe(unknown);
            yield* app.server.toMerge({ runId: first });
            yield* app.until(workId, "first", ({ now }) => now !== cutOff);
            expect((yield* other).files).toHaveLength(1);
            expect(yield* mergeNow(app, second)).toMatchObject({ result: "merged" });
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "keeps the other path out while files of the first one may be there",
    () =>
      Effect.gen(function* () {
        const { project, told, open } = yield* makePlace(agents);
        yield* open((app) =>
          Effect.gen(function* () {
            const { workId, first, second } = yield* twoPaths(app);
            const other = app.server.toMerge({ runId: second });
            const [folder = ""] = foldersOf(told);
            // The record of the merge cannot be written, but all files are in place by then.
            const record = `${NodePath.dirname(folder)}/merged.json`;
            NodeFS.mkdirSync(record);
            expect(yield* sayNo(mergeNow(app, first))).toContain("could not be undone");
            expect(read(project.folder, "a.txt")).toBe("good\n");
            expect(yield* sayNo(other)).toBe(unknown);
            yield* app.until(workId, "first", ({ now }) => now === cutOff);
            NodeFS.rmdirSync(record);

            // The next click ends in an error too, and then in a clash with a newer state of the run.
            const real = app.folders.mergeInto;
            around(app, (merge) => Effect.andThen(merge, Effect.fail(noDisk)));
            expect(yield* sayNo(mergeNow(app, first))).toBe("No disk.");
            Object.assign(app.folders, { mergeInto: real });
            write(folder, "a.txt", "good, and later\n");
            write(project.folder, "a.txt", "by the person\n");
            expect(yield* mergeNow(app, first)).toEqual({ result: "clash", files: ["a.txt"] });
            expect(yield* sayNo(other)).toBe(unknown);

            write(folder, "a.txt", "good\n");
            expect(yield* mergeNow(app, first)).toMatchObject({ result: "merged" });
            expect(read(project.folder, "a.txt")).toBe("by the person\n");
            expect(yield* sayNo(other)).toContain("is in your folder already");
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
