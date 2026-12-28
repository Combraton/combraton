// Whether a drawing names a model that belongs to another agent than the one of its step. An agent that
// draws can write that. The checker cannot know it: the lists of models change from day to day.
import {
  AgentId,
  agentNames,
  effortName,
  modelName,
  type Problem,
  type Step,
} from "@combraton/drawing";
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
 * Each step with an effort that its model does not offer, as a hint: it runs with the usual one. Nothing
 * is said while the levels of the model are not known, or when the step takes the usual model.
 */
const effortHints = Effect.fn("effortHints")(function* (steps: readonly Step[]) {
  const { modelsOf } = yield* ReadyAgents;
  const hints = yield* Effect.forEach(steps, (step) =>
    "agent" in step && step.model !== undefined && step.effort !== undefined
      ? Effect.map(modelsOf(step.agent), ({ models }): readonly Problem[] => {
          const { model, effort } = step;
          const levels = models.find((one) => one.model === model)?.efforts;
          if (!levels || levels.some((level) => level.effort === effort)) return [];
          const name = modelName(model ?? "", models);
          const text = `“${step.name}” has the effort “${effortName(effort ?? "")}”, and ${name} does not offer that one. It works with its usual effort.`;
          return [{ rule: 20, level: "look", stepId: step.id, text }];
        })
      : Effect.succeed([]),
  );
  return hints.flat();
});

/**
 * The same as a hint for the page, with the efforts that a model does not offer. It does not switch Run
 * off: a page can be older than the lists of models, and pressing Run looks at them again.
 */
export const modelHints = Effect.fn("modelHints")(function* (steps: readonly Step[]) {
  const wrong = yield* modelProblems(steps);
  return [
    ...wrong.map((one): Problem => ({ ...one, level: "look", text: `${one.text} ${CHOOSE}` })),
    ...(yield* effortHints(steps)),
  ];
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
