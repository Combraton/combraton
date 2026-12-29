// What a part of a change may not do. It is offered because the rest cannot be done, so it must never be
// worse than the drawing of now, nor than the whole change. Nobody can tell which new step was to take
// the place of an old one. So a part takes nothing away, and nothing in it starts or ends unlooked at.
import * as Equal from "effect/Equal";

import { stepsBefore, type StepsBefore } from "./order.ts";
import { quoted } from "./words.ts";
import type { Loop, Step, Workflow } from "./workflow.ts";

/** Whether a step looks at the work of others, or lets the person decide about it. */
const isGuard = ({ kind }: Step) => kind !== "agent";

const waysBack = ({ loops }: Workflow, id: string) => loops.filter(({ from }) => from === id);

const keeps = (all: readonly Loop[], { backTo, max }: Loop) =>
  all.some((loop) => loop.backTo === backTo && loop.max >= max);

/** Whether a step would take something away, for which something that is left out may have been drawn. */
function takesAway(step: Step, now: Workflow, to: Workflow, isNewLeft: boolean): boolean {
  const next = to.steps.find(({ id }) => id === step.id);
  if (next === undefined || next.kind !== step.kind) return true;
  const ways = waysBack(to, step.id);
  if (!waysBack(now, step.id).every((loop) => keeps(ways, loop))) return true;
  // It may do less from now on, because a new step was to do the rest.
  return isNewLeft && isGuard(step) && !Equal.equals(step, next);
}

const hasAll = (all: StepsBefore, id: string, wanted: StepsBefore) =>
  [...(wanted.get(id) ?? [])].every((earlier) => all.get(id)?.has(earlier));

/** A change with some of its steps left out, and the drawing that comes out of it. */
interface PartOfChange {
  readonly now: Workflow;
  readonly to: Workflow;
  readonly result: Workflow;
  /** The steps that the change makes different, and that are not left out until now. */
  readonly done: readonly string[];
  /** Whether one of those that are left out is a new step. */
  readonly isNewLeft: boolean;
}

/** One more step that a part must leave as it is, with the reason. `null` when the part is good. */
export function notInPart({
  now,
  to,
  result,
  done,
  isNewLeft,
}: PartOfChange): readonly [string, string] | null {
  const [before, wanted, got] = [stepsBefore(now), stepsBefore(to), stepsBefore(result)];
  for (const id of done) {
    const here = now.steps.find((step) => step.id === id);
    const name = quoted((here ?? to.steps.find((step) => step.id === id))?.name ?? id);
    if (here !== undefined && takesAway(here, now, to, isNewLeft)) {
      const why = "because what takes its place may be left out";
      return [id, `${name} stays as it is, ${why}.`];
    }
    const stays = here === undefined ? "is left out" : "stays as it is";
    if (!hasAll(got, id, before) || !hasAll(got, id, wanted)) {
      return [id, `${name} ${stays}, because it would start too early without the rest.`];
    }
    const missing = to.steps.find(
      (guard) => isGuard(guard) && wanted.get(guard.id)?.has(id) && !got.get(guard.id)?.has(id),
    );
    if (missing !== undefined) {
      return [id, `${name} ${stays}, because ${quoted(missing.name)} would not come after it.`];
    }
  }
  return null;
}
