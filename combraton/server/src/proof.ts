// What the commands of a run prove, and which changes came too late for them.
import type { StepView } from "@combraton/drawing/views";
import type { NumberedRunEvent } from "@combraton/runner";

import type { RunRecord } from "./records.ts";
import { changedBy, endedRounds, withTaken } from "./run-past.ts";

/** Places in a run are the numbers of its events. Those from the first path are below 1. */
export interface Proof {
  /** Where each command began that passed last time, by its step. */
  readonly passed: ReadonlyMap<string, number>;
  /** The steps whose command passed here, and on exactly the files that the run has now. */
  readonly counts: ReadonlySet<string>;
  /** Where the last command that passed began, or `null`. What changed later was checked by nothing. */
  readonly last: number | null;
  /** Where the last change of files came before this place, or `null`. */
  readonly changedBefore: (place: number) => number | null;
}

const latest = (places: readonly number[]) => (places.length === 0 ? null : Math.max(...places));

/** Whether one place comes after another. After nothing comes everything. */
export const isAfter = (place: number | null, other: number | null) =>
  place !== null && (other === null || place > other);

/** Reads from the events what is proved. `steps` are the cards as they are after them. */
export function proofOf(
  run: Pick<RunRecord, "plan" | "seen">,
  events: readonly NumberedRunEvent[],
  steps: readonly StepView[],
): Proof {
  const all = withTaken(run, events);
  const { checked, now } = run.seen;
  const changes = endedRounds(run, all)
    .filter((round) => changedBy(round).length > 0)
    .map(({ number }) => number);
  const passed = new Map<string, number>();
  const counts = new Set<string>();
  for (const { stepId, proved, reused } of steps) {
    // From its start on, because what changed while it was at work may have come too late for it.
    const start = all.findLast(
      ({ event }) => event.type === "stepStarted" && event.stepId === stepId,
    );
    const end = all.findLast(({ event }) => event.type === "checkEnded" && event.stepId === stepId);
    const didPass = end?.event.type === "checkEnded" && end.event.exitCode === 0;
    if (!start || !didPass || !(proved || reused)) continue;
    passed.set(stepId, start.number);
    const files = checked[stepId];
    const isOther = now !== null && files !== undefined && files !== now;
    const isOld = isOther || changes.some((number) => number > start.number);
    if (proved && !isOld) counts.add(stepId);
  }
  return {
    passed,
    counts,
    last: latest([...passed.values()]),
    changedBefore: (place) => latest(changes.filter((number) => number < place)),
  };
}
