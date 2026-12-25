// An agent that draws can give one agent the model of another one, and so can a file.
import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { answers, ask, good, isDrawn, says } from "./drawing-agents.ts";
import { answers as answered, asks, proved, started, workflow } from "./examples.ts";
import { lastStart } from "./second-path.ts";
import { goal, makeTestPlace, projectId, pushAll, setup, watchUntil } from "./testkit.ts";

const model = "gpt-6-luna";
const withModel = (stepId: string): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) =>
    step.id === stepId && step.kind === "review" ? { ...step, model } : step,
  ),
});
const mixedUp = says(JSON.stringify(withModel("review")));
const trouble =
  '"Review the change" has the model "gpt-6-luna", and Claude does not have that one.';

describe("a model of another agent", () => {
  it.live("sends a drawing back to the agent that drew it", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.mixedUpModel = model;
      place.agents.answer = answers(place, mixedUp, says(good));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          const work = yield* watchUntil(server, workId, isDrawn);
          expect(work).toMatchObject({ state: "draft", workflow, problems: [] });
          expect(place.agents.asked).toHaveLength(2);
          expect(place.agents.asked[1]?.brief).toContain(trouble);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("starts no run, and names the step", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.mixedUpModel = model;
      place.agents.answer = answers(place, mixedUp, mixedUp, mixedUp);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const { workId } = yield* ask(server);
          const work = yield* watchUntil(server, workId, isDrawn);
          expect(work).toMatchObject({ state: "draft", workflow: withModel("review") });
          const start = server.startRun({ workId, seen: work.version });
          expect(yield* Effect.flip(start)).toMatchObject({
            reason: "cannotRun",
            message: trouble,
            nextAction: "Choose another model for this step.",
          });
          expect((yield* watchUntil(server, workId, () => true)).runs).toEqual([]);

          const by = { workId, basedOn: work.version, values: {} };
          yield* server.changeWorkflow({ ...by, workflow });
          const changed = yield* watchUntil(server, workId, ({ version }) => version > by.basedOn);
          yield* server.startRun({ workId, seen: changed.version });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("stops a second path only when the step has to work again", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const from = { kind: "workflow", workflow: withModel("review") } as const;
          const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
          const { runId } = yield* server.startRun({ workId, seen: 1 });
          yield* lastStart(place, runId);
          yield* pushAll(place, runId, [...proved, started("decide"), asks]);
          yield* pushAll(place, runId, [answered(0), { type: "finished" }]);
          yield* watchUntil(server, workId, ({ state }) => state === "done");

          place.agents.mixedUpModel = model;
          const redo = { runId, kind: "redo", note: "", by: null } as const;
          expect(
            yield* Effect.flip(server.branchFrom({ ...redo, stepId: "review" })),
          ).toMatchObject({ reason: "cannotRun", message: trouble });
          const second = yield* server.branchFrom({ ...redo, stepId: "tests" });
          expect(
            (yield* lastStart(place, second.runId)).reused.map(({ stepId }) => stepId),
          ).toEqual(["build", "review"]);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
