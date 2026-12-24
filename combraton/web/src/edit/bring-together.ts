// Brings two changes of one drawing together, field by field, so that neither undoes the other.
import type { Loop, Step, Workflow } from "@combraton/drawing";
import * as Equal from "effect/Equal";

import type { Clash } from "./clash.ts";
import { firstFree, through, usesBlank } from "./step-edits.ts";

/** A drawing with the person's answers in its blanks: what an edit changes. */
export interface Drawing {
  readonly workflow: Workflow;
  readonly values: Readonly<Record<string, string>>;
}

// One field: the side that changed it wins. When both did, differently, mine stays.
function pick<T>(base: T, mine: T, theirs: T) {
  if (Equal.equals(mine, base)) return { value: theirs, both: false };
  const agreed = Equal.equals(theirs, base) || Equal.equals(theirs, mine);
  return { value: mine, both: !agreed };
}

// The same rule for each entry of a list with names. An entry that is not there is a value too.
function eachOf<T>(
  base: ReadonlyMap<string, T>,
  mine: ReadonlyMap<string, T>,
  theirs: ReadonlyMap<string, T>,
  clash: (key: string) => Clash,
) {
  const kept = new Map<string, T>();
  const both: Clash[] = [];
  for (const key of new Set([...theirs.keys(), ...mine.keys(), ...base.keys()])) {
    const one = pick(base.get(key), mine.get(key), theirs.get(key));
    if (one.value !== undefined) kept.set(key, one.value);
    if (one.both) both.push(clash(key));
  }
  return { kept, both };
}

const byId = <T extends { readonly id: string }>(list: readonly T[]) =>
  new Map(list.map((one) => [one.id, one]));

const loopsFrom = ({ loops }: Workflow) =>
  new Map(loops.map(({ from }) => [from, loops.filter((loop) => loop.from === from)]));

// The steps of `base` that one side took out, each with what it waited for.
const goneFrom = (base: Workflow, side: Workflow) => {
  const there = byId(side.steps);
  return new Map(base.steps.flatMap(({ id, after }) => (there.has(id) ? [] : [[id, after]])));
};

// Nobody worked on this step: it is as it was, but for what taking out other steps did to it.
function untouched(base: Workflow, side: Workflow, step: Step): boolean {
  const was = base.steps.find(({ id }) => id === step.id);
  if (!was) return false;
  const gone = goneFrom(base, side);
  const loops = loopsFrom(base)
    .get(step.id)
    ?.filter(({ backTo }) => !gone.has(backTo));
  return (
    Equal.equals({ ...was, after: through(was.after, gone) }, step) &&
    Equal.equals(loops ?? [], loopsFrom(side).get(step.id) ?? [])
  );
}

// Which steps stay, and those that one side took out although the other had worked on them.
function whichStay(base: Workflow, mine: Workflow, theirs: Workflow) {
  const [was, own, other] = [base, mine, theirs].map(({ steps }) => byId(steps));
  const stay = new Set<string>();
  const both: Extract<Clash, { of: "removed" }>[] = [];
  for (const id of new Set([...(was?.keys() ?? []), ...own!.keys(), ...other!.keys()])) {
    const [a, b] = [own?.get(id), other?.get(id)];
    const left = a ?? b;
    if (!left) continue;
    if ((a && b) || !was?.has(id)) stay.add(id);
    else if (!untouched(base, a ? mine : theirs, left)) {
      // Mine stays as it is: with the step, or without it.
      if (a) stay.add(id);
      both.push({ of: "removed", stepId: id, by: a ? "theirs" : "mine" });
    }
  }
  return { stay, both };
}

// One step that both still have. Its fields are those of its kind.
function stepTogether(was: Step | undefined, own: Step, other: Step) {
  if (!was) return { step: own, both: [] };
  const clash = (field: string): Clash => ({ of: "step", stepId: own.id, field });
  if (own.kind !== other.kind) {
    const one = pick(was, own, other);
    return { step: one.value, both: one.both ? [clash("kind")] : [] };
  }
  const fields = (step: Step) => new Map<string, unknown>(Object.entries(step));
  const { kept, both } = eachOf(fields(was), fields(own), fields(other), clash);
  const step: Step = { ...own };
  Object.assign(step, Object.fromEntries(kept));
  for (const key of Object.keys(own)) if (!kept.has(key)) Reflect.deleteProperty(step, key);
  return { step, both };
}

// Theirs is the order, with my new steps after the step they stood after. If only I moved, mine is.
function inOrder(base: Workflow, mine: Workflow, theirs: Workflow, stay: ReadonlySet<string>) {
  const ids = ({ steps }: Workflow) => steps.map(({ id }) => id);
  const moved = (side: Workflow) => {
    const common = new Set(ids(side));
    const was = ids(base).filter((id) => common.has(id));
    return !Equal.equals(
      was,
      ids(side).filter((id) => was.includes(id)),
    );
  };
  const [spine, other] = !moved(theirs) && moved(mine) ? [mine, theirs] : [theirs, mine];
  const order = ids(spine).filter((id) => stay.has(id));
  let previous = -1;
  for (const id of ids(other)) {
    const at = order.indexOf(id);
    if (at >= 0) previous = at;
    else if (stay.has(id)) order.splice((previous += 1), 0, id);
  }
  return order;
}

function stepsTogether(base: Workflow, mine: Workflow, theirs: Workflow) {
  const { stay, both: removed } = whichStay(base, mine, theirs);
  const gone = new Map(base.steps.flatMap((s) => (stay.has(s.id) ? [] : [[s.id, s.after]])));
  const [was, own, other] = [base, mine, theirs].map(({ steps }) =>
    byId(steps.map((step): Step => ({ ...step, after: through(step.after, gone) }))),
  );
  // Around a step that they took out and I keep, the arrows stay as I have them.
  const kept = new Set(removed.flatMap(({ by, stepId }) => (by === "theirs" ? [stepId] : [])));
  const myArrows = new Map(
    mine.steps.flatMap(({ id, after }) =>
      after.some((one) => kept.has(one)) ? [[id, after]] : [],
    ),
  );
  const both: Clash[] = [...removed];
  const steps = inOrder(base, mine, theirs, stay).flatMap((id): Step[] => {
    const [a, b] = [own?.get(id), other?.get(id)];
    if (!a || !b) return [a, b].filter((step) => step !== undefined);
    const one = stepTogether(was?.get(id), a, b);
    both.push(...one.both);
    const after = myArrows.get(id);
    return [after ? { ...one.step, after } : one.step];
  });
  return { steps, both, kept };
}

function loopsTogether(
  [base, mine, theirs]: readonly [Workflow, Workflow, Workflow],
  steps: readonly Step[],
  kept: ReadonlySet<string>,
) {
  const merged = eachOf(loopsFrom(base), loopsFrom(mine), loopsFrom(theirs), (stepId) => ({
    of: "loop",
    stepId,
  }));
  const whole = pick(base.loops, mine.loops, theirs.loops);
  const ids = new Set(steps.map(({ id }) => id));
  const mineStays = ({ from, backTo }: Loop) => kept.has(from) || kept.has(backTo);
  const loops = (whole.both ? [...merged.kept.values()].flat() : whole.value)
    .filter((loop) => !mineStays(loop))
    .concat(mine.loops.filter(mineStays))
    .filter(({ from, backTo }) => ids.has(from) && ids.has(backTo));
  const both = merged.both.filter((one) => one.of === "loop" && ids.has(one.stepId));
  return { loops, both };
}

// A blank that a step of the result names has to be there, whoever took it out.
function blanksTogether(
  [base, mine, theirs]: readonly [Workflow, Workflow, Workflow],
  steps: readonly Step[],
) {
  const merged = eachOf(byId(base.blanks), byId(mine.blanks), byId(theirs.blanks), () => ({
    of: "drawing",
    field: "blanks",
  }));
  for (const blank of [...base.blanks, ...theirs.blanks, ...mine.blanks]) {
    if (merged.kept.has(blank.id)) continue;
    if (steps.some((step) => usesBlank(step, blank.id))) merged.kept.set(blank.id, blank);
  }
  return { blanks: [...merged.kept.values()], both: merged.both.slice(0, 1) };
}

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

// Two different new steps can get the same id, as when two windows add one. Both stay.
function apart(base: Workflow, mine: Workflow, theirs: Workflow): Workflow {
  const was = byId(base.steps);
  const own = byId(mine.steps);
  let result = theirs;
  for (const step of theirs.steps) {
    const twin = own.get(step.id);
    if (was.has(step.id) || !twin || Equal.equals({ ...twin, after: step.after }, step)) continue;
    const taken = byId([...base.steps, ...mine.steps, ...result.steps]);
    result = withId(
      result,
      step.id,
      firstFree(step.kind, (id) => taken.has(id), "_"),
    );
  }
  return result;
}

const words = ({ name, summary, useWhen }: Workflow) =>
  new Map(Object.entries({ name, summary, useWhen }));

function workflowTogether(base: Workflow, mine: Workflow, other: Workflow) {
  const theirs = apart(base, mine, other);
  const sides = [base, mine, theirs] as const;
  const head = eachOf(words(base), words(mine), words(theirs), (field) => ({
    of: "drawing",
    field: field === "name" || field === "summary" ? field : "useWhen",
  }));
  const steps = stepsTogether(...sides);
  const loops = loopsTogether(sides, steps.steps, steps.kept);
  const blanks = blanksTogether(sides, steps.steps);
  const workflow: Workflow = {
    ...mine,
    ...Object.fromEntries(head.kept),
    steps: steps.steps,
    loops: loops.loops,
    blanks: blanks.blanks,
  };
  return { workflow, both: [...head.both, ...steps.both, ...loops.both, ...blanks.both] };
}

/**
 * `base` is what both began with. A field that one side changed takes that side. Where both changed
 * one differently, `drawing` keeps mine and `both` names it.
 */
export function bringTogether(base: Drawing, mine: Drawing, theirs: Drawing) {
  if (Equal.equals(mine, base)) return { drawing: theirs, both: [] as readonly Clash[] };
  if (Equal.equals(theirs, base) || Equal.equals(theirs, mine)) {
    return { drawing: mine, both: [] as readonly Clash[] };
  }
  const workflow = workflowTogether(base.workflow, mine.workflow, theirs.workflow);
  const answers = (drawing: Drawing) => new Map(Object.entries(drawing.values));
  const values = eachOf(answers(base), answers(mine), answers(theirs), (blankId) => ({
    of: "answer",
    blankId,
  }));
  return {
    drawing: { workflow: workflow.workflow, values: Object.fromEntries(values.kept) },
    both: [...workflow.both, ...values.both] as readonly Clash[],
  };
}
