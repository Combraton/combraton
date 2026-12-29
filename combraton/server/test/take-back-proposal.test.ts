// The person takes back a proposal that they applied. It is one more change, and only of what is still
// as the proposal left it. And what is known after the app stopped in the middle of a press.
import { describe, expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";

import { type Handlers, WorkflowReading } from "../src/index.ts";
import { started, workflow } from "./examples.ts";
import { mark, withoutLog } from "./closed-in-between.ts";
import { onServer } from "./more-runs.ts";
import { inDatabase } from "./old-folders.ts";
import { change } from "./plans.ts";
import {
  afterBuild,
  afterEnd,
  changesIn,
  ids,
  newest,
  readsAndProposes,
  toPress,
  withStyle,
} from "./proposals.ts";
import { makeTestPlace, pushAll, runStateIs, type TestPlace, watchUntil } from "./testkit.ts";

const all = ["build", "review", "tests", "decide"];
const slower = [
  { id: "build" },
  { id: "review", brief: "Look for slow code too." },
  { id: "tests", command: "npm run test:all" },
  { id: "decide" },
];

/** A run whose drawing the person changed with "Apply". */
const applied = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  proposed: Readonly<Record<string, unknown>> = withStyle,
) {
  const work = yield* afterBuild(place, server);
  yield* readsAndProposes(work.chatId, proposed);
  yield* server.applyProposal(yield* toPress(server, work.workId));
  return work;
});

describe("the person's press on Take it back", () => {
  onServer("puts back what was there, once, as one more line of the log", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId } = yield* applied(place, server);
      const { can } = yield* newest(server, workId);
      expect(can && ids(can.after)).toEqual(all);
      const press = yield* toPress(server, workId);
      yield* Effect.all([server.takeBackProposal(press), server.takeBackProposal(press)], {
        concurrency: "unbounded",
      });
      yield* server.takeBackProposal(press);
      const changes = yield* changesIn(place, runId);
      expect(changes).toMatchObject([
        { proposedBy: "claude" },
        { proposedBy: "person", words: "" },
      ]);
      expect(changes[1]?.workflow).toEqual(workflow);
      expect(yield* newest(server, workId)).toMatchObject({ state: "takenBack", can: null });
      expect((yield* Effect.flip(server.applyProposal(press))).message).toBe(
        "You took this proposal back.",
      );
    }),
  );

  onServer("leaves what the person changed by hand since", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId } = yield* applied(place, server, { steps: slower });
      const [now] = yield* changesIn(place, runId);
      const steps = (now?.workflow.steps ?? []).map((step) =>
        step.id === "tests" ? { ...step, command: "npm run test:mine" } : step,
      );
      yield* change(runId, { workflow: { ...workflow, steps }, basedOn: 3 });
      const { can, cannot } = yield* newest(server, workId);
      expect(cannot).toEqual({
        message: "“Login tests” was changed since, so it stays as it is now.",
        nextAction: "This can still be taken back: “Review the change” is as before.",
      });
      expect(can?.left).toMatchObject([{ stepId: "tests" }]);
      yield* server.takeBackProposal(yield* toPress(server, workId));
      const last = (yield* changesIn(place, runId)).at(-1);
      expect(last?.workflow.steps[1]).toEqual(workflow.steps[1]);
      expect(last?.workflow.steps[2]).toMatchObject({ command: "npm run test:mine" });
    }),
  );

  onServer("names the step that has begun, and does nothing that was not shown", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId } = yield* applied(place, server, { steps: slower });
      const press = yield* toPress(server, workId);
      yield* pushAll(place, runId, [started("review")]);
      yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
      const refused = yield* Effect.flip(server.takeBackProposal(press));
      expect(refused.message).toBe("“Review the change” has begun already, so it stays as it is.");
      expect(refused.nextAction).toBe("This can still be taken back: “Login tests” is as before.");
      expect(yield* changesIn(place, runId)).toHaveLength(1);
    }),
  );

  onServer("does not start a run again that is over", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterEnd(place, server);
      yield* readsAndProposes(chatId, withStyle);
      const press = yield* toPress(server, workId);
      yield* server.applyProposal(press);
      yield* pushAll(place, runId, [{ type: "finished" }]);
      yield* watchUntil(server, workId, ({ state }) => state === "done");
      const { can, cannot } = yield* newest(server, workId);
      expect(can).toBeNull();
      expect(cannot?.message).toBe("This run is over, so nothing in it is taken back.");
      yield* Effect.flip(server.takeBackProposal(press));
      expect(yield* changesIn(place, runId)).toHaveLength(1);
    }),
  );
});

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

const restarts = <E>(name: string, work: (place: TestPlace) => Effect.Effect<void, E>) =>
  it.live(name, () =>
    Effect.flatMap(makeTestPlace, work).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

describe("a stop of the app in the middle of a press", () => {
  restarts("is known to be applied at the next start, and is never applied again", (place) =>
    Effect.gen(function* () {
      const { workId, runId, press } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* afterBuild(place, server);
          yield* readsAndProposes(work.chatId, withStyle);
          return { ...work, press: yield* toPress(server, work.workId) };
        }),
      );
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
      const { workId, runId, press } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* afterBuild(place, server);
          yield* readsAndProposes(work.chatId, withStyle);
          return { ...work, press: yield* toPress(server, work.workId) };
        }),
      );
      yield* stopsWhile(place, runId, { as: "applied", isDone: false });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          expect(yield* newest(server, workId)).toMatchObject({ state: "open" });
          yield* server.applyProposal(press);
          expect(yield* changesIn(place, runId)).toHaveLength(1);
        }),
      );
    }),
  );

  restarts("leaves nobody knowing, as long as the log cannot be read", (place) =>
    Effect.gen(function* () {
      const { workId, runId, chatId, press } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* afterBuild(place, server);
          yield* readsAndProposes(work.chatId, withStyle);
          return { ...work, press: yield* toPress(server, work.workId) };
        }),
      );
      yield* stopsWhile(place, runId, { as: "applied", isDone: true });
      const putBack = withoutLog(place, runId);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* watchUntil(server, workId, runStateIs("paused"));
          yield* server.endRun({ runId });
          const view = yield* watchUntil(server, workId, runStateIs("ended"));
          expect(view.proposal).toBeUndefined();
          const cannot = {
            message: "Nobody knows whether this was done.",
            nextAction: "Look at the log.",
          };
          expect(yield* newest(server, workId)).toMatchObject({
            state: "unknown",
            can: null,
            cannot,
          });
          const { proposalId } = press;
          for (const pressed of [
            server.applyProposal(press),
            server.dismissProposal({ proposalId }),
          ]) {
            expect(yield* Effect.flip(pressed)).toMatchObject(cannot);
          }
          const { state } = yield* WorkflowReading;
          expect(yield* state(chatId, {})).toContain("Nobody knows whether it was done");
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
