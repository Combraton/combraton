// One walk over everything in a drawing, field by field, as the merge goes over it.
import type { Workflow } from "@combraton/drawing";
import * as Equal from "effect/Equal";

import { woven } from "./arrows.ts";
import type { Drawing } from "./bring-together.ts";

// What one field is, made of what it is here and in the other drawings.
type Rule = (own: unknown, ...others: unknown[]) => unknown;

function fields<T extends object>(own: T, others: readonly (object | undefined)[], rule: Rule): T {
  const sides = [own, ...others].map((one) => new Map<string, unknown>(Object.entries(one ?? {})));
  const next = { ...own };
  for (const key of new Set(sides.flatMap((side) => [...side.keys()]))) {
    const [mine, ...rest] = sides.map((side) => side.get(key));
    const value = rule(mine, ...rest);
    if (value === undefined) Reflect.deleteProperty(next, key);
    else Object.assign(next, { [key]: value });
  }
  return next;
}

// A list whose entries have names. Whether one is there is a field too, and then its own fields.
function entries<T extends { readonly id: string }>(
  lists: readonly (readonly T[])[],
  rule: Rule,
): T[] {
  const sides = lists.map((list) => new Map(list.map((one) => [one.id, one])));
  return [...new Set(sides.flatMap((side) => [...side.keys()]))].flatMap((id) => {
    const [mine, ...rest] = sides.map((side) => side.get(id));
    const there = rule(mine !== undefined, ...rest.map((one) => one !== undefined));
    // One that is not here yet starts as the last list has it.
    const start = mine ?? rest.findLast((one) => one !== undefined);
    return there === true && start ? [fields(start, rest, rule)] : [];
  });
}

// The loops of each step are one field.
function loopsOf(flows: readonly Workflow[], rule: Rule) {
  const froms = new Set(flows.flatMap(({ loops }) => loops.map(({ from }) => from)));
  return [...froms].flatMap((from) => {
    const lists = flows.map(({ loops }) => loops.filter((loop) => loop.from === from));
    const [mine = [], ...rest] = lists;
    const chosen = rule(mine, ...rest);
    return lists.find((list) => list === chosen) ?? mine;
  });
}

// The steps, in an order that is a field too.
function stepsOf(flows: readonly Workflow[], rule: Rule) {
  const steps = new Map(
    entries(
      flows.map((flow) => flow.steps),
      rule,
    ).map((step) => [step.id, step]),
  );
  const orders = flows.map((flow) => flow.steps.map(({ id }) => id));
  const [mine = [], ...rest] = orders;
  const chosen = rule(mine, ...rest);
  const spine = orders.find((order) => order === chosen) ?? mine;
  return woven(spine, [...steps.keys()], new Set(steps.keys())).flatMap(
    (id) => steps.get(id) ?? [],
  );
}

// `into`, with everything in it made of what it and the others have there.
function walked(into: Drawing, others: readonly Drawing[], rule: Rule): Drawing {
  const flows = [into, ...others].map(({ workflow }) => workflow);
  const head = fields(into.workflow, flows.slice(1), rule);
  const workflow: Workflow = {
    ...head,
    steps: stepsOf(flows, rule),
    loops: loopsOf(flows, rule),
    blanks: entries(
      flows.map((flow) => flow.blanks),
      rule,
    ),
  };
  const values = fields(
    into.values,
    others.map((other) => other.values),
    rule,
  );
  return { workflow, values };
}

// In place of a text that is being typed: it is equal to nothing that anyone writes.
const beingTyped = "\u0000";

/** `after`, with the text that the last letter changed made into one that nobody has. */
export const blurred = (before: Drawing, after: Drawing) =>
  walked(after, [before], (is, was) => (typeof is === "string" && is !== was ? beingTyped : is));

/**
 * `base`, with everything that theirs has the way we sent it and got no answer to: that arrived, so
 * it is agreed on.
 */
export const heard = (base: Drawing, theirs: Drawing, sent: readonly Drawing[]) =>
  sent.reduce(
    (agreed, one) =>
      walked(agreed, [theirs, one], (own, there, mine) =>
        Equal.equals(there, mine) ? there : own,
      ),
    base,
  );
