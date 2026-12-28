// A person chooses how hard the agent of a step thinks. Not every model offers every level.
import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { workflow } from "./examples.ts";
import { lastStart } from "./second-path.ts";
import { goal, makeTestPlace, projectId, setup, watchUntil } from "./testkit.ts";

const reviewed = (change: { readonly model?: string; readonly effort?: string }): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) =>
    step.id === "review" && step.kind === "review" ? { ...step, ...change } : step,
  ),
});

/** What the page is told about a drawing, and what its run starts with. */
const made = Effect.fnUntraced(function* (drawing: Workflow) {
  const place = yield* makeTestPlace;
  place.agents.vagueModel = "without-known-levels";
  return yield* place.whileOpen(
    Effect.fnUntraced(function* (server) {
      yield* server.saveProjectSetup({ projectId, setup });
      const from = { kind: "workflow", workflow: drawing } as const;
      const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
      const work = yield* watchUntil(server, workId, () => true);
      const { runId } = yield* server.startRun({ workId, seen: work.version });
      return { work, plan: yield* lastStart(place, runId) };
    }),
  );
}, Effect.scoped);

describe("the effort of a step", () => {
  it.live("is a hint and stops no run when the model does not offer it", () =>
    Effect.gen(function* () {
      const { work, plan } = yield* made(reviewed({ model: "claude-haiku-5-5", effort: "xhigh" }));
      expect(work).toMatchObject({ canRun: true });
      expect(work.problems).toEqual([
        {
          rule: 20,
          level: "look",
          stepId: "review",
          text: "“Review the change” has the effort “Extra High”, and Claude Haiku 5.5 does not offer that one. It works with its usual effort.",
        },
      ]);
      expect(plan.workflow).toEqual(work.workflow);
    }),
  );

  it.live.each<[string, { readonly model?: string; readonly effort: string }, string]>([
    ["of the usual model", { effort: "max" }, "Claude Haiku 5.5 does not offer that one"],
    [
      "where nobody knows the levels",
      { model: "without-known-levels", effort: "high" },
      "Claude Code does not say which efforts without-known-levels has",
    ],
    [
      "where the program chooses the model itself",
      { model: "chosen-by-itself", effort: "high" },
      "Claude Code does not say which efforts its usual model has",
    ],
  ])("is a hint when it is not sent: %s", ([, chosen, why]) =>
    Effect.gen(function* () {
      const { work } = yield* made(reviewed(chosen));
      const level = chosen.effort === "max" ? "Max" : "High";
      expect(work.problems.map(({ rule, text }) => [rule, text])).toEqual([
        [
          20,
          `“Review the change” has the effort “${level}”, and ${why}. It works with its usual effort.`,
        ],
      ]);
    }),
  );

  it.live.each<[string, { readonly model?: string; readonly effort?: string }]>([
    ["that the model offers", { model: "claude-haiku-5-5", effort: "high" }],
    ["of the usual model, when that one offers it", { effort: "high" }],
    ["of a model that nobody lists, and that gets it", { model: "their-own-model", effort: "max" }],
    ["that nobody chose", { model: "claude-haiku-5-5" }],
  ])("%s is no problem", ([, chosen]) =>
    Effect.gen(function* () {
      const { work, plan } = yield* made(reviewed(chosen));
      expect(work.problems).toEqual([]);
      expect(plan.workflow).toEqual(reviewed(chosen));
    }),
  );
});
