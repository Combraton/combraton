// What the commands of a run prove, and which changes came too late for them.
import type { StepView } from "@combraton/drawing/views";
import type { CommandFiles, NumberedRunEvent } from "@combraton/runner";

import type { RunRecord } from "./records.ts";
import { changedBy, endedRounds, withTaken } from "./run-past.ts";
import { type Standing, standingOf } from "./standing.ts";

/** A command that passed the last time it ran. */
export interface PassedCommand {
  /** The places where it began and ended. */
  readonly start: number;
  readonly end: number;
  readonly standing: Standing;
  readonly files: CommandFiles | undefined;
}

/** Places in a run are the numbers of its events. Those from the first path are below 1. */
export interface Proof {
  /** By its step. Those that a second path took over are there too. */
  readonly passed: ReadonlyMap<string, PassedCommand>;
  /** The steps whose command passed here, and on exactly the files that the run has now. */
  readonly counts: ReadonlySet<string>;
  /** Where the last round of a step's command ended that made new files, also when it failed. */
  readonly made: ReadonlyMap<
    string,
    { readonly end: number; readonly added: CommandFiles["added"] }
  >;
  /** Where the last command that passed began, or `null`. What changed later was checked by nothing. */
  readonly last: number | null;
  /** Where the last change of files came before this place, or `null`. */
  readonly changedBefore: (place: number) => number | null;
}

const newFilesIn = (events: readonly NumberedRunEvent[]): Proof["made"] =>
  new Map(
    events.flatMap(({ number, event }) =>
      event.type === "checkEnded" && event.files !== undefined && event.files.added.count > 0
        ? [[event.stepId, { end: number, added: event.files.added }] as const]
        : [],
    ),
  );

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
  const { now } = run.seen;
  const changes = endedRounds(run, all)
    .filter((round) => changedBy(round).length > 0)
    .map(({ number }) => number);
  const passed = new Map<string, PassedCommand>();
  for (const { stepId, state } of steps) {
    // From its start on, because what changed while it was at work may have come too late for it.
    const start = all.findLast(
      ({ event }) => event.type === "stepStarted" && event.stepId === stepId,
    );
    const end = all.findLast(({ event }) => event.type === "checkEnded" && event.stepId === stepId);
    if (state !== "done" || !start || end?.event.type !== "checkEnded") continue;
    if (end.event.exitCode !== 0) continue;
    const { files } = end.event;
    const later = all.filter(({ number }) => number > end.number);
    // Until somebody looks at the files, and for a command that named none, what the agents say they
    // changed is all there is.
    const isOlder =
      (now === null || files === undefined) && changes.some((number) => number > start.number);
    const byNames = standingOf(files, later, now);
    const standing = isOlder && byNames !== "changedFiles" ? "older" : byNames;
    passed.set(stepId, { start: start.number, end: end.number, standing, files });
  }
  const reused = new Set(steps.filter((step) => step.reused).map(({ stepId }) => stepId));
  const counts = [...passed].filter(([id, one]) => one.standing === "counts" && !reused.has(id));
  return {
    passed,
    counts: new Set(counts.map(([stepId]) => stepId)),
    made: newFilesIn(all),
    last: latest([...passed.values()].map(({ start }) => start)),
    changedBefore: (place) => latest(changes.filter((number) => number < place)),
  };
}
