// A proposal after a run that does not go on any more, because it was merged or given up. It changes the
// drawing for the next run, as an edit by hand does there, and starts nothing.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { type Handlers, WorkflowProposing } from "../src/index.ts";
import { lastStart } from "./second-path.ts";
import { answers, asks, started } from "./examples.ts";
import { again, finished, givenUp, mergeIt, onServer, untilRunIs } from "./more-runs.ts";
import {
  afterBuild,
  afterEnd,
  changesIn,
  ids,
  newest,
  proposes,
  reads,
  readsAndProposes,
  toPress,
  withStyle,
} from "./proposals.ts";
import { pushAll, type TestPlace, watchUntil } from "./testkit.ts";

const all = ["build", "review", "tests", "decide"];

/** A run that is in the folder of the person, with the chat about it. */
const merged = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const work = yield* afterEnd(place, server);
  yield* mergeIt(server, work.runId);
  return work;
});

const drawingOf = (server: Handlers, workId: string) => watchUntil(server, workId, () => true);

describe("a proposal for the next run", () => {
  onServer("changes the drawing after a merge, and starts nothing", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* merged(place, server);
      yield* reads(chatId, {});
      expect(yield* proposes(chatId, withStyle)).toContain(
        "Applied, it starts nothing. It is for the next run, which begins when the person presses “Run it again”.",
      );
      const { can, runId: ofRun } = yield* newest(server, workId);
      expect(ofRun).toBeNull();
      expect(can).toMatchObject({ on: "nextRun", toRun: [], left: [] });
      expect(ids((yield* drawingOf(server, workId)).workflow ?? { steps: [] })).toEqual(all);

      const orders = (yield* place.runner.orders).length;
      yield* server.applyProposal(yield* toPress(server, workId));
      const view = yield* drawingOf(server, workId);
      expect(view.workflow?.steps).toHaveLength(5);
      expect(view.runs).toHaveLength(1);
      expect(ids(view.runs[0]?.workflow ?? { steps: [] })).toEqual(all);
      expect(yield* changesIn(place, runId)).toEqual([]);
      expect((yield* place.runner.orders).length).toBe(orders);

      const next = yield* again(server, workId);
      expect((yield* lastStart(place, next)).workflow.steps).toHaveLength(5);
    }),
  );

  onServer("is taken back as long as no run has taken it", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* merged(place, server);
      yield* reads(chatId, {});
      yield* proposes(chatId, withStyle);
      yield* server.applyProposal(yield* toPress(server, workId));
      yield* server.takeBackProposal(yield* toPress(server, workId));
      expect(ids((yield* drawingOf(server, workId)).workflow ?? { steps: [] })).toEqual(all);
      expect(yield* newest(server, workId)).toMatchObject({ state: "takenBack", can: null });

      yield* reads(chatId, {});
      yield* proposes(chatId, withStyle);
      yield* server.applyProposal(yield* toPress(server, workId));
      const press = yield* toPress(server, workId);
      yield* again(server, workId);
      const refused = yield* Effect.flip(server.takeBackProposal(press));
      expect(refused.message).toBe("A run of this work has begun since.");
      expect((yield* drawingOf(server, workId)).workflow?.steps).toHaveLength(5);
    }),
  );

  onServer("is not applied when the next run has begun meanwhile", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* merged(place, server);
      yield* reads(chatId, {});
      yield* proposes(chatId, withStyle);
      const press = yield* toPress(server, workId);
      const next = yield* again(server, workId);
      const refused = yield* Effect.flip(server.applyProposal(press));
      expect(refused.message).toBe("A run of this work has begun since.");
      expect(yield* newest(server, workId)).toMatchObject({ state: "open", can: null });
      // Also not once that run is over too: the person has seen another one since.
      yield* pushAll(place, next, [givenUp]);
      yield* untilRunIs(server, workId, next, "ended");
      expect((yield* Effect.flip(server.applyProposal(press))).message).toBe(refused.message);
      expect(ids((yield* drawingOf(server, workId)).workflow ?? { steps: [] })).toEqual(all);
    }),
  );

  onServer("is possible once a run was given up, and not before", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterBuild(place, server);
      yield* reads(chatId, {});
      const early = yield* Effect.flip(proposes(chatId, withStyle));
      expect(early.message).toBe("You read the drawing for the next run, and not that of a run.");
      expect(early.nextAction).toContain('with the "path" of the run');

      yield* pushAll(place, runId, [givenUp]);
      yield* untilRunIs(server, workId, runId, "ended");
      const late = yield* Effect.flip(readsAndProposes(chatId, withStyle));
      expect(late.message).toBe(
        "This run does not go on any more, so a change is for the next run.",
      );
      expect(late.nextAction).toContain('without a "path"');
      yield* reads(chatId, {});
      yield* proposes(chatId, withStyle);
      expect((yield* newest(server, workId)).can?.on).toBe("nextRun");
    }),
  );

  onServer("is not what a finished run gets that can still go on", (place, server) =>
    Effect.gen(function* () {
      const { workId, chatId } = yield* afterEnd(place, server);
      yield* reads(chatId, {});
      const { message } = yield* Effect.flip(proposes(chatId, withStyle));
      expect(message).toBe("You read the drawing for the next run, and not that of a run.");
      expect(yield* readsAndProposes(chatId, withStyle)).toContain(
        "Applied, the finished run goes on with it.",
      );
      expect((yield* newest(server, workId)).can?.on).toBe("afterEnd");
    }),
  );

  onServer("waits until both paths are over, and then one merge is enough", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId, chatId } = yield* afterEnd(place, server);
      const from = { runId, stepId: "tests", kind: "branch", note: "", by: null } as const;
      const second = yield* server.branchFrom(from);
      yield* lastStart(place, second.runId);
      yield* mergeIt(server, runId);
      yield* reads(chatId, {});
      expect((yield* Effect.flip(proposes(chatId, withStyle))).nextAction).toContain("of the run");

      yield* pushAll(place, second.runId, [started("decide"), asks, answers(0), finished]);
      yield* untilRunIs(server, workId, second.runId, "done");
      yield* proposes(chatId, withStyle);
      expect((yield* newest(server, workId)).can?.on).toBe("nextRun");
    }),
  );

  onServer("tells the agent which drawing to read", (place, server) =>
    Effect.gen(function* () {
      const { chatId } = yield* merged(place, server);
      const { guide } = yield* WorkflowProposing;
      expect(yield* guide(chatId)).toContain('Read workflow_drawing without a "path"');
    }),
  );
});
