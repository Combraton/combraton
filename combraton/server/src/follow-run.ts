// The person changes the drawing of a run. The one of its work goes along, because that is the one that
// they see and run next. Without this, "Run it again" would take the drawing from before the change.
import {
  blanksIn,
  blanksOfStep,
  describeChange,
  fillBlanks,
  type Workflow,
} from "@combraton/drawing";
import type { LastChanged } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import { cardOfChat, titleOf, typedGoalOf } from "./goal.ts";
import { asInRun } from "./new-run.ts";
import type { PlanEvent } from "./plan-changes.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import { writtenAfter } from "./written.ts";

/**
 * The new drawing of a run with the blanks of the work back in it: a step that nobody changed stays as
 * the work has it. `filled` is the drawing of the work as the run had it until now.
 */
function withBlanksOf(own: Workflow, filled: Workflow, next: Workflow): Workflow {
  const textOf = (part: "name" | "summary" | "useWhen") =>
    next[part] === filled[part] ? own[part] : next[part];
  const steps = next.steps.map((step) => {
    const before = filled.steps.find(({ id }) => id === step.id);
    const kept = own.steps.find(({ id }) => id === step.id);
    return kept !== undefined && Equal.equals(before, step) ? kept : step;
  });
  const words = { name: textOf("name"), summary: textOf("summary"), useWhen: textOf("useWhen") };
  const used = new Set([
    ...Object.values(words).flatMap(blanksIn),
    ...steps.flatMap((step) => [...blanksOfStep(step)]),
  ]);
  return { ...next, ...words, steps, blanks: own.blanks.filter(({ id }) => used.has(id)) };
}

/** All that the person wrote for a work, after a change that they made or that an agent proposed. */
const writtenWith = (
  work: WorkRecord,
  { proposedBy, words }: PlanEvent,
  after: Parameters<typeof writtenAfter>[1],
) => {
  if (proposedBy === "person") return writtenAfter(work, after);
  const text = words.trim();
  // Then what they asked for stands only in the chat about the workflow, so nobody has all of it here.
  if (text === "") return null;
  return work.written && [...work.written, { text, at: after.updatedAt }];
};

/**
 * The work after its `run` got the drawing of this event. It stays the same when the person has another
 * draft there than the run had, while an agent draws, and when it has that drawing already. `proposalId`
 * is the proposal of the workflow's chat that the event applies or takes back.
 */
export function followRun(
  work: WorkRecord,
  { plan }: Pick<RunRecord, "plan">,
  event: PlanEvent,
  { at, proposalId }: LastChanged,
): WorkRecord {
  const { workflow: own, values: answers, drawingState } = work;
  if (own === null || drawingState === "drawing") return work;
  const filled = asInRun(plan, fillBlanks(own, answers));
  const isAsBefore = Equal.equals(filled, event.workflow);
  if (isAsBefore || !Equal.equals(filled, plan.workflow)) return work;
  const workflow = withBlanksOf(own, filled, event.workflow);
  const ids = new Set(workflow.blanks.map(({ id }) => id));
  const values = Object.fromEntries(Object.entries(answers).filter(([id]) => ids.has(id)));
  // The first answer of a template is its goal, and the change can have taken that blank away.
  const typed = typedGoalOf(work);
  const goal = typedGoalOf({ ...work, workflow, values }) === typed ? work.goal : typed;
  const next = { ...work, workflow, values, goal };
  const isOfPerson = event.proposedBy === "person";
  const said = describeChange(filled, event.workflow);
  return {
    ...next,
    title: titleOf(next),
    changedByHand: work.changedByHand || isOfPerson,
    changedByHandAt: isOfPerson && proposalId === undefined ? at : work.changedByHandAt,
    startedFromStep: cardOfChat(work, workflow),
    lastChange: said ?? work.lastChange,
    lastChanged: said === null ? work.lastChanged : { at, ...(proposalId && { proposalId }) },
    written: writtenWith(work, event, { workflow, values, updatedAt: at }),
    updatedAt: at,
  };
}
