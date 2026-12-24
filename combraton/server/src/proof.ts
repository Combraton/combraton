// What the commands of a run prove, and which changes came too late for them.
import type { StepView } from "@combraton/drawing/views";
import type { NumberedRunEvent } from "@combraton/runner";

import type { RunRecord } from "./records.ts";
import { changedBy, endedRounds } from "./run-past.ts";

/** Places in a run are the numbers of its events. */
export interface Proof {
  /** Where each command began that passed and still counts, by its step. */
  readonly began: ReadonlyMap<string, number>;
  /** Where the last of them began, or 0. What changed after that was checked by nothing. */
  readonly last: number;
  /** Where the last change of files came before this place, or 0. */
  readonly changedBefore: (place: number) => number;
}

/** Reads from the events what is proved. `steps` are the cards as they are after them. */
export function proofOf(
  run: Pick<RunRecord, "plan">,
  events: readonly NumberedRunEvent[],
  steps: Iterable<StepView>,
): Proof {
  const began = new Map<string, number>();
  for (const { stepId, proved } of steps) {
    // From its start on, because what changed while it was at work may have come too late for it.
    const start = events.findLast(
      ({ event }) => event.type === "stepStarted" && event.stepId === stepId,
    );
    if (proved && start) began.set(stepId, start.number);
  }
  const changes = endedRounds(run, events)
    .filter((round) => changedBy(round).length > 0)
    .map(({ number }) => number);
  return {
    began,
    last: Math.max(0, ...began.values()),
    changedBefore: (place) => Math.max(0, ...changes.filter((number) => number < place)),
  };
}
