// The new goals of copies that were typed in the Plan and not saved. What acts on the goal of such a work
// waits for them, because the server still has the old one.
import type { WorkView } from "@combraton/drawing/views";
import { useSyncExternalStore } from "react";

import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { useSavedWork } from "../work/work-without-keys.ts";

/** What the person typed, and the goal that stood there when they began. */
interface TypedGoal {
  readonly goal: string;
  readonly from: string;
}

const typedGoals = new KeptUnsaved<TypedGoal>();
const listeners = new Set<() => void>();

const subscribe = (onChange: () => void) => {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
};

/** What was typed for this work and not saved, if anything was. */
export const typedGoalOf = (workId: string): TypedGoal | undefined => typedGoals.get(workId);

/** Keeps what was typed for this work, also while the person looks elsewhere. `null` forgets it. */
export function keepTypedGoal(workId: string, typed: TypedGoal | null): void {
  if (typed === null) typedGoals.delete(workId);
  else typedGoals.set(workId, typed, "The goal in the Plan");
  for (const listener of listeners) listener();
}

/** Whether this work was copied from other work. */
export const isCopy = ({ origin }: WorkView): boolean =>
  origin.kind === "person" && origin.copyOf !== undefined;

/** Whether the goal can be another one and the steps stay: in a copy, until its first run. */
export const canChangeGoal = (work: WorkView): boolean =>
  isCopy(work) && work.state === "draft" && work.runs.length === 0;

/** Whether another goal than the one the server has is typed for this work. */
export function useHasNewGoal(work: WorkView): boolean {
  const { workId, goal: saved } = useSavedWork(work);
  const read = () => typedGoals.get(workId)?.goal;
  const goal = useSyncExternalStore(subscribe, read, read);
  return goal !== undefined && goal.trim() !== saved.trim() && canChangeGoal(work);
}
