// The steps that the other side added, so that none of them takes the place of one of mine.
import type { Step, Workflow } from "@combraton/drawing";
import * as Equal from "effect/Equal";

import { goneFrom } from "./arrows.ts";
import { firstFree, through } from "./step-edits.ts";

const byId = (steps: readonly Step[]) => new Map(steps.map((step) => [step.id, step]));

const withId = (workflow: Workflow, from: string, to: string): Workflow => {
  const renamed = (id: string) => (id === from ? to : id);
  return {
    ...workflow,
    steps: workflow.steps.map((step): Step => ({
      ...step,
      id: renamed(step.id),
      after: step.after.map(renamed),
    })),
    loops: workflow.loops.map((loop) => ({
      ...loop,
      from: renamed(loop.from),
      backTo: renamed(loop.backTo),
    })),
  };
};

// Their step is the one that I sent: as it was, but for what taking out other steps did to it.
function couldBeSent(step: Step, theirs: Workflow, sent: readonly Workflow[]) {
  return sent.some((workflow) => {
    const one = byId(workflow.steps).get(step.id);
    if (!one) return false;
    return Equal.equals({ ...one, after: through(one.after, goneFrom(workflow, theirs)) }, step);
  });
}

// Two different new steps can get the same id, as when two windows add one. Both stay.
function withOwnIds(
  base: Workflow,
  mine: Workflow,
  theirs: Workflow,
  sent: readonly Workflow[],
): Workflow {
  const was = byId(base.steps);
  const own = byId(mine.steps);
  let result = theirs;
  for (const step of theirs.steps) {
    const twin = own.get(step.id);
    if (was.has(step.id) || !twin || Equal.equals(twin, step)) continue;
    if (couldBeSent(step, theirs, sent)) continue;
    const taken = byId([...base.steps, ...mine.steps, ...result.steps]);
    result = withId(
      result,
      step.id,
      firstFree(step.kind, (id) => taken.has(id), "_"),
    );
  }
  return result;
}

// A new step of theirs with the name of a new one of mine gets the next free name.
function withOwnNames(base: Workflow, mine: Workflow, theirs: Workflow): Workflow {
  const was = byId(base.steps);
  const own = byId(mine.steps);
  const lower = (step: Step) => step.name.toLowerCase();
  const added = new Set(mine.steps.filter(({ id }) => !was.has(id)).map(lower));
  const taken = new Set([...mine.steps, ...theirs.steps].map(lower));
  const steps = theirs.steps.map((step) => {
    if (was.has(step.id) || own.has(step.id) || !added.has(lower(step))) return step;
    const name = firstFree(step.name, (wish) => taken.has(wish.toLowerCase()), " ");
    taken.add(name.toLowerCase());
    return { ...step, name };
  });
  return { ...theirs, steps };
}

/** `theirs`, ready to be brought together: their new steps have ids and names of their own. */
export const apart = (
  base: Workflow,
  mine: Workflow,
  theirs: Workflow,
  sent: readonly Workflow[],
) => withOwnNames(base, mine, withOwnIds(base, mine, theirs, sent));
