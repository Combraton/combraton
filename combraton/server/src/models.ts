// Whether a drawing names a model that belongs to another agent than the one of its step. An agent that
// draws can write that. The checker cannot know it: the lists of models change from day to day.
import { agentNames, isChatCard, type Problem, type Step } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import { cannotRun } from "./errors.ts";
import { ReadyAgents } from "./ready-agents.ts";
import type { RunPlan } from "./records.ts";

/** Each step with a model of another agent. The card of a chat is done already. */
export const modelProblems = Effect.fn("modelProblems")(function* (steps: readonly Step[]) {
  const agents = yield* ReadyAgents;
  const wrong = yield* Effect.filter(steps, (step) =>
    "agent" in step && step.model !== undefined && !isChatCard(step)
      ? agents.isOfAnother(step.agent, step.model)
      : Effect.succeed(false),
  );
  return wrong.flatMap((step): readonly Problem[] => {
    if (!("agent" in step)) return [];
    const text = `"${step.name}" has the model "${step.model}", and ${agentNames[step.agent]} does not have that one.`;
    return [{ rule: 1, level: "mustFix", stepId: step.id, text }];
  });
});

/** Refuses a run before it costs anything, when an agent in it would only fail. */
export const checkModels = Effect.fn("checkModels")(function* ({
  workflow,
  reused,
}: Pick<RunPlan, "workflow" | "reused">) {
  const done = new Set(reused.map(({ stepId }) => stepId));
  const [problem] = yield* modelProblems(workflow.steps.filter(({ id }) => !done.has(id)));
  if (problem) return yield* cannotRun(problem.text, "Choose another model for this step.");
});
