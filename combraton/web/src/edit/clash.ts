// A place that two sides changed differently, and how one side's answer is taken over for it.
import type { Step, Workflow } from "@combraton/drawing";

import { closeGaps } from "./arrows.ts";
import type { Drawing } from "./bring-together.ts";
import { through } from "./step-edits.ts";

/** What two sides changed, each in its own way. */
export type Clash =
  | { readonly of: "drawing"; readonly field: "name" | "summary" | "useWhen" | "blanks" }
  | { readonly of: "answer"; readonly blankId: string }
  | { readonly of: "step"; readonly stepId: string; readonly field: string }
  | { readonly of: "loop"; readonly stepId: string }
  /** The arrows of these steps go round in a circle when each side's own are taken. */
  | { readonly of: "arrows"; readonly stepIds: readonly string[] }
  /** One side took the step out, the other had worked on it. `by` is the side that took it out. */
  | { readonly of: "removed"; readonly stepId: string; readonly by: "theirs" | "mine" };

// One field of one step, as `from` has it.
function withField(step: Step, from: Step, field: string): Step {
  if (field === "kind") return from;
  const value = new Map<string, unknown>(Object.entries(from)).get(field);
  const next: Step = { ...step };
  if (value === undefined) Reflect.deleteProperty(next, field);
  else Object.assign(next, { [field]: value });
  return next;
}

// The step, its arrows and its loops, as `from` has them: there or not there.
function withStep(into: Workflow, from: Workflow, stepId: string): Workflow {
  const theirs = new Map(from.steps.map((step) => [step.id, step]));
  const step = theirs.get(stepId);
  const waited = new Set(
    [...into.steps, ...from.steps].flatMap(({ id, after }) => (after.includes(stepId) ? [id] : [])),
  );
  const out = new Map([[stepId, into.steps.find(({ id }) => id === stepId)?.after ?? []]]);
  const steps = into.steps.filter(({ id }) => id !== stepId);
  if (step) {
    const before = from.steps.slice(0, from.steps.indexOf(step)).map(({ id }) => id);
    const at = Math.max(-1, ...before.map((id) => steps.findIndex((one) => one.id === id)));
    steps.splice(at + 1, 0, step);
  }
  const arrowed = steps.map((one): Step => {
    if (!waited.has(one.id) || one.id === stepId) return one;
    const after = theirs.get(one.id)?.after ?? (step ? one.after : through(one.after, out));
    return { ...one, after };
  });
  const touches = (loop: Workflow["loops"][number]) =>
    loop.from === stepId || loop.backTo === stepId;
  const loops = [...into.loops.filter((loop) => !touches(loop)), ...from.loops.filter(touches)];
  const known = new Set(into.blanks.map(({ id }) => id));
  const blanks = step
    ? [...into.blanks, ...from.blanks.filter(({ id }) => !known.has(id))]
    : into.blanks;
  return { ...into, steps: arrowed, loops, blanks };
}

function workflowPart(into: Workflow, from: Workflow, clash: Clash): Workflow {
  if (clash.of === "drawing") return { ...into, [clash.field]: from[clash.field] };
  if (clash.of === "removed") return withStep(into, from, clash.stepId);
  if (clash.of === "answer") return into;
  if (clash.of === "arrows") {
    const theirs = new Map(from.steps.map(({ id, after }) => [id, after]));
    const steps = into.steps.map((step) =>
      clash.stepIds.includes(step.id)
        ? { ...step, after: theirs.get(step.id) ?? step.after }
        : step,
    );
    return { ...into, steps };
  }
  if (clash.of === "loop") {
    const here = into.loops.filter((loop) => loop.from !== clash.stepId);
    return {
      ...into,
      loops: [...here, ...from.loops.filter((loop) => loop.from === clash.stepId)],
    };
  }
  const source = from.steps.find(({ id }) => id === clash.stepId);
  if (!source) return into;
  const steps = into.steps.map((step) =>
    step.id === clash.stepId ? withField(step, source, clash.field) : step,
  );
  return { ...into, steps };
}

/** `into`, with what `from` has in the place of a clash. */
export function copyPart(into: Drawing, from: Drawing, clash: Clash): Drawing {
  if (clash.of !== "answer") {
    return { ...into, workflow: workflowPart(into.workflow, from.workflow, clash) };
  }
  const value = from.values[clash.blankId];
  const values = new Map(Object.entries(into.values));
  if (value === undefined) values.delete(clash.blankId);
  else values.set(clash.blankId, value);
  return { ...into, values: Object.fromEntries(values) };
}

/** The person takes the other side's answer: `mine` with it, and no arrow left to a step gone. */
export function takenFrom(mine: Drawing, theirs: Drawing, clash: Clash): Drawing {
  const taken = copyPart(mine, theirs, clash);
  return { ...taken, workflow: closeGaps(taken.workflow, theirs.workflow, mine.workflow) };
}

/**
 * What both sides have now agreed on: the server's drawing, but with what we had before wherever
 * the two still differ, so that those stay open.
 */
export const agreedOn = (base: Drawing, theirs: Drawing, both: readonly Clash[]): Drawing =>
  both.reduce((now, clash) => copyPart(now, base, clash), theirs);
