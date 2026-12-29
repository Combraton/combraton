// Puts a change that was made on one drawing onto another one, as far as nothing speaks against it.
// Both ways of a proposal need it: what of it can still be done, and what of it can still be taken back.
import * as Equal from "effect/Equal";

import { blanksIn, blanksOfStep } from "./blanks.ts";
import { notInPart } from "./carry-part.ts";
import { quoted } from "./words.ts";
import type { Blank, Loop, Step, Workflow } from "./workflow.ts";

/** A step that stays as it is now, although the change wanted it otherwise. */
export interface LeftStep {
  readonly stepId: string;
  readonly name: string;
  /** What the change wanted. */
  readonly what: "added" | "changed" | "removed";
  readonly why: string;
}

/** A change, and the drawing of now that it goes onto. */
export interface Carry {
  readonly from: Workflow;
  readonly to: Workflow;
  readonly now: Workflow;
  /** The steps that nobody may change any more. */
  readonly begun: readonly string[];
  /** Whether it puts back what was there. Such a step may come after one that stays as it is. */
  readonly isBack: boolean;
}

/** A step with the loops that begin at it. They are changed together, or not at all. */
interface Part {
  readonly step: Step;
  readonly loops: readonly Loop[];
}
type Parts = ReadonlyMap<string, Part>;

const partsOf = ({ steps, loops }: Workflow): Parts =>
  new Map(
    steps.map((step) => [step.id, { step, loops: loops.filter(({ from }) => from === step.id) }]),
  );

const isSame = (one: unknown, other: unknown) => Equal.equals(one, other);

/** Why each step stays that has begun, or that somebody changed since. */
function staying({ from, to, now, begun }: Carry, wanted: readonly string[]): Map<string, string> {
  const [before, after, present] = [partsOf(from), partsOf(to), partsOf(now)];
  const why = new Map<string, string>();
  for (const id of wanted) {
    const here = present.get(id);
    if (isSame(here, after.get(id))) continue;
    const name = quoted((here ?? after.get(id) ?? before.get(id))?.step.name ?? id);
    if (begun.includes(id)) why.set(id, `${name} has begun already, so it stays as it is.`);
    else if (!isSame(here, before.get(id))) {
      why.set(id, `${name} was changed since, so it stays as it is now.`);
    }
  }
  return why;
}

/** The steps of now, with those of the change that do not stay. */
function resultOf(
  { to, now }: Carry,
  wanted: readonly string[],
  left: ReadonlyMap<string, string>,
) {
  const [after, result] = [partsOf(to), new Map(partsOf(now))];
  for (const id of wanted) {
    if (left.has(id)) continue;
    const part = after.get(id);
    if (part === undefined) result.delete(id);
    else result.set(id, part);
  }
  return result;
}

/** One more step that has to stay, because what it needs is not there. `null` when all fits. */
function oneMore(
  { now, isBack }: Carry,
  parts: Parts,
  wanted: readonly string[],
  left: ReadonlyMap<string, string>,
): readonly [string, string] | null {
  const present = partsOf(now);
  for (const [id, { step, loops }] of parts) {
    const name = quoted(step.name);
    const missing = [...step.after, ...loops.map(({ backTo }) => backTo)].find(
      (other) => !parts.has(other),
    );
    const removed = missing === undefined ? undefined : present.get(missing);
    if (missing !== undefined && removed !== undefined) {
      return [missing, `${quoted(removed.step.name)} stays, because ${name} needs it.`];
    }
    if (left.has(id) || !wanted.includes(id)) continue;
    if (missing !== undefined) return [id, `${name} needs a step that is not there.`];
    // It was drawn to work on what the other step would have been.
    const waits = step.after.length > 0 && step.after.every((other) => left.has(other));
    if (!isBack && !present.has(id) && waits) {
      const others = step.after.map((other) => quoted(parts.get(other)?.step.name ?? other));
      return [id, `${name} only comes after ${others.join(" and ")}, which stays as it is.`];
    }
  }
  return null;
}

const drawnFrom = (parts: Iterable<Part>) => {
  const all = [...parts];
  return { steps: all.map(({ step }) => step), loops: all.flatMap(({ loops }) => loops) };
};

/** What of the change fits, and why each other step stays. With one of these it is only a part. */
function allThatFits(carry: Carry, wanted: readonly string[]) {
  const { to, now } = carry;
  const [after, present] = [partsOf(to), partsOf(now)];
  const why = staying(carry, wanted);
  // Each time one more step stays, so this comes to an end.
  for (;;) {
    const parts = resultOf(carry, wanted, why);
    const result = { ...now, ...drawnFrom(parts.values()) };
    const done = wanted.filter((id) => !why.has(id) && !isSame(present.get(id), after.get(id)));
    const isNewLeft = [...why.keys()].some((id) => after.has(id) && !present.has(id));
    const more =
      oneMore(carry, parts, wanted, why) ??
      (why.size === 0 ? null : notInPart({ now, to, result, done, isNewLeft }));
    if (more === null) return { why, parts };
    why.set(...more);
  }
}

/** The steps in the order of now. Each new one stands behind the step that it follows in the change. */
function inOrder({ to, now }: Carry, parts: Parts): readonly Part[] {
  const order = now.steps.map(({ id }) => id).filter((id) => parts.has(id));
  for (const [place, { id }] of to.steps.entries()) {
    if (order.includes(id) || !parts.has(id)) continue;
    const earlier = to.steps.slice(0, place).findLast((step) => order.includes(step.id));
    order.splice(earlier === undefined ? 0 : order.indexOf(earlier.id) + 1, 0, id);
  }
  return order.flatMap((id) => parts.get(id) ?? []);
}

const blanksWith = ({ from, to, now }: Carry): readonly Blank[] => {
  const find = (blanks: readonly Blank[], id: string) => blanks.find((one) => one.id === id);
  const ids = new Set([...now.blanks, ...to.blanks].map(({ id }) => id));
  return [...ids].flatMap((id) => {
    const here = find(now.blanks, id);
    return (isSame(here, find(from.blanks, id)) ? find(to.blanks, id) : here) ?? [];
  });
};

const textsWith = ({ from, to, now }: Carry) => {
  const pick = (part: "name" | "summary" | "useWhen") =>
    now[part] === from[part] ? to[part] : now[part];
  return { name: pick("name"), summary: pick("summary"), useWhen: pick("useWhen") };
};

/**
 * The drawing of `now` with the change that leads from `from` to `to`. A step that has begun or that
 * was changed since stays, and so does what cannot stand without it. `left` names these with a reason,
 * and what is done then is held to the rules in `carry-part.ts`. The result still has to go through the checker.
 */
export function carryOver(carry: Carry): {
  readonly workflow: Workflow;
  readonly left: readonly LeftStep[];
} {
  const { from, to, now } = carry;
  const [before, after] = [partsOf(from), partsOf(to)];
  const wanted = [...new Set([...before.keys(), ...after.keys()])].filter(
    (id) => !isSame(before.get(id), after.get(id)),
  );
  const { why, parts } = allThatFits(carry, wanted);
  if (why.size === 0 && isSame(from, now)) return { workflow: to, left: [] };
  const left = [...why].map(([stepId, reason]): LeftStep => {
    const [old, next] = [before.get(stepId), after.get(stepId)];
    const what = old === undefined ? "added" : next === undefined ? "removed" : "changed";
    return { stepId, name: (next ?? old)?.step.name ?? stepId, what, why: reason };
  });
  const ordered = inOrder(carry, parts);
  const drawn = { ...now, ...drawnFrom(ordered) };
  const { steps } = drawn;
  // The words over the drawing tell of the whole change, so they only go along with all of it.
  if (left.length === 0) {
    return { workflow: { ...drawn, ...textsWith(carry), blanks: blanksWith(carry) }, left };
  }
  // No question to the person becomes another one, or their answer would stand under it.
  const isNew = ({ id }: Blank) => !now.blanks.some((blank) => blank.id === id);
  const blanks = [...now.blanks, ...to.blanks.filter(isNew)];
  const texts = [drawn.name, drawn.summary, drawn.useWhen].flatMap(blanksIn);
  const used = new Set([...texts, ...steps.flatMap((step) => [...blanksOfStep(step)])]);
  return { workflow: { ...drawn, blanks: blanks.filter(({ id }) => used.has(id)) }, left };
}
