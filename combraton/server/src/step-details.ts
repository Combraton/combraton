import type { FileChange, StepDetails } from "@combraton/drawing/views";
import type { NumberedRunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { notFound } from "./errors.ts";
import { leftOutOf, partsIn } from "./given.ts";
import { changesOf } from "./look.ts";
import { sourceIdOf } from "./new-run.ts";
import type { RunRecord } from "./records.ts";
import { changedBy, endedRounds, eventsOf } from "./run-past.ts";
import { givenTo, notesNow, notesOf } from "./step-notes.ts";
import { Store } from "./store.ts";

const namesOnly = (names: readonly string[]): readonly FileChange[] =>
  names.map((path) => ({ path, how: "changed", patch: null }));

/** The differences of these files from the start of the run. A lost folder still leaves the names. */
const differencesOf = Effect.fnUntraced(function* (run: RunRecord, names: readonly string[]) {
  if (run.folder === null || names.length === 0) return [];
  const all = yield* changesOf(run, run.folder).pipe(
    Effect.map(({ files }) => files),
    // The reason is in the log already.
    Effect.orElseSucceed((): readonly FileChange[] => []),
  );
  return namesOnly(names).map((name) => all.find(({ path }) => path === name.path) ?? name);
});

/** The last thing of this kind that happened in one round of a step. */
const lastOf = <Type extends "stepStarted" | "checkEnded">(
  events: readonly NumberedRunEvent[],
  type: Type,
  stepId: string,
  round: number | null,
) =>
  events
    .map(({ event }) => event)
    .findLast(
      (event): event is Extract<typeof event, { readonly type: Type }> =>
        event.type === type &&
        "round" in event &&
        event.stepId === stepId &&
        (round === null || event.round === round),
    );

interface Input {
  readonly runId: string;
  readonly stepId: string;
  readonly round: number | null;
}

/** The run in which a step was done. Another run can have taken it over, and the next one from there. */
const whereDone = Effect.fnUntraced(function* ({ runId, stepId }: Input) {
  const store = yield* Store;
  let run = yield* store.run(runId);
  for (;;) {
    const sourceId = sourceIdOf(run);
    const isTaken = run.plan.reused.some((step) => step.stepId === stepId);
    if (!isTaken || sourceId === null) return run;
    // A loop may have sent the work back to it here since.
    const isDoneHere = (yield* eventsOf(run)).some(
      ({ event }) => event.type === "stepStarted" && event.stepId === stepId,
    );
    if (isDoneHere) return run;
    run = yield* store.run(sourceId);
  }
});

/** What one round of a step was given, and what came out of it. Without `round`, the latest one. */
export const stepDetails = Effect.fn("stepDetails")(function* (asked: Input) {
  const { runId, stepId } = asked;
  const run = yield* whereDone(asked);
  // Its card has no round here, and there the last one counts.
  const input = run.runId === runId ? asked : { ...asked, round: null };
  const step = run.plan.workflow.steps.find(({ id }) => id === stepId);
  if (step === undefined) return yield* notFound("step");
  const events = yield* eventsOf(run);
  const started = lastOf(events, "stepStarted", stepId, input.round);
  if (!started && input.round !== null) return yield* notFound("round of the step");
  const round = started?.round ?? 0;
  const ended = endedRounds(run, events).findLast(
    (one) => one.step.id === stepId && one.round === round,
  );
  const check = lastOf(events, "checkEnded", stepId, round);
  const starts = events.flatMap(({ event }) =>
    (event.type === "stepStarted" || event.type === "agentRestarted") &&
    event.stepId === stepId &&
    event.round === round
      ? [event]
      : [],
  );
  const names = ended ? changedBy(ended) : [];
  // The files are read as they are now, which only the newest round shows. A chat asks for all.
  const isNewest = round === (lastOf(events, "stepStarted", stepId, null)?.round ?? 0);
  const details: StepDetails = {
    runId,
    stepId,
    round,
    // Older runs did not save what the second agent after a crash was told.
    brief: starts.at(-1)?.brief ?? started?.brief ?? null,
    ...(yield* givenTo(run, { stepId, round })),
    parts: round === 0 ? [] : partsIn(run, events, { step, round }),
    memoryLeftOut: leftOutOf(run, stepId),
    command: check
      ? { command: check.command, exitCode: check.exitCode, output: check.output }
      : null,
    changedFiles: isNewest ? yield* differencesOf(run, names) : namesOnly(names),
    notes: ended ? (yield* notesNow(run, notesOf(run, ended.step, ended.end))).notes : [],
    attempts: starts.length,
  };
  return details;
});
