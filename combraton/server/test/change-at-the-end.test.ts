// The person changes the drawing at the moment of the end, or of a run that others have left behind.
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import { answers, asks, paused, permission, proved, reviewed, started } from "./examples.ts";
import { inDatabase } from "./old-folders.ts";
import { change, more, takeChanges } from "./plans.ts";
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

const wentOn = { type: "wentOn", workflow: more, words: "", proposedBy: "person" } as const;
const end: RunEvent = { type: "finished" };
const toTheLast = [...proved, started("decide"), asks, answers(0)];
const asksInLint: RunEvent = { ...permission, stepId: "lint", chatId: "chat-lint" };

/** What the database remembers of the only run. */
const savedRun = ({ database }: TestPlace) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`SELECT receipt_json, ended_at, events_seen, trouble_json FROM runs`;
    return rows[0];
  }).pipe(Effect.provide(layerDatabase(database), { local: true }));

const untilEnded = (place: TestPlace) =>
  Effect.repeat(savedRun(place), { until: (run) => run?.ended_at != null }).pipe(Effect.orDie);

describe("the receipt of a run that is over", () => {
  it.live("is made without anybody asking for it", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId } = yield* startWork(server);
          yield* pushAll(place, runId, [...toTheLast, end]);
          yield* Effect.repeat(savedRun(place), { until: (run) => run?.receipt_json != null });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is no trouble of the run when it cannot be made", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const isAsked = yield* Deferred.make<void>();
      const breaksOff = Effect.andThen(
        Deferred.succeed(isAsked, undefined),
        Effect.die(new Error("a bug")),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          yield* pushAll(place, runId, reviewed);
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "done");
          Object.assign(place.folders, { changes: () => breaksOff });
          yield* pushAll(place, runId, [end]);
          yield* Deferred.await(isAsked);
          const later = yield* Effect.replicateEffect(savedRun(place), 20);
          expect(later.at(-1)).toMatchObject({ trouble_json: null, receipt_json: null });
        }),
      );
    }).pipe(Effect.scoped),
  );
});

/** What nobody may do with a run that goes on, and what the person must see and can do. */
const isOpen = Effect.fnUntraced(function* (place: TestPlace, server: Handlers, runId: string) {
  expect((yield* Effect.flip(server.toMerge({ runId }))).message).toMatch(
    /still at work|waits for your answer/,
  );
  expect(yield* Effect.flip(server.merge({ runId, seen: "x" }))).toMatchObject({
    reason: "notNow",
  });
  const ends = Effect.map(place.runner.orders, (all) =>
    all.filter(({ order }) => order === "endRun"),
  );
  const before = (yield* ends).length;
  yield* server.endRun({ runId });
  expect((yield* ends).length).toBe(before + 1);
});

describe("a run that ends while the change is on its way", () => {
  it.live.each([
    { name: "and the server knew it", isKnown: true },
    { name: "and nobody knew it", isKnown: false },
  ])("is followed on, $name", ({ isKnown }) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      Object.assign(place.runs, {
        changePlan: ({ input: { runId } }: { readonly input: { readonly runId: string } }) =>
          place.runner
            .push(runId, end)
            .pipe(
              Effect.andThen(isKnown ? untilEnded(place) : Effect.void),
              Effect.andThen(place.runner.push(runId, wentOn)),
            ),
      });
      const { workId, runId } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* startWork(server);
          yield* pushAll(place, work.runId, toTheLast);
          yield* watchUntil(server, work.workId, ({ runs }) => runs[0]?.steps[3]?.state === "done");
          yield* change(work.runId, { workflow: more });
          yield* isOpen(place, server, work.runId);
          yield* pushAll(place, work.runId, [started("lint"), asksInLint]);
          const now = yield* watchUntil(server, work.workId, runStateIs("needsYou"));
          expect(now.runs[0]).toMatchObject({ workflow: more, endedAt: null });
          expect(now.runs[0]?.requests).toHaveLength(1);
          return work;
        }),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runs } = yield* watchUntil(server, workId, runStateIs("needsYou"));
          expect(runs[0]?.requests).toHaveLength(1);
          yield* isOpen(place, server, runId);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is open for the first call when the app was closed in between", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { runId } = yield* place.whileOpen((server) => finish(place, server));
      yield* place.runner.push(runId, wentOn);
      yield* inDatabase(
        place,
        (sql) => sql`UPDATE runs SET seen_json = json_set(seen_json, '$.goingOn', json('true'))`,
      );
      const { read } = place.log;
      // The log answers later than the first call could ask.
      const slowly = Effect.replicateEffect(savedRun(place), 20);
      Object.assign(place.log, { read: (id: string) => Effect.andThen(slowly, read(id)) });
      yield* place.whileOpen((server) => isOpen(place, server, runId));
    }).pipe(Effect.scoped),
  );
});

/** Merges a path as the person does, after a look at its list. */
const mergeIt = Effect.fnUntraced(function* (server: Handlers, runId: string) {
  const { state } = yield* server.toMerge({ runId });
  expect(yield* server.merge({ runId, seen: state })).toMatchObject({ result: "merged" });
});

describe("a run that was left behind", () => {
  it.live("does not go on when there is a newer one", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      takeChanges(place, "wentOn");
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* finish(place, server);
          const newer = yield* server.runAgain({ workId, seen: 1, number: 2 });
          expect(newer.runId).not.toBe(runId);
          expect(yield* Effect.flip(change(runId, { workflow: more }))).toMatchObject({
            message: "There is a newer run of this work.",
            nextAction:
              "Change that one, or press “Start from a step” to go on from this one in a new run.",
          });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("does not go on when the other path is in the person's folder", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      takeChanges(place, "wentOn");
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* finish(place, server);
          const from = { runId, stepId: "tests", kind: "branch", note: "", by: null } as const;
          const second = yield* server.branchFrom(from);
          yield* lastStart(place, second.runId);
          yield* pushAll(place, second.runId, [started("decide"), asks, answers(0), end]);
          yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "done");
          // The second path itself is not left behind, although the first one is older.
          yield* change(second.runId, { workflow: more });
          yield* pushAll(place, second.runId, [end]);
          yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "done");
          yield* mergeIt(server, second.runId);
          const refused = yield* Effect.flip(change(runId, { workflow: more }));
          expect(refused.message).toContain("is in your folder already");
        }),
      );
    }).pipe(Effect.scoped),
  );
});

it.live("keeps the receipt and the end of a merged run when all its events come anew", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    takeChanges(place, "wentOn");
    const saved = savedRun(place);
    const { workId } = yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const work = yield* finish(place, server);
        yield* change(work.runId, { workflow: more });
        yield* pushAll(place, work.runId, [end]);
        yield* watchUntil(server, work.workId, runStateIs("done"));
        yield* mergeIt(server, work.runId);
        return work;
      }),
    );
    const before = yield* saved;
    expect(before).toMatchObject({ receipt_json: expect.stringContaining("You went on") });
    // As when a later version cannot read the view any more.
    yield* inDatabase(place, (sql) => sql`UPDATE runs SET view_json = NULL, events_seen = 0`);
    const isTakenIn = Effect.repeat(saved, {
      until: (run) => run?.events_seen === before?.events_seen,
    });
    yield* place.whileOpen((server) =>
      Effect.andThen(isTakenIn, watchUntil(server, workId, runStateIs("done"))),
    );
    expect(yield* saved).toEqual(before);
  }).pipe(Effect.scoped),
);

it.live("begins a second path with whole files, also when the run goes on in that moment", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const seen = [...reviewed, paused("youStopped", "tests")];
    // The server reads what comes after these only when the test lets it.
    const isHeard = Deferred.makeUnsafe<void>();
    const { events } = place.runs;
    Object.assign(place.runs, {
      events: (id: string) =>
        events(id).pipe(
          Stream.tap(({ number }) =>
            number > seen.length ? Deferred.await(isHeard) : Effect.void,
          ),
        ),
    });
    const files = { folder: "/runs/1", ref: "before the tests" };
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId, runId } = yield* startWork(server);
        yield* pushAll(place, runId, seen);
        yield* watchUntil(server, workId, runStateIs("paused"));
        const { save } = place.folders;
        let saves = 0;
        const taken = Deferred.makeUnsafe<unknown>();
        const goesOn: readonly RunEvent[] = [
          { type: "continued", stepId: "tests", redo: false, note: "" },
          {
            type: "stepStarted",
            stepId: "tests",
            round: 1,
            chatId: null,
            brief: null,
            filesBefore: files,
          },
        ];
        // The runner starts the next step while the files are saved, and the server has not read it.
        Object.assign(place.folders, {
          create: ({ from }: { readonly from: unknown }) =>
            Effect.andThen(Deferred.succeed(taken, from), Effect.never),
          save: (folder: string) =>
            Effect.suspend(() => {
              saves += 1;
              const first = pushAll(place, runId, goesOn);
              return Effect.andThen(
                saves === 1 ? first : Deferred.succeed(isHeard, undefined),
                save(folder),
              );
            }),
        });
        const from = { runId, stepId: "review", kind: "branch", note: "", by: null } as const;
        yield* server.branchFrom(from);
        expect(yield* Deferred.await(taken)).toEqual(files);
        // It looked again until the server had read of the start.
        expect(yield* Deferred.isDone(isHeard)).toBe(true);
      }),
    );
  }).pipe(Effect.scoped),
);
