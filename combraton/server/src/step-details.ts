import type { StepDetails } from "@combraton/drawing/views";
import type { NumberedRunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { endedCommand } from "./ended-command.ts";
import { notFound } from "./errors.ts";
import { leftOutOf, partsIn } from "./given.ts";
import { changedBy, endedRounds, eventsOf } from "./run-past.ts";
import { filesOfRound, namesOnly } from "./step-files.ts";
import { givenTo, notesNow, notesOf } from "./step-notes.ts";
import { whereDone } from "./where-done.ts";

/** The last start of a step in this round, or in any. */
const lastStart = (events: readonly NumberedRunEvent[], stepId: string, round: number | null) =>
  events
    .flatMap(({ event }) =>
      event.type === "stepStarted" &&
      event.stepId === stepId &&
      (round === null || event.round === round)
        ? [event]
        : [],
    )
    .at(-1);

interface Input {
  readonly runId: string;
  readonly stepId: string;
  readonly round: number | null;
}

/** What one round of a step was given, and what came out of it. Without `round`, the latest one. */
export const stepDetails = Effect.fn("stepDetails")(function* (asked: Input) {
  const { runId, stepId } = asked;
  const run = yield* whereDone(asked);
  // Its card has no round here, and there the last one counts.
  const input = run.runId === runId ? asked : { ...asked, round: null };
  const step = run.plan.workflow.steps.find(({ id }) => id === stepId);
  if (step === undefined) return yield* notFound("step");
  const events = yield* eventsOf(run);
  const started = lastStart(events, stepId, input.round);
  if (!started && input.round !== null) return yield* notFound("round of the step");
  const round = started?.round ?? 0;
  const ended = endedRounds(run, events).findLast(
    (one) => one.step.id === stepId && one.round === round,
  );
  const starts = events.flatMap(({ event }) =>
    (event.type === "stepStarted" || event.type === "agentRestarted") &&
    event.stepId === stepId &&
    event.round === round
      ? [event]
      : [],
  );
  // A chat asks for all rounds of its step, and to read the lines of a big project takes long.
  const isNewest = round === (lastStart(events, stepId, null)?.round ?? 0);
  const details: StepDetails = {
    runId,
    stepId,
    round,
    // Older runs did not save what the second agent after a crash was told.
    brief: starts.at(-1)?.brief ?? started?.brief ?? null,
    ...(yield* givenTo(run, { stepId, round })),
    parts: round === 0 ? [] : partsIn(run, events, { step, round }),
    memoryLeftOut: leftOutOf(run, stepId),
    command: endedCommand(events, { stepId, round }),
    changedFiles: isNewest
      ? yield* filesOfRound(run, events, { stepId, round })
      : namesOnly(ended ? changedBy(ended) : []),
    notes: ended ? (yield* notesNow(run, notesOf(run, ended.step, ended.end))).notes : [],
    attempts: starts.length,
  };
  return details;
});
