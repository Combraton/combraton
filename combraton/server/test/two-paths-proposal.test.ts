// A proposal where a piece of work has two paths: it is for one of them, and the other one goes on with
// its own drawing.
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { started, workflow } from "./examples.ts";
import { firstRun, onServer, untilRunIs } from "./more-runs.ts";
import { change } from "./plans.ts";
import {
  changesIn,
  ids,
  newest,
  readsAndProposes,
  style,
  talks,
  toPress,
  withRealChanges,
  withStyle,
} from "./proposals.ts";
import { lastStart } from "./second-path.ts";
import { pushAll, watchUntil } from "./testkit.ts";

onServer("a proposal changes only the path that it was made for", (place, server) =>
  Effect.gen(function* () {
    withRealChanges(place);
    const { workId, runId } = yield* firstRun(place, server);
    const from = { runId, stepId: "tests", kind: "branch", note: "", by: null } as const;
    const second = yield* server.branchFrom(from);
    yield* lastStart(place, second.runId);
    yield* pushAll(place, second.runId, [started("decide")]);
    yield* untilRunIs(server, workId, second.runId, "running");
    const chatId = yield* talks(place, server, workId);

    yield* readsAndProposes(chatId, withStyle);
    expect(yield* newest(server, workId)).toMatchObject({ runId, can: { on: "afterEnd" } });
    const press = yield* toPress(server, workId);
    // The other path is changed by hand meanwhile. What the person read of this one is still true.
    const steps = [...workflow.steps, { ...style, id: "by-hand" }];
    yield* change(second.runId, { workflow: { ...workflow, steps } });
    expect(yield* newest(server, workId)).toMatchObject({ hasMoved: false });
    yield* server.applyProposal(press);

    expect(yield* changesIn(place, runId)).toMatchObject([{ proposedBy: "claude" }]);
    // Both are at work now, each with its own drawing.
    const view = yield* watchUntil(server, workId, ({ runs }) =>
      runs.every(({ state }) => state === "running"),
    );
    const stepsOf = (id: string) =>
      view.runs.flatMap((run) => (run.runId === id ? ids(run.workflow ?? workflow) : []));
    const own = ids(workflow);
    expect(stepsOf(runId)).toEqual([...own, "lint"]);
    expect(stepsOf(second.runId)).toEqual([...own, "by-hand"]);
  }),
);
