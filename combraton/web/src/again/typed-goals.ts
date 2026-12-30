// The new goals that were typed and not sent: for a copy that is there, in its Plan, and for one that is
// still to be made, in its window. They outlive every look elsewhere, and a run that begins meanwhile.
import type { WorkView } from "@combraton/drawing/views";
import { useEffect, useSyncExternalStore } from "react";

import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { useSavedWork } from "../work/work-without-keys.ts";

/** What the person typed, and the goal that stood there when they began. */
interface TypedGoal {
  readonly goal: string;
  readonly from: string;
  /** The goal that they saved last while they went on typing. */
  readonly sent?: string | undefined;
}

const typedGoals = new KeptUnsaved<TypedGoal>();
const goalsOfNewCopies = new KeptUnsaved<string>();
const openWindows = new Set<string>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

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
  tell();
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
  // A second window can have started it. The field is gone then for good, and nobody could save this or
  // cancel it, so it may not hold back a close of the page either.
  const isTooLate = goal !== undefined && work.runs.length > 0;
  useEffect(() => {
    if (isTooLate) keepTypedGoal(workId, null);
  }, [isTooLate, workId]);
  return goal !== undefined && goal.trim() !== saved.trim() && canChangeGoal(work);
}

/** Opens the window that asks for the goal of a copy of this work, with what was typed there before. */
export function openCopyWindow(workId: string): void {
  openWindows.add(workId);
  tell();
}

/** Closes it, and keeps what was typed. */
export function closeCopyWindow(workId: string): void {
  openWindows.delete(workId);
  tell();
}

/** Keeps the goal that is typed in this window. */
export function keepGoalOfNewCopy(workId: string, goal: string): void {
  goalsOfNewCopies.set(workId, goal, "The goal in “Copy with a new goal”");
  tell();
}

/** Closes the window and forgets what was typed: the copy is there, or the person wants none. */
export function forgetNewCopy(workId: string): void {
  goalsOfNewCopies.delete(workId);
  closeCopyWindow(workId);
}

/** Whether that window is open, and what was typed there, if anything was. */
export function useCopyWindow(workId: string): {
  readonly isOpen: boolean;
  readonly typed: string | undefined;
} {
  const isOpen = () => openWindows.has(workId);
  const typed = () => goalsOfNewCopies.get(workId);
  return {
    isOpen: useSyncExternalStore(subscribe, isOpen, isOpen),
    typed: useSyncExternalStore(subscribe, typed, typed),
  };
}
