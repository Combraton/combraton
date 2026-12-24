// The app is ended while a path goes into the person's folder. After it nothing may be told that is
// not so, and the other path may not go there too.
// oxlint-disable effecttsgo/node-builtin-import -- the tests copy the database file themselves
import * as NodeFS from "node:fs";

import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  agentStep,
  checkStep,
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
const sayNo = <A, E extends { readonly message: string }>(call: Effect.Effect<A, E>) =>
  Effect.map(Effect.flip(call), ({ message }) => message);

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
        yield* open(({ server }) =>
          Effect.gen(function* () {
            expect((yield* server.receipt({ runId: ids.first })).mergedAt).toBe(null);
            const other = server.toMerge({ runId: ids.second });
            expect(yield* sayNo(other)).toBe(unknown);
            expect(yield* sayNo(server.merge({ runId: ids.second, seen: "any" }))).toBe(unknown);

            const { state } = yield* server.toMerge({ runId: ids.first });
            const merged = { result: "merged", files: ["a.txt"], kept: null };
            expect(yield* server.merge({ runId: ids.first, seen: state })).toEqual(merged);
            expect(readFiles(project.folder)).toEqual(mine);
            expect((yield* server.receipt({ runId: ids.first })).mergedAt).not.toBe(null);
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
            around(app, (merge) => Effect.andThen(Effect.sync(cut.keep), merge));
            const { state } = yield* app.server.toMerge({ runId });
            yield* app.server.merge({ runId, seen: state });
            return { workId, runId };
          }),
        );
        cut.putBack();
        NodeFS.rmSync(`${project.folder}/b.txt`);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = ids;
            yield* until(workId, "first", isPaused);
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

            const refusal = new RunnerError({ why: "failed", message: "No disk." });
            around(app, () => Effect.fail(refusal));
            expect(yield* sayNo(server.merge({ runId, seen: state }))).toBe("No disk.");
            expect((yield* other).files).toHaveLength(1);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
