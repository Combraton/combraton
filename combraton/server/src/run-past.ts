// What a run has behind it, read from its events for the details of a step and for the receipt.
import type { AgentId, Step } from "@combraton/drawing";
import type { NoteView } from "@combraton/drawing/views";
import { DrawingRuns, type NumberedRunEvent, type StepEnd } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { fromRunner } from "./errors.ts";
import type { RunRecord } from "./records.ts";

/** The events that the page has seen the result of. A run that is still open gets more later. */
export const eventsOf = Effect.fn("eventsOf")(function* ({ runId, eventsSeen }: RunRecord) {
  const none: readonly NumberedRunEvent[] = [];
  if (eventsSeen === 0) return none;
  const runs = yield* DrawingRuns;
  return yield* runs
    .events(runId)
    .pipe(Stream.take(eventsSeen), Stream.runCollect, Effect.catch(fromRunner));
});

/** The agent of a step, or `null` for a check and a question. */
export const agentOf = (step: Step): AgentId | null =>
  step.kind === "agent" || step.kind === "review" ? step.agent : null;

/** What happened in a run, after how the steps ended that it took over from the first path. */
export const withTaken = (
  { plan }: Pick<RunRecord, "plan">,
  events: readonly NumberedRunEvent[],
): readonly NumberedRunEvent[] => [...(plan.taken?.events ?? []), ...events];

/** One round of an agent's step that came to an end. */
export interface EndedRound {
  readonly step: Step;
  readonly round: number;
  readonly end: StepEnd;
  /** The place of its last event in the run. */
  readonly number: number;
}

/** Every round that an agent ended, in the order they ended. */
export const endedRounds = (
  { plan }: Pick<RunRecord, "plan">,
  events: readonly NumberedRunEvent[],
): readonly EndedRound[] =>
  events.flatMap(({ number, event }) => {
    if (event.type !== "stepEnded") return [];
    const step = plan.workflow.steps.find(({ id }) => id === event.stepId);
    return step ? [{ step, round: event.round, end: event.end, number }] : [];
  });

/** The files that a round left changed. What a step changed that may only read was undone. */
export const changedBy = ({ step, end }: EndedRound): readonly string[] =>
  step.kind === "agent" && step.files === "changes" ? end.changedFiles : [];

/**
 * The notes of a round. What an agent wrote down as the person's words is still the agent's report,
 * and nobody has confirmed it. Until memory keeps them, each is named by its place in the run, so that it
 * has the same id every time it is read.
 */
export const notesOf = (runId: string, { step, round, end }: EndedRound): readonly NoteView[] => {
  const agent = agentOf(step);
  if (agent === null) return [];
  return end.notes.map(({ kind, text, files }, index) => ({
    memoryId: `${runId}/${step.id}/${round}/${index + 1}`,
    kind,
    text,
    by: agent,
    confirmed: false,
    files,
  }));
};
