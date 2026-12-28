// The app was closed while the drawing of a run changed, and what the log says of it cannot be read.
import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { Handlers } from "../src/index.ts";
import { answers, asks, paused, proved, reviewed, started } from "./examples.ts";
import { inDatabase } from "./old-folders.ts";
import { change, more } from "./plans.ts";
import {
  createWork,
  layerDatabase,
  makeTestPlace,
  pushAll,
  runStateIs,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const wentOn = { type: "wentOn", workflow: more, words: "", proposedBy: "person" } as const;
const end = { type: "finished" } as const;
const notRead = "Combraton has not read yet how far a run of this work is.";
const lost = new RunnerError({ why: "failed", message: "The log cannot be read." });

const mark = (sql: SqlClient.SqlClient) =>
  sql`UPDATE runs SET seen_json = json_set(seen_json, '$.goingOn', json('true'))`;

/** A run that had its end, and an order to change it that the app did not see the answer of. */
const closedInBetween = Effect.fnUntraced(function* (place: TestPlace, isEndSeen: boolean) {
  const work = yield* place.whileOpen(
    Effect.fnUntraced(function* (server) {
      const begun = yield* startWork(server);
      yield* pushAll(place, begun.runId, [...proved, started("decide"), asks, answers(0)]);
      if (isEndSeen) yield* pushAll(place, begun.runId, [end]);
      yield* watchUntil(server, begun.workId, ({ runs, state }) =>
        isEndSeen ? state === "done" : runs[0]?.steps[3]?.state === "done",
      );
      if (isEndSeen) yield* server.receipt({ runId: begun.runId });
      return begun;
    }),
  );
  if (!isEndSeen) yield* pushAll(place, work.runId, [end]);
  yield* inDatabase(place, mark);
  return work;
});

const isMarked = ({ database }: TestPlace) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`SELECT 1 FROM runs WHERE json_extract(seen_json, '$.goingOn') = 1`;
    return rows.length > 0;
  }).pipe(Effect.provide(layerDatabase(database), { local: true }));

/** All calls that decide about a work refuse, and those about another one do not. */
const isKeptBack = Effect.fnUntraced(function* (
  server: Handlers,
  { workId, runId }: { readonly workId: string; readonly runId: string },
) {
  const from = { runId, stepId: "tests", kind: "branch", note: "", by: null } as const;
  const calls = [
    server.toMerge({ runId }),
    server.merge({ runId, seen: "x" }),
    server.toBranch({ runId }),
    server.branchFrom(from),
    server.archiveWork({ workId, archived: true }),
    server.removeOldFolder({ runId, seen: "x" }),
    server.endRun({ runId }),
    server.startRun({ workId, seen: 1 }),
    change(runId, { workflow: more }),
  ];
  const free = createWork(server).pipe(
    Effect.flatMap((other) => server.startRun({ workId: other.workId, seen: 1 })),
  );
  const refused = Effect.forEach(calls, (call) => Effect.flip(Effect.asVoid(call)), {
    concurrency: 1,
  });
  const [all] = yield* Effect.all([refused, free], { concurrency: 2 });
  expect(all.map(({ message }) => message)).toEqual(calls.map(() => notRead));
});

describe("the app opens, whatever one run does", () => {
  it.live.each([
    { name: "breaks off", changes: () => Effect.die(new Error("a bug")) },
    { name: "never answers", changes: () => Effect.never },
  ])("when its folder $name", ({ changes }) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId } = yield* closedInBetween(place, false);
      const before = place.folders.changes;
      Object.assign(place.folders, { changes });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* watchUntil(server, workId, runStateIs("done"));
          // Its log is read, so nothing keeps this work back.
          yield* server.archiveWork({ workId, archived: true });
          expect(yield* isMarked(place)).toBe(false);
        }),
      );
      Object.assign(place.folders, { changes: before });
    }).pipe(Effect.scoped),
  );

  it.live("when its log never answers, and then the run stands still", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* closedInBetween(place, true);
      const { read } = place.log;
      Object.assign(place.log, {
        read: (id: string) => (id === work.runId ? Effect.never : read(id)),
      });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          expect((yield* Effect.flip(server.toMerge(work))).message).toBe(notRead);
          yield* watchUntil(server, work.workId, runStateIs("paused"));
        }),
      );
    }).pipe(Effect.scoped),
  );
});

describe("a log that cannot be read", () => {
  it.live("keeps back only its own work, and the person can go on when it is there again", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* closedInBetween(place, true);
      yield* place.runner.push(work.runId, wentOn);
      const { read } = place.log;
      Object.assign(place.log, {
        read: (id: string) => (id === work.runId ? Effect.fail(lost) : read(id)),
      });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runs } = yield* watchUntil(server, work.workId, runStateIs("paused"));
          expect(runs[0]).toMatchObject({ endedAt: null, pause: { text: lost.message } });
          yield* isKeptBack(server, work);
          Object.assign(place.log, { read });
          yield* server.continueRun({ runId: work.runId, redo: false, note: "" });
          // Nothing keeps this work back any more, and the run goes on with its new drawing.
          yield* Effect.repeat(isMarked(place), { until: (isOn) => !isOn });
          const now = yield* watchUntil(server, work.workId, runStateIs("running"));
          expect(now.runs[0]?.workflow).toEqual(more);
          expect((yield* Effect.flip(server.toMerge(work))).message).toContain("still at work");
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is read anew at the next start, when what it says could not be saved", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* closedInBetween(place, true);
      yield* place.runner.push(work.runId, wentOn);
      const refuse = `CREATE TRIGGER full BEFORE UPDATE ON runs WHEN OLD.input_json <> NEW.input_json
          BEGIN SELECT RAISE(ABORT, 'full'); END`;
      yield* inDatabase(place, (sql) => sql.unsafe(refuse));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          // Not "done", although its end was read and only what came after it is missing.
          yield* watchUntil(server, work.workId, runStateIs("paused"));
          expect((yield* Effect.flip(server.toMerge(work))).message).toBe(notRead);
        }),
      );
      expect(yield* isMarked(place)).toBe(true);
      yield* inDatabase(place, (sql) => sql`DROP TRIGGER full`);
      yield* place.whileOpen((server) => watchUntil(server, work.workId, runStateIs("running")));
    }).pipe(Effect.scoped),
  );
});

it.live("takes in the end of a run once more when it could not be saved", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId, runId } = yield* startWork(server);
        yield* pushAll(place, runId, reviewed);
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "done");
        const refuse = `CREATE TRIGGER full BEFORE UPDATE ON runs WHEN NEW.ended_at IS NOT NULL
          BEGIN SELECT RAISE(ABORT, 'full'); END`;
        yield* inDatabase(place, (sql) => sql.unsafe(refuse));
        yield* pushAll(place, runId, [end]);
        yield* watchUntil(server, workId, runStateIs("paused"));
        yield* inDatabase(place, (sql) => sql`DROP TRIGGER full`);
        yield* server.continueRun({ runId, redo: false, note: "" });
        const { runs } = yield* watchUntil(server, workId, runStateIs("done"));
        expect(runs[0]?.endedAt).not.toBeNull();
        // Its end is saved too, or the work would count as running for ever.
        yield* server.archiveWork({ workId, archived: true });
      }),
    );
  }).pipe(Effect.scoped),
);

it.live("goes on with the other runs when one cannot be launched", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const [first, second] = yield* place.whileOpen((server) =>
      Effect.all([startWork(server), startWork(server)]),
    );
    const trouble = JSON.stringify({ why: "restarted", text: "Lost.", output: null });
    yield* inDatabase(
      place,
      (sql) => sql`UPDATE runs SET trouble_json = ${trouble} WHERE run_id = ${first.runId}`,
    );
    const refuse = `CREATE TRIGGER full BEFORE UPDATE ON runs
      WHEN OLD.trouble_json IS NOT NULL AND NEW.trouble_json IS NULL
      BEGIN SELECT RAISE(ABORT, 'full'); END`;
    yield* inDatabase(place, (sql) => sql.unsafe(refuse));
    const startsOf = (runId: string) =>
      Effect.map(place.runner.orders, (all) =>
        all.filter((one) => one.order === "start" && one.input.runId === runId),
      );
    yield* place.whileOpen(() =>
      Effect.repeat(startsOf(second.runId), { until: (starts) => starts.length === 2 }),
    );
    expect(yield* startsOf(first.runId)).toHaveLength(1);
  }).pipe(Effect.scoped),
);

it.live.each([
  { name: "ended at its pause", unseen: [], isEnded: true },
  { name: "ended at work not heard of", unseen: [started("tests")], isEnded: true },
  {
    name: "still at a pause not heard of",
    unseen: [paused("youStopped", "tests")],
    isEnded: false,
  },
])("gives a second path to a run after a trouble, $name", ({ unseen, isEnded }) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const { workId, runId } = yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const work = yield* startWork(server);
        yield* pushAll(place, work.runId, [...reviewed, paused("youStopped", "tests")]);
        yield* watchUntil(server, work.workId, runStateIs("paused"));
        return work;
      }),
    );
    const { start } = place.runs;
    Object.assign(place.runs, {
      start: () => Effect.fail(lost),
      endRun: (id: string) => place.runner.push(id, { type: "ended" }),
    });
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.pause?.text === lost.message);
        yield* pushAll(place, runId, unseen);
        if (isEnded) yield* server.endRun({ runId });
        Object.assign(place.runs, { start });
        const from = { runId, stepId: "review", kind: "branch", note: "", by: null } as const;
        const second = yield* server.branchFrom(from);
        expect(second.runId).not.toBe(runId);
      }),
    );
  }).pipe(Effect.scoped),
);
