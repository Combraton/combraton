// The person can change the drawing while a move is at work. Then nothing that the move decided is
// saved any more, and the next move decides anew. The log looks and saves in one go, and it takes
// nothing after an end.
import type * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { appClosedSaid } from "./app-closed.ts";
import { readHistory, type RunHistory } from "./history.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import { RunLog } from "./run-log.ts";
import type { RunInput } from "./runs.ts";
import { hasBegun } from "./plan.ts";

/** A run as one move found it. */
export interface Found {
  /** As the run was started. Its events are read from this drawing on. */
  readonly begin: RunInput;
  /** With the drawing that held when the move looked. */
  readonly input: RunInput;
  readonly history: RunHistory;
}

/** The drawing changed or the run ended right before a step began, so nothing of it started. */
export class NotAnyMore extends Schema.TaggedError<NotAnyMore>()("NotAnyMore", {}) {}

/** Saves what happened, whatever the drawing says by now. `false` means that the run is over. */
export const save = (runId: string, ...events: readonly RunEvent[]) =>
  Effect.flatMap(RunLog, (log) => log.append(runId, events));

const saveIf = (
  { begin }: Pick<Found, "begin">,
  isRight: (now: RunHistory) => boolean,
  eventsAfter: (all: readonly NumberedRunEvent[]) => readonly RunEvent[],
) =>
  Effect.flatMap(RunLog, (log) =>
    log.decide(begin.runId, (all) =>
      Effect.sync(() => (isRight(readHistory(begin, all)) ? eventsAfter(all) : [])),
    ),
  );

/**
 * Saves what a move decided, or that a step begins. `false` means that the drawing is not the one
 * that the move looked at any more, or that the run is over.
 */
export const saveDecided = (
  found: Pick<Found, "begin" | "history">,
  ...events: readonly RunEvent[]
) =>
  saveIf(
    found,
    ({ plan }) => plan === found.history.plan,
    () => events,
  );

/**
 * Saves that a step failed, so that the run stands still there. When it has begun, this holds for
 * every drawing: without it the next move would do the step once more, and nobody would know why.
 * One that has not begun may be gone by now, so the next move looks anew. `openedAt` is when this start
 * of the app began: its agent may have been at work before that.
 */
export const saveFailed = (
  found: Pick<Found, "begin" | "history">,
  paused: Extract<RunEvent, { readonly type: "paused" }> & { readonly stepId: string },
  openedAt: DateTime.Utc,
) =>
  saveIf(
    found,
    (now) => now.plan === found.history.plan || hasBegun(now, paused.stepId),
    (all) => [{ ...paused, ...appClosedSaid(all, paused.stepId, { openedAt }) }],
  );
