// The person changes the drawing of a run, or goes on after its end, on a whole server.
import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { Handlers } from "../src/index.ts";
import { proved, started, workflow } from "./examples.ts";
import { inDatabase, type Statement } from "./old-folders.ts";
import { change, more, type Plans, takeChanges, withLint } from "./plans.ts";
import { finish, lastStart } from "./second-path.ts";
import {
  layerDatabase,
  makeTestPlace,
  pushAll,
  runStateIs,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const lintPassed = [
  started("lint"),
  { type: "checkEnded", stepId: "lint", round: 1, command: "l", exitCode: 0, output: "" },
  { type: "finished" },
] as const;

const startsOf = ({ runner }: TestPlace) =>
  Effect.map(runner.orders, (all) => all.filter((one) => one.order === "start"));

/** Waits for the order to start this part of the run, and gives it. */
const startNumber = (place: TestPlace, count: number) =>
  startsOf(place).pipe(
    Effect.repeat({ until: (starts) => starts.length >= count }),
    Effect.map((starts) => starts[count - 1]?.input),
  );

/** What the database remembers of an order to go on. */
const isGoingOn = ({ database }: TestPlace) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly on: number | null }>`
      SELECT json_extract(seen_json, '$.goingOn') AS "on" FROM runs
    `;
    return rows.some(({ on }) => on !== null);
  }).pipe(Effect.provide(layerDatabase(database), { local: true }));

const onServer = <E>(
  name: string,
  work: (place: TestPlace, server: Handlers) => Effect.Effect<void, E, Plans>,
) =>
  it.live(name, () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen((server) => work(place, server));
    }).pipe(Effect.scoped),
  );

describe("a change while the run is at work", () => {
  it.live("reaches the open page, and holds after a restart", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      takeChanges(place, "planChanged");
      const { workId, runId } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* startWork(server);
          yield* pushAll(place, work.runId, proved);
          yield* watchUntil(server, work.workId, ({ runs }) => runs[0]?.steps[2]?.state === "done");
          yield* change(work.runId);
          const now = yield* watchUntil(server, work.workId, ({ runs }) =>
            Boolean(runs[0]?.workflow.steps.some(({ id }) => id === "lint")),
          );
          expect(now.runs[0]?.steps.at(-1)).toMatchObject({ stepId: "lint", state: "waiting" });
          const { lines } = yield* server.runLog({ runId: work.runId });
          expect(lines.at(-1)?.number).toBe(proved.length + 1);
          // What the page names when the person changes it once more.
          const begun = ["build", "review", "tests"];
          expect(now.runs[0]).toMatchObject({ plan: proved.length + 1, begun });
          yield* startNumber(place, 2);
          return work;
        }),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const shown = yield* watchUntil(server, workId, () => true);
          expect(shown.runs[0]?.workflow).toEqual(withLint);
          expect(yield* startNumber(place, 3)).toMatchObject({ runId, workflow: withLint });
          yield* pushAll(place, runId, lintPassed);
          yield* watchUntil(server, workId, runStateIs("done"));
          const { done } = yield* server.receipt({ runId });
          expect(done.at(-1)?.name).toBe("You changed the workflow");
        }),
      );
    }).pipe(Effect.scoped),
  );

  onServer(
    "gives a second path the drawing of now",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "planChanged");
      const { workId, runId } = yield* startWork(server);
      yield* pushAll(place, runId, proved);
      yield* change(runId);
      yield* pushAll(place, runId, lintPassed);
      yield* watchUntil(server, workId, runStateIs("done"));
      const from = { runId, stepId: "tests", kind: "branch", note: "", by: null } as const;
      const second = yield* lastStart(place, (yield* server.branchFrom(from)).runId);
      expect(second.workflow).toEqual(withLint);
      expect(second.reused.map(({ stepId }) => stepId)).toEqual(["build", "review", "tests"]);
    }),
  );
});

describe("going on after the end", () => {
  onServer(
    "opens the run again in the same folder, and its next end gives a new receipt",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "wentOn");
      const { workId, runId } = yield* finish(place, server);
      const { folder } = yield* lastStart(place, runId);
      const names = Effect.map(server.receipt({ runId }), ({ done }) => done.map((o) => o.name));
      expect(yield* names).not.toContain("You went on after the end");
      yield* change(runId, { workflow: more });
      // At once, and not only when the page has heard of it.
      const tooLate = yield* Effect.flip(server.toMerge({ runId }));
      expect(tooLate.message).toBe("This path is still at work.");
      const open = yield* watchUntil(server, workId, runStateIs("running"));
      expect(open.runs[0]).toMatchObject({ endedAt: null });
      expect(open.runs[0]?.steps.map(({ state }) => state)).toEqual([
        ...workflow.steps.map(() => "done"),
        "waiting",
      ]);
      expect(yield* startNumber(place, 2)).toMatchObject({ runId, folder, workflow: more });
      yield* pushAll(place, runId, lintPassed);
      yield* watchUntil(server, workId, runStateIs("done"));
      expect(yield* names).toContain("You went on after the end");
      // Once more, on what the first time left.
      yield* change(runId, { workflow: more });
      yield* watchUntil(server, workId, runStateIs("running"));
      expect(yield* startNumber(place, 3)).toMatchObject({ runId, folder });
    }),
  );

  it.live.each([
    { name: "goes on when the app was closed right after the runner took it", isSaved: true },
    { name: "stays finished when the app was closed right before", isSaved: false },
  ])("$name", ({ isSaved }) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* place.whileOpen((server) => finish(place, server));
      const event = { type: "wentOn", workflow: more, words: "", proposedBy: "person" } as const;
      // The app saved that it asks the runner, and closed before it had an answer.
      if (isSaved) yield* place.runner.push(runId, event);
      yield* inDatabase(
        place,
        (sql) => sql`UPDATE runs SET seen_json = json_set(seen_json, '$.goingOn', json('true'))`,
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* Effect.repeat(isGoingOn(place), { until: (isOn) => !isOn });
          const { state } = yield* watchUntil(server, workId, () => true);
          expect(state).toBe(isSaved ? "running" : "done");
          if (isSaved) yield* startNumber(place, 2);
          else expect(yield* startsOf(place)).toHaveLength(1);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("reads an end and what came after it in one go", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId, runId } = yield* place.whileOpen((server) => startWork(server));
      const event = { type: "wentOn", workflow: more, words: "", proposedBy: "person" } as const;
      yield* pushAll(place, runId, [...proved, { type: "finished" }, event, started("lint")]);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const now = yield* watchUntil(
            server,
            workId,
            ({ runs }) => runs[0]?.steps.at(-1)?.state === "working",
          );
          expect(now.runs[0]?.steps.map(({ state }) => state)).toEqual([
            "done",
            "done",
            "done",
            "waiting",
            "working",
          ]);
        }),
      );
    }).pipe(Effect.scoped),
  );

  onServer(
    "asks the person when the runner took it and could not start",
    Effect.fnUntraced(function* (place, server) {
      takeChanges(place, "wentOn");
      const { workId, runId } = yield* finish(place, server);
      const { start } = place.runs;
      const lost = new RunnerError({ why: "failed", message: "The runner did not start it." });
      Object.assign(place.runs, { start: () => Effect.fail(lost) });
      yield* change(runId, { workflow: more });
      yield* watchUntil(server, workId, runStateIs("paused"));
      Object.assign(place.runs, { start });
      yield* server.continueRun({ runId, redo: false, note: "" });
      yield* watchUntil(server, workId, runStateIs("running"));
    }),
  );

  onServer(
    "changes nothing when the runner refuses it",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* finish(place, server);
      const before = yield* server.receipt({ runId });
      const no = new RunnerError({ why: "notNow", message: "“Build” has begun already." });
      Object.assign(place.runs, { changePlan: () => Effect.fail(no) });
      expect((yield* Effect.flip(change(runId))).message).toBe(no.message);
      yield* Effect.repeat(isGoingOn(place), { until: (isOn) => !isOn });
      yield* watchUntil(server, workId, runStateIs("done"));
      expect(yield* server.receipt({ runId })).toEqual(before);
      expect(yield* startsOf(place)).toHaveLength(1);
    }),
  );
});

describe("a change that cannot be", () => {
  const set =
    (assignment: string) =>
    (sql: SqlClient.SqlClient): Statement =>
      sql.unsafe(`UPDATE runs SET ${assignment}`);
  const trouble = JSON.stringify({ why: "restarted", text: "Lost.", output: null });
  it.live.each([
    ["This work is in the archive.", (sql) => sql`UPDATE works SET archived = 1`],
    ["This path is in your folder already", set("merged_at = '2026-12-28T10:00:00.000Z'")],
    [
      "began to go into your folder",
      set("seen_json = json_set(seen_json, '$.merging', json('true'))"),
    ],
    ["You removed the folder of this run.", set("folder_removed = 'done'")],
    ["This run is over.", set("view_json = json_set(view_json, '$.state', 'ended')")],
    ["This run is paused.", set(`trouble_json = '${trouble}'`)],
    ["The folder of this run is not ready yet.", set("folder = NULL")],
  ] as readonly (readonly [string, (sql: SqlClient.SqlClient) => Statement])[])(
    "is refused before the runner hears of it: %s",
    ([message, statement]) =>
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { runId } = yield* finish(place, server);
            // Once it is kept, nothing writes the view of this run anew over what comes now.
            yield* server.receipt({ runId });
            yield* inDatabase(place, statement);
            expect((yield* Effect.flip(change(runId))).message).toContain(message);
            expect((yield* place.runner.orders).map(({ order }) => order)).toEqual(["start"]);
          }),
        );
      }).pipe(Effect.scoped),
  );

  onServer(
    "is refused for a model that the agent of a new step does not have",
    Effect.fnUntraced(function* (place, server) {
      const { runId } = yield* finish(place, server);
      place.agents.mixedUpModel = "gpt";
      const [build, review, ...others] = workflow.steps;
      const claude = { kind: "review", agent: "claude", files: "reads", model: "gpt" } as const;
      const look = { ...claude, id: "look", name: "Look", brief: "Look.", gives: "x" };
      if (review?.kind !== "review" || build === undefined) return;
      const refused = yield* Effect.flip(
        change(runId, {
          workflow: { ...workflow, steps: [...workflow.steps, { ...look, after: ["decide"] }] },
        }),
      );
      expect(refused.message).toContain("does not have that one");
      // What has begun keeps its model, also one that is gone since.
      const old = { ...review, model: "gpt" };
      yield* change(runId, { workflow: { ...workflow, steps: [build, old, ...others] } });
      expect((yield* place.runner.orders).at(-1)?.order).toBe("changePlan");
    }),
  );

  onServer(
    "is refused after the end while an agent still works in the folder",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* finish(place, server);
      const { runs } = yield* watchUntil(server, workId, () => true);
      place.agents.chatsAtWork.add(runs[0]?.steps[0]?.chatId ?? "");
      expect((yield* Effect.flip(change(runId))).message).toContain("still at work");
    }),
  );
});
