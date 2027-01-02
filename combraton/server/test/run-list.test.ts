// The list of all runs of a piece of work, and how an old one opens.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { checked, proved, reviewed, started, workflow } from "./examples.ts";
import {
  again,
  decided,
  finished,
  firstRun,
  givenUp,
  mergeIt,
  onServer,
  pushWithFiles,
  untilRunIs,
} from "./more-runs.ts";
import { inDatabase } from "./old-folders.ts";
import { lastStart } from "./second-path.ts";
import { makeTestPlace, pushAll, startWork, type TestPlace } from "./testkit.ts";

const branch = { stepId: "tests", kind: "branch", note: "", by: null } as const;

describe("the list of runs", () => {
  onServer(
    "names the step that a run began from as it was called in the older run, without keys",
    Effect.fnUntraced(function* (place, server) {
      const failed = [...reviewed, started("tests"), checked(1), givenUp];
      const { workId, runId } = yield* firstRun(place, server, failed);
      const named = (name: string) => ({
        ...workflow,
        steps: workflow.steps.map((step) => (step.id === "tests" ? { ...step, name } : step)),
      });
      const secret = "abcdefgh12345678";
      const drawing = named(`Test with API_TOKEN=${secret}`);
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: drawing, values: {} });
      const two = yield* server.startFromStep({ runId, stepId: "tests", seen: 2, number: 2 });
      yield* pushWithFiles(place, two.runId, [started("tests"), checked(1), givenUp]);
      yield* untilRunIs(server, workId, two.runId, "ended");
      yield* server.changeWorkflow({ workId, basedOn: 2, workflow: named(" "), values: {} });
      yield* server.changeWorkflow({ workId, basedOn: 3, workflow: named("Prove it"), values: {} });
      yield* server.startFromStep({ ...two, stepId: "tests", seen: 4, number: 3 });

      const { runs } = yield* server.listRuns({ workId });
      const [third, second, first] = runs.map(({ from }) => from);
      expect(first).toBeUndefined();
      expect(second).toEqual({ runId, number: 1, stepId: "tests", stepName: "Login tests" });
      expect(third).toMatchObject({ runId: two.runId, number: 2 });
      expect(third?.stepName).toContain("Test with");
      expect(JSON.stringify(runs)).not.toContain(secret);
    }),
  );

  onServer(
    "has every run, the newest first, with its result and where its changes are",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId: one } = yield* firstRun(place, server);
      const second = yield* server.branchFrom({ runId: one, ...branch });
      yield* pushWithFiles(place, second.runId, [...decided, finished]);
      yield* untilRunIs(server, workId, second.runId, "done");
      const two = yield* again(server, workId);
      const failed = [...reviewed, started("tests"), checked(1, "2 failed"), givenUp];
      yield* pushWithFiles(place, two, failed);
      yield* untilRunIs(server, workId, two, "ended");
      const three = yield* again(server, workId);
      yield* pushWithFiles(place, three, [started("build")]);
      yield* untilRunIs(server, workId, three, "running");
      yield* mergeIt(server, one);

      const { runs } = yield* server.listRuns({ workId });
      expect(runs.map(({ number, paths }) => [number, ...paths.map(({ runId }) => runId)])).toEqual(
        [
          [3, three],
          [2, two],
          [1, one, second.runId],
        ],
      );
      const shown = runs.map(({ paths }) =>
        paths.map(({ state, line, failedStep, changes }) => [state, line, failedStep, changes]),
      );
      expect(shown).toEqual([
        [["running", expect.stringContaining("Codex"), undefined, "unknown"]],
        [["ended", "“Login tests”: Failed with exit code 1.", "tests", "notInYourFolder"]],
        [
          ["done", "build is ready", undefined, "inYourFolder"],
          ["done", "build is ready", undefined, "notInYourFolder"],
        ],
      ]);
      expect(runs[2]?.paths[0]).toMatchObject({
        path: "first",
        startedAt: expect.any(String),
        endedAt: expect.any(String),
        mergedAt: expect.any(String),
      });
      expect(runs[0]).not.toHaveProperty("from");
    }),
  );

  onServer(
    "says of a run that changed nothing that there is nothing to take",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server, [started("build"), givenUp]);
      yield* server.receipt({ runId });
      const { runs } = yield* server.listRuns({ workId });
      expect(runs[0]?.paths).toMatchObject([
        {
          state: "ended",
          line: "You ended it while “Mend the login” was at work.",
          changes: "nothingChanged",
        },
      ]);
    }),
  );
});

describe("a merge of which nobody saw the end", () => {
  onServer(
    "leaves it open whether the run is in the folder, in the list and before another run",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server);
      yield* inDatabase(
        place,
        (sql) => sql`UPDATE runs SET seen_json = json_set(seen_json, '$.merging', json('true'))
          WHERE run_id = ${runId}`,
      );
      const [listed] = (yield* server.listRuns({ workId })).runs;
      const { last } = yield* server.toRunAgain({ workId });
      for (const run of [listed, last]) {
        expect(run?.paths).toMatchObject([{ state: "done", changes: "unknown", mergedAt: null }]);
      }
    }),
  );
});

describe("an old run", () => {
  onServer(
    "opens with its own drawing and its other path, and with its result and receipt",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server);
      const second = yield* server.branchFrom({ runId, ...branch });
      yield* pushWithFiles(place, second.runId, [...decided, finished]);
      yield* untilRunIs(server, workId, second.runId, "done");
      const other = { ...workflow, name: "Mend it better" };
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: other, values: {} });
      yield* lastStart(place, yield* again(server, workId));

      for (const id of [runId, second.runId]) {
        const { runs } = yield* server.showRun({ runId: id });
        expect(runs.map((run) => [run.runId, run.workflow.name])).toEqual([
          [runId, "Mend the login"],
          [second.runId, "Mend the login"],
        ]);
      }
      expect((yield* server.runResult({ runId })).answer?.line).toBe("build is ready");
      expect((yield* server.receipt({ runId })).files).toEqual(["login.ts"]);
    }),
  );

  it.live("says what has begun in it, also when an older version saved its card", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { runId } = yield* place.whileOpen((server) => firstRun(place, server));
      yield* inDatabase(
        place,
        (sql) =>
          sql`UPDATE runs SET view_json = json_remove(json_remove(view_json, '$.plan'), '$.begun')`,
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runs } = yield* server.showRun({ runId });
          expect(runs[0]).toMatchObject({ plan: 0, begun: workflow.steps.map(({ id }) => id) });
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});

/** The changes of the first path of every run in the list, the newest first. */
const changesIn = (server: Handlers, workId: string) =>
  Effect.map(server.listRuns({ workId }), ({ runs }) => runs.map(({ paths }) => paths[0]?.changes));

/** A run that ends by itself, when from then on every look at its folder goes like this. */
const endsWith = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  changes: TestPlace["folders"]["changes"],
) {
  const work = yield* startWork(server);
  yield* pushWithFiles(place, work.runId, [...proved, ...decided]);
  Object.assign(place.folders, { changes });
  yield* pushAll(place, work.runId, [finished]);
  yield* untilRunIs(server, work.workId, work.runId, "done");
  return work;
});

describe("the list right after the end of a run, before its receipt is kept", () => {
  onServer(
    "makes the receipt itself, and the one that comes later changes nothing",
    Effect.fnUntraced(function* (place, server) {
      const { changes } = place.folders;
      const isLate = yield* Deferred.make<void>();
      let asked = 0;
      // The server looks at the folder when the run ends. That first look is slow here.
      const slowFirst: typeof changes = (folder) =>
        ++asked === 1 ? Effect.andThen(Deferred.await(isLate), changes(folder)) : changes(folder);
      const { workId, runId } = yield* endsWith(place, server, slowFirst);
      expect(yield* changesIn(server, workId)).toEqual(["notInYourFolder"]);
      const kept = yield* server.receipt({ runId });

      yield* Deferred.succeed(isLate, undefined);
      const later = yield* Effect.replicateEffect(server.receipt({ runId }), 20);
      expect(later.at(-1)).toEqual(kept);
    }),
  );

  onServer(
    "says that nobody knows when the receipt cannot be made",
    Effect.fnUntraced(function* (place, server) {
      const breaksOff = () => Effect.die(new Error("a bug"));
      const { workId } = yield* endsWith(place, server, breaksOff);
      expect(yield* changesIn(server, workId)).toEqual(["unknown"]);
    }),
  );

  onServer(
    "waits only a moment for a folder that does not answer",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* endsWith(place, server, () => Effect.never);
      const asked = yield* Effect.timeout(changesIn(server, workId), "20 seconds");
      expect(asked).toEqual(["unknown"]);
    }),
  );

  onServer(
    "does not wait for a look that needs long to stop",
    Effect.fnUntraced(function* (place, server) {
      const hasStopped = yield* Deferred.make<void>();
      const stopsSlowly = () =>
        Effect.never.pipe(Effect.onInterrupt(() => Deferred.await(hasStopped)));
      const { workId } = yield* endsWith(place, server, stopsSlowly);
      // It stops only after the answer, so a list that waits for it would never answer.
      expect(yield* changesIn(server, workId)).toEqual(["unknown"]);
      yield* Deferred.succeed(hasStopped, undefined);
    }),
  );
});

describe("the list of older work", () => {
  it.live("makes the missing receipt of the newest run only", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* firstRun(place, server);
          const two = yield* again(server, work.workId);
          yield* pushWithFiles(place, two, [...proved, ...decided, finished]);
          yield* untilRunIs(server, work.workId, two, "done");
          return work;
        }),
      );
      yield* inDatabase(place, (sql) => sql`UPDATE runs SET receipt_json = NULL`);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          expect(yield* changesIn(server, workId)).toEqual(["notInYourFolder", "unknown"]);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
