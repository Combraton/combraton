// Brings two changes of one drawing together, field by field, so that neither undoes the other.
import type { Loop, Step, Workflow } from "@combraton/drawing";
import * as Equal from "effect/Equal";

import { closeGaps, goneFrom, unwound, woven } from "./arrows.ts";
import type { Clash } from "./clash.ts";
import { apart } from "./new-steps.ts";
import { through, usesBlank } from "./step-edits.ts";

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
  // Each side took out another one and none would be left: that is not done without a word.
  if (stay.size === 0 && own!.size > 0 && other!.size > 0) {
    for (const stepId of own!.keys()) {
      stay.add(stepId);
      both.push({ of: "removed", stepId, by: "theirs" });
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
  return woven(ids(spine), ids(other), stay);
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
    return [after ? { ...one.step, after: through(after, gone) } : one.step];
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

const words = ({ name, summary, useWhen }: Workflow) =>
  new Map(Object.entries({ name, summary, useWhen }));

function workflowTogether(
  base: Workflow,
  mine: Workflow,
  other: Workflow,
  sent: readonly Workflow[],
) {
  const theirs = apart(base, mine, other, sent);
  const sides = [base, mine, theirs] as const;
  const head = eachOf(words(base), words(mine), words(theirs), (field) => ({
    of: "drawing",
    field: field === "name" || field === "summary" ? field : "useWhen",
  }));
  const steps = stepsTogether(...sides);
  const loops = loopsTogether(sides, steps.steps, steps.kept);
  const blanks = blanksTogether(sides, steps.steps);
  const merged: Workflow = {
    ...mine,
    ...Object.fromEntries(head.kept),
    steps: steps.steps,
    loops: loops.loops,
    blanks: blanks.blanks,
  };
  const straight = unwound(merged, mine, theirs);
  const workflow = closeGaps({ ...merged, steps: straight.steps }, base, theirs, mine);
  // Arrows that are part of a circle are decided with it, not once more on their own.
  const fields = steps.both.filter(
    (one) => !(one.of === "step" && one.field === "after" && straight.stepIds.has(one.stepId)),
  );
  const both = [...head.both, ...fields, ...straight.both, ...loops.both, ...blanks.both];
  return { workflow, both };
}

/** My loops that went because the other side took out the step that they went back to. */
export function loopsGone(base: Drawing, mine: Drawing, theirs: Drawing, result: Drawing) {
  const has = ({ workflow }: Drawing, stepId: string) =>
    workflow.steps.some(({ id }) => id === stepId);
  return mine.workflow.loops.filter(
    (loop) =>
      !base.workflow.loops.some((one) => Equal.equals(one, loop)) &&
      has(result, loop.from) &&
      !has(theirs, loop.backTo) &&
      !has(result, loop.backTo),
  );
}

/**
 * `base` is what both began with. A field that one side changed takes that side. Where both changed
 * one differently, `drawing` keeps mine and `both` names it. `sent`: saves of mine with no answer.
 */
export function bringTogether(
  base: Drawing,
  mine: Drawing,
  theirs: Drawing,
  sent: readonly Drawing[] = [],
) {
  const oneSide = Equal.equals(mine, base)
    ? theirs
    : Equal.equals(theirs, base) || Equal.equals(theirs, mine)
      ? mine
      : null;
  if (oneSide) return { drawing: oneSide, both: [] as readonly Clash[] };
  const sentFlows = sent.map(({ workflow }) => workflow);
  const merged = workflowTogether(base.workflow, mine.workflow, theirs.workflow, sentFlows);
  const answers = (drawing: Drawing) => new Map(Object.entries(drawing.values));
  const values = eachOf(answers(base), answers(mine), answers(theirs), (blankId) => ({
    of: "answer",
    blankId,
  }));
  return {
    drawing: { workflow: merged.workflow, values: Object.fromEntries(values.kept) },
    both: [...merged.both, ...values.both] as readonly Clash[],
  };
}
