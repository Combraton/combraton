// What keeps the arrows of two sides whole when they are brought together.
import { stepsAfter, type Workflow } from "@combraton/drawing";
import * as Equal from "effect/Equal";

import type { Clash } from "./clash.ts";
import { through } from "./step-edits.ts";

/** The steps of `base` that are not in `side`, each with what it waited for. */
export function goneFrom(base: Workflow, side: Workflow) {
  const there = new Set(side.steps.map(({ id }) => id));
  return new Map(base.steps.flatMap(({ id, after }) => (there.has(id) ? [] : [[id, after]])));
}

/** The steps in `stay`: in the order of `spine`, the others after the one they stood after. */
export function woven(
  spine: readonly string[],
  other: readonly string[],
  stay: ReadonlySet<string>,
): string[] {
  const order = spine.filter((id) => stay.has(id));
  let previous = -1;
  for (const id of other) {
    const at = order.indexOf(id);
    if (at >= 0) previous = at;
    else if (stay.has(id)) order.splice((previous += 1), 0, id);
  }
  return order;
}

/** No arrow and no loop leads to a step that is not there. `before` tells what those waited for. */
export function closeGaps(workflow: Workflow, ...before: readonly Workflow[]): Workflow {
  const there = new Set(workflow.steps.map(({ id }) => id));
  const gone = new Map(before.flatMap((side) => [...goneFrom(side, workflow)]));
  const steps = workflow.steps.map((step) => {
    if (step.after.every((id) => there.has(id))) return step;
    return { ...step, after: through(step.after, gone).filter((id) => there.has(id)) };
  });
  const loops = workflow.loops.filter(({ from, backTo }) => there.has(from) && there.has(backTo));
  return { ...workflow, steps, loops };
}

const inCircle = (workflow: Workflow) =>
  new Set(workflow.steps.flatMap(({ id }) => (stepsAfter(workflow, id).has(id) ? [id] : [])));

/**
 * Arrows that are fine on each side and go round in a circle together: mine stay, and the steps
 * whose arrows the two sides see differently are one thing to decide.
 */
export function unwound(merged: Workflow, mine: Workflow, theirs: Workflow) {
  const whole = {
    steps: merged.steps,
    stepIds: new Set<string>(),
    both: [] as readonly Clash[],
  };
  const circle = inCircle(merged);
  if (circle.size === 0 || inCircle(mine).size > 0 || inCircle(theirs).size > 0) return whole;
  const arrows = (side: Workflow) => new Map(side.steps.map(({ id, after }) => [id, after]));
  const [own, other] = [arrows(mine), arrows(theirs)];
  const differ = [...circle].filter((id) => {
    const [a, b] = [own.get(id), other.get(id)];
    return a !== undefined && b !== undefined && !Equal.equals(a, b);
  });
  if (differ.length === 0) return whole;
  const steps = merged.steps.map((step) =>
    differ.includes(step.id) ? { ...step, after: own.get(step.id) ?? step.after } : step,
  );
  const both: readonly Clash[] = [{ of: "arrows", stepIds: differ }];
  return { steps, stepIds: new Set(differ), both };
}
