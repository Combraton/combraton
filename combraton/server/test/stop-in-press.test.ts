// What is known of a proposal after the app stopped in the middle of a press, or the runner refused it.
// Only the log of the run tells whether it was done. When nobody can read that, nobody knows.
import { RunnerError } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";

import { WorkflowReading } from "../src/index.ts";
import { mark, withoutLog } from "./closed-in-between.ts";
import { workflow } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import { inDatabase } from "./old-folders.ts";
import {
  afterBuild,
  applied,
  changesIn,
  newest,
  readsAndProposes,
  toPress,
  withStyle,
} from "./proposals.ts";
import { makeTestPlace, runStateIs, type TestPlace, watchUntil } from "./testkit.ts";

/** The app stops after it noted what it sends. `isDone` says whether the runner still had the order. */
const stopsWhile = Effect.fnUntraced(function* (
  place: TestPlace,
  runId: string,
  { as, isDone }: { readonly as: "applied" | "takenBack"; readonly isDone: boolean },
) {
  const [before, after] = as === "applied" ? ["before", "workflow"] : ["workflow", "before"];
  yield* inDatabase(
    place,
    (sql) => sql`
      UPDATE proposals SET sent_json = json_object('as', ${as}, 'values', json('{}'),
        'changes', json(changes_json), 'commands', commands,
        'before', json(${sql(`${before}_json`)}), 'workflow', json(${sql(`${after}_json`)}))
    `,
  );
  yield* inDatabase(place, (sql) => mark(sql, runId));
  if (!isDone) return;
  const last = (yield* changesIn(place, runId)).at(-1);
  const steps = [...workflow.steps, withStyle.steps.at(-1)];
  const drawn = (as === "applied" ? { ...workflow, steps } : workflow) as typeof workflow;
  expect(last?.workflow).not.toEqual(drawn);
  yield* place.runner.push(runId, {
    type: "planChanged",
    workflow: drawn,
    words: "",
    proposedBy: as === "applied" ? "claude" : "person",
  });
});

/** What is noted as sent, for each proposal. */
const sentIn = (place: TestPlace) =>
  inDatabase(place, (sql) => sql`SELECT sent_json AS sent FROM proposals`);

const restarts = <E>(name: string, work: (place: TestPlace) => Effect.Effect<void, E>) =>
  it.live(name, () =>
    Effect.flatMap(makeTestPlace, work).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

/** A run with a proposal that the person can press on, and the app closed. */
const proposed = (place: TestPlace) =>
  place.whileOpen(
    Effect.fnUntraced(function* (server) {
      const work = yield* afterBuild(place, server);
      yield* readsAndProposes(work.chatId, withStyle);
      return { ...work, press: yield* toPress(server, work.workId) };
    }),
  );

const cannot = {
  message: "Nobody knows whether this was done.",
  nextAction: "Look at the log.",
};

/** The runner did what the press asked for, and the run is ended before anybody can read its log. */
const endsUnread = Effect.fnUntraced(function* (place: TestPlace, isDiscarded: boolean) {
  const { workId, runId, chatId, press } = yield* proposed(place);
  yield* stopsWhile(place, runId, { as: "applied", isDone: true });
  const putBack = withoutLog(place, runId);
  yield* place.whileOpen(
    Effect.fnUntraced(function* (server) {
      yield* watchUntil(server, workId, runStateIs("paused"));
      yield* server.endRun({ runId });
      const view = yield* watchUntil(server, workId, runStateIs("ended"));
      expect(view.proposal).toBeUndefined();
      expect(yield* newest(server, workId)).toMatchObject({ state: "unknown", can: null, cannot });
      expect(yield* Effect.flip(server.applyProposal(press))).toMatchObject(cannot);
      const { state } = yield* WorkflowReading;
      expect(yield* state(chatId, {})).toContain("Nobody knows whether it was done");
      if (!isDiscarded) return;
      yield* server.dismissProposal({ proposalId: press.proposalId });
      expect(yield* newest(server, workId)).toMatchObject({ state: "dismissed", mayBeDone: true });
      // That it was discarded does not say that nothing of it was done.
      const told = yield* state(chatId, {});
      expect(told).toContain("The person discarded it. Nobody knows whether it was done before");
      expect(told).not.toContain("nothing of it was done");
    }),
  );
  // Once the log is there again, it says what was done.
  putBack();
  yield* place.whileOpen(
    Effect.fnUntraced(function* (server) {
      yield* watchUntil(server, workId, ({ workflow: now }) => now?.steps.length === 5);
      expect((yield* newest(server, workId)).state).toBe("applied");
    }),
  );
});

describe("a stop of the app in the middle of a press", () => {
  restarts("is known to be applied at the next start, and is never applied again", (place) =>
    Effect.gen(function* () {
      const { workId, runId, press } = yield* proposed(place);
      yield* stopsWhile(place, runId, { as: "applied", isDone: true });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.applyProposal(press);
          expect(yield* newest(server, workId)).toMatchObject({ state: "applied" });
          expect(yield* changesIn(place, runId)).toHaveLength(1);
        }),
      );
    }),
  );

  restarts("leaves it open when the runner never had the order", (place) =>
    Effect.gen(function* () {
      const { workId, runId, press } = yield* proposed(place);
      yield* stopsWhile(place, runId, { as: "applied", isDone: false });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          expect(yield* newest(server, workId)).toMatchObject({ state: "open" });
          expect(yield* sentIn(place)).toEqual([{ sent: null }]);
          yield* server.applyProposal(press);
          expect(yield* changesIn(place, runId)).toHaveLength(1);
        }),
      );
    }),
  );

  restarts("leaves nobody knowing, as long as the log cannot be read", (place) =>
    endsUnread(place, false),
  );
  restarts("lets the person discard it then, and a log that is read later still counts", (place) =>
    endsUnread(place, true),
  );

  restarts("lets nobody discard what was applied before", (place) =>
    Effect.gen(function* () {
      const { workId, runId } = yield* place.whileOpen((server) => applied(place, server));
      yield* stopsWhile(place, runId, { as: "takenBack", isDone: true });
      withoutLog(place, runId);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* watchUntil(server, workId, runStateIs("paused"));
          yield* server.endRun({ runId });
          yield* watchUntil(server, workId, runStateIs("ended"));
          const { proposalId, state } = yield* newest(server, workId);
          expect(state).toBe("unknown");
          expect(yield* Effect.flip(server.dismissProposal({ proposalId }))).toMatchObject(cannot);
        }),
      );
    }),
  );

  restarts("is known to be taken back, and is never taken back again", (place) =>
    Effect.gen(function* () {
      const { workId, runId, press } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* applied(place, server);
          return { ...work, press: yield* toPress(server, work.workId) };
        }),
      );
      yield* stopsWhile(place, runId, { as: "takenBack", isDone: true });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.takeBackProposal(press);
          expect(yield* newest(server, workId)).toMatchObject({ state: "takenBack" });
          expect(yield* changesIn(place, runId)).toHaveLength(2);
        }),
      );
    }),
  );
});

describe("a press that the runner refused", () => {
  onServer(
    "leaves nothing sent, so the proposal stays open whatever comes later",
    (place, server) =>
      Effect.gen(function* () {
        const { workId, runId, chatId } = yield* afterBuild(place, server);
        yield* readsAndProposes(chatId, withStyle);
        const press = yield* toPress(server, workId);
        const refusal = new RunnerError({ why: "notNow", message: "Not at this moment." });
        Object.assign(place.runs, { changePlan: () => Effect.fail(refusal) });
        expect((yield* Effect.flip(server.applyProposal(press))).message).toBe(refusal.message);
        expect(yield* sentIn(place)).toEqual([{ sent: null }]);
        yield* inDatabase(
          place,
          (sql) => sql`
          UPDATE runs SET seen_json = json_set(seen_json, '$.endedUnread', json('true'))
          WHERE run_id = ${runId}
        `,
        );
        expect((yield* newest(server, workId)).state).toBe("open");
        yield* server.dismissProposal({ proposalId: press.proposalId });
        expect((yield* newest(server, workId)).state).toBe("dismissed");
      }),
  );
});
