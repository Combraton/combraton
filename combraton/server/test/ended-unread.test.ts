// The person ends a run whose log cannot be read, so nobody knows how far it came.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { Handlers } from "../src/index.ts";
import { closedInBetween, lost, wentOn } from "./closed-in-between.ts";
import {
  layerDatabase,
  makeTestPlace,
  pushAll,
  runStateIs,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const cannotRead = "The log of this path cannot be read, so nobody knows how far it came.";

interface Ids {
  readonly workId: string;
  readonly runId: string;
}

/** Takes the log of a run away, and gives what puts it back. The runner needs it for an end too. */
const withoutLog = ({ log, runs }: TestPlace, runId: string, answer = Effect.fail(lost)) => {
  const { read } = log;
  const { endRun } = runs;
  Object.assign(log, { read: (id: string) => (id === runId ? answer : read(id)) });
  Object.assign(runs, { endRun: () => answer });
  return () => {
    Object.assign(log, { read });
    Object.assign(runs, { endRun });
  };
};

const endUnread = Effect.fnUntraced(function* (server: Handlers, { workId, runId }: Ids) {
  yield* watchUntil(server, workId, runStateIs("paused"));
  yield* server.endRun({ runId });
  return yield* watchUntil(server, workId, runStateIs("ended"));
});

const isUnread = ({ database }: TestPlace) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`SELECT 1 FROM runs WHERE json_extract(seen_json, '$.endedUnread') = 1`;
    return rows.length > 0;
  }).pipe(Effect.provide(layerDatabase(database), { local: true }));

describe("a run that is ended while its log cannot be read", () => {
  it.live.each([
    { name: "breaks off", answer: Effect.fail(lost) },
    { name: "never answers", answer: Effect.never },
  ])("is over when the log $name, and its work is free", ({ answer }) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* closedInBetween(place, true);
      withoutLog(place, work.runId, answer);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* watchUntil(server, work.workId, runStateIs("paused"));
          const { read } = place.log;
          const asked: string[] = [];
          Object.assign(place.log, {
            read: (id: string) =>
              Effect.andThen(
                Effect.sync(() => asked.push(id)),
                read(id),
              ),
          });
          const { runs } = yield* endUnread(server, work);
          expect(runs[0]).toMatchObject({
            now: "You ended this run. Its log cannot be read, so nobody knows how far it came.",
            pause: null,
          });
          const { notProved } = yield* server.receipt({ runId: work.runId });
          expect(notProved[0]).toBe("Its log cannot be read, so nobody knows how far it came.");
          yield* server.archiveWork({ workId: work.workId, archived: true });
          yield* server.archiveWork({ workId: work.workId, archived: false });
          const next = yield* server.startRun({ workId: work.workId, seen: 1 });
          expect(next.runId).not.toBe(work.runId);
          // Asked once, for the end. The person never waits for it again.
          expect(asked.filter((id) => id === work.runId)).toHaveLength(1);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("waits first while its log is only slow, and then the runner ends it", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* closedInBetween(place, true);
      yield* place.runner.push(work.runId, wentOn);
      const { read } = place.log;
      const slowly = Effect.replicateEffect(isUnread(place), 20);
      Object.assign(place.log, { read: (id: string) => Effect.andThen(slowly, read(id)) });
      yield* place.whileOpen((server) => server.endRun({ runId: work.runId }));
      // Its saved end was one that it had gone on after.
      expect((yield* place.runner.orders).at(-1)).toEqual({ order: "endRun", input: work.runId });
    }).pipe(Effect.scoped),
  );

  it.live("gives nothing away until the log is there, and is known then", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* closedInBetween(place, true);
      yield* place.runner.push(work.runId, wentOn);
      const { runId } = work;
      const putBack = withoutLog(place, runId);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* endUnread(server, work);
          const calls = [
            server.toMerge({ runId }),
            server.merge({ runId, seen: "x" }),
            server.toBranch({ runId }),
            server.branchFrom({ runId, stepId: "tests", kind: "branch", note: "", by: null }),
            server.removeOldFolder({ runId, seen: "x" }),
          ];
          for (const call of calls) {
            const error = yield* Effect.flip(Effect.asVoid(call));
            expect(error.message).toBe(cannotRead);
            expect(error.nextAction).toMatch(/^Its files are still in \/.+ by hand/);
          }
          putBack();
          Object.assign(place.runs, {
            endRun: (id: string) => place.runner.push(id, { type: "ended" }),
          });
          yield* server.toMerge({ runId });
          // It had gone on after its end, and stays ended because the person said so.
          const { runs } = yield* watchUntil(server, work.workId, runStateIs("ended"));
          expect(runs[0]).toMatchObject({ workflow: wentOn.workflow, now: "You ended this run." });
          expect(runs[0]?.steps[2]?.state).toBe("done");
          expect(yield* isUnread(place)).toBe(false);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is ended by the runner too as soon as the app starts with its log", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* closedInBetween(place, true);
      const putBack = withoutLog(place, work.runId);
      yield* place.whileOpen((server) => endUnread(server, work));
      expect(yield* isUnread(place)).toBe(true);
      putBack();
      yield* place.whileOpen(() => Effect.repeat(isUnread(place), { until: (isOn) => !isOn }));
      expect((yield* place.runner.orders).at(-1)).toEqual({ order: "endRun", input: work.runId });
    }).pipe(Effect.scoped),
  );

  it.live("is not ended by the server when the log is there and the runner refuses", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* closedInBetween(place, true);
      const putBack = withoutLog(place, work.runId);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* watchUntil(server, work.workId, runStateIs("paused"));
          putBack();
          Object.assign(place.runs, { endRun: () => Effect.fail(lost) });
          expect((yield* Effect.flip(server.endRun(work))).message).toBe(lost.message);
          yield* watchUntil(server, work.workId, runStateIs("paused"));
          // The runner can do it again: then it has the end, and the log is read as always.
          Object.assign(place.runs, {
            endRun: (id: string) => pushAll(place, id, [wentOn, { type: "ended" }]),
          });
          yield* server.endRun(work);
          const { runs } = yield* watchUntil(server, work.workId, runStateIs("ended"));
          expect(runs[0]).toMatchObject({ workflow: wentOn.workflow, now: "You ended this run." });
          expect(yield* isUnread(place)).toBe(false);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
