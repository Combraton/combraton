// The changes a person makes right on the drawing: where a new step goes, and which arrows there can be.
import { type AgentId, stepsAfter, type Workflow } from "@combraton/drawing";

import type { Edge } from "../drawing/geometry.ts";
import { addStepAfter, changeStep, newStep } from "./step-edits.ts";

/** What the three buttons under a drawing add. */
export type Added = "agent" | "review" | "check";

/** A drawing with a new step in it, and the id of that step. */
export interface WithStep {
  readonly workflow: Workflow;
  readonly stepId: string;
}

/** Whether a step is in a drawing. */
export const has = ({ steps }: Workflow, stepId: string | null): stepId is string =>
  steps.some(({ id }) => id === stepId);

// The last step that no other waits for. In a circle every step has one that waits.
function lastStep({ steps }: Workflow): string | null {
  const last = steps.filter(({ id }) => !steps.some(({ after }) => after.includes(id))).at(-1);
  return (last ?? steps.at(-1))?.id ?? null;
}

const reviewsOf = ({ steps, loops }: Workflow, stepId: string) =>
  loops.flatMap(({ from, backTo }) =>
    backTo === stepId && steps.some(({ id, kind }) => id === from && kind === "review")
      ? [from]
      : [],
  );

// A check looks at the reviewed work, so it goes behind the last review of that step.
function behindReviews(workflow: Workflow, stepId: string): string {
  const reviews = reviewsOf(workflow, stepId);
  const last = reviews.find((id) => {
    const later = stepsAfter(workflow, id);
    return !reviews.some((other) => other !== id && later.has(other));
  });
  return last ?? stepId;
}

/**
 * The step that a review goes to: the chosen one, or else the last agent that changes files and has
 * no review. A sentence for the person where there is none.
 */
export function toReview(
  workflow: Workflow,
  chosen: string | null,
): { readonly stepId: string } | { readonly refused: string } {
  const writers = workflow.steps.filter(
    (step) => step.kind === "agent" && step.files === "changes",
  );
  if (writers.length === 0) {
    return { refused: "No agent here changes files, so there is nothing to review." };
  }
  const open = writers.filter(({ id }) => reviewsOf(workflow, id).length === 0);
  const step = open.find(({ id }) => id === chosen) ?? open.at(-1);
  return step ? { stepId: step.id } : { refused: "Every agent already has a review loop." };
}

/** Adds what a button stands for: after the chosen step, or without one after the last. */
export function addWith(
  workflow: Workflow,
  kind: Added,
  chosen: string | null,
  agents: readonly AgentId[],
): WithStep | { readonly refused: string } {
  const place = has(workflow, chosen) ? chosen : lastStep(workflow);
  if (kind === "review") {
    const target = toReview(workflow, chosen);
    return "refused" in target ? target : addAfter(workflow, target.stepId, kind, agents);
  }
  if (place === null) return addAgent(workflow, null, agents);
  const after = kind === "check" ? behindReviews(workflow, place) : place;
  return addAfter(workflow, after, kind, agents);
}

function addAfter(
  workflow: Workflow,
  afterId: string,
  kind: Added,
  agents: readonly AgentId[],
): WithStep {
  const { workflow: next, stepId } = addStepAfter(workflow, afterId, kind, agents);
  return stepId === null ? addAgent(workflow, null, agents) : { workflow: next, stepId };
}

/**
 * Adds an agent where the person dropped it. It waits for `from`, or for nothing, and nothing else
 * in the drawing waits for it.
 */
export function addAgent(
  workflow: Workflow,
  from: string | null,
  agents: readonly AgentId[],
): WithStep {
  const previous = workflow.steps.find(({ id }) => id === from);
  const step = newStep(workflow, previous, "agent", agents);
  return { workflow: { ...workflow, steps: [...workflow.steps, step] }, stepId: step.id };
}

/**
 * What an arrow from one step to another would be: possible, there already, or a circle. `gone` when
 * one of the steps was removed since it was begun.
 */
export function arrowBetween(
  workflow: Workflow,
  { from, to }: Edge,
): "new" | "there" | "circle" | "gone" {
  if (!has(workflow, from) || !has(workflow, to)) return "gone";
  if (from === to || stepsAfter(workflow, to).has(from)) return "circle";
  const waits = workflow.steps.find(({ id }) => id === to)?.after ?? [];
  return waits.includes(from) ? "there" : "new";
}

/** The steps that can wait for `from`. The checker says later whether that is wise. */
export const canWaitFor = (workflow: Workflow, from: string): ReadonlySet<string> =>
  new Set(
    workflow.steps.flatMap(({ id }) =>
      arrowBetween(workflow, { from, to: id }) === "new" ? [id] : [],
    ),
  );

/** The drawing with one arrow more. An arrow that cannot be changes nothing. */
export const connect = (workflow: Workflow, edge: Edge): Workflow =>
  arrowBetween(workflow, edge) === "new"
    ? changeStep(workflow, edge.to, (step) => ({ ...step, after: [...step.after, edge.from] }))
    : workflow;

/** The drawing without one arrow. Both steps stay. */
export const disconnect = (workflow: Workflow, { from, to }: Edge): Workflow =>
  changeStep(workflow, to, (step) => ({ ...step, after: step.after.filter((id) => id !== from) }));
