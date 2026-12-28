// Whether a drawing names a model that belongs to another agent than the one of its step. An agent that
// draws can write that. The checker cannot know it: the lists of models change from day to day.
import { AgentId, agentNames, modelName, type Problem, type Step } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import { cannotRun } from "./errors.ts";
import { ReadyAgents } from "./ready-agents.ts";
import type { RunPlan, WorkRecord } from "./records.ts";

const CHOOSE = "Choose another model on its card.";

/** What a person reads for a model, by the lists of all agents: a step can have one of another agent. */
export const nameOfModel = Effect.fnUntraced(function* (model: string) {
  const { modelsOf } = yield* ReadyAgents;
  const lists = yield* Effect.forEach(AgentId.literals, modelsOf);
  return modelName(
    model,
    lists.flatMap(({ models }) => models),
  );
});

/** Each step with a model of another agent. */
export const modelProblems = Effect.fn("modelProblems")(function* (steps: readonly Step[]) {
  const agents = yield* ReadyAgents;
  const wrong = yield* Effect.filter(steps, (step) =>
    "agent" in step && step.model !== undefined
      ? agents.isOfAnother(step.agent, step.model)
      : Effect.succeed(false),
  );
  return yield* Effect.forEach(
    wrong.filter((step) => "agent" in step),
    Effect.fnUntraced(function* (step): Effect.fn.Return<Problem, never, ReadyAgents> {
      const name = yield* nameOfModel(step.model ?? "");
      const text = `“${step.name}” has the model “${name}”, and ${agentNames[step.agent]} does not have that one.`;
      return { rule: 19, level: "mustFix", stepId: step.id, text };
    }),
  );
});

/** The steps of a work that somebody still has to do. What its chat did is done already. */
export const stepsToDo = ({
  workflow,
  startedFromStep,
}: Pick<WorkRecord, "workflow" | "startedFromStep">): readonly Step[] =>
  workflow?.steps.filter(({ id }) => id !== startedFromStep) ?? [];

/**
 * The same as a hint for the page. It does not switch Run off: a page can be older than the lists of
 * models, and pressing Run looks at them again.
 */
export const modelHints = Effect.fn("modelHints")(function* (steps: readonly Step[]) {
  const wrong = yield* modelProblems(steps);
  return wrong.map((one): Problem => ({ ...one, level: "look", text: `${one.text} ${CHOOSE}` }));
});

/**
 * Refuses a run before it costs anything, when an agent in it would only fail. A step whose work is
 * reused does not count. For a second path, `redone` is the step that can get another model there.
 */
export const checkModels = Effect.fn("checkModels")(function* (
  { workflow, reused }: Pick<RunPlan, "workflow" | "reused">,
  redone?: string | null,
) {
  const done = new Set(reused.map(({ stepId }) => stepId));
  const [problem] = yield* modelProblems(workflow.steps.filter(({ id }) => !done.has(id)));
  if (!problem) return;
  if (redone === undefined) return yield* cannotRun(problem.text, CHOOSE);
  const isHere = problem.stepId === redone;
  return yield* cannotRun(
    problem.text,
    isHere
      ? "Choose another model for this step."
      : "Change the model in the drawing, then start a new run.",
  );
});
