// The person takes back a proposal that they applied. It is one more change, and only of what is still
// as the proposal left it.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { started, workflow } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import { change } from "./plans.ts";
import {
  afterEnd,
  applied,
  changesIn,
  ids,
  newest,
  readsAndProposes,
  toPress,
  withStyle,
} from "./proposals.ts";
import { pushAll, watchUntil } from "./testkit.ts";

const all = ["build", "review", "tests", "decide"];
const slower = [
  { id: "build" },
  { id: "review", brief: "Look for slow code too." },
  { id: "tests", command: "npm run test:all" },
  { id: "decide" },
];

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
