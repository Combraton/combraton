// The person can change the drawing while a move is at work. Then nothing that the move decided is
// saved any more, and the next move decides anew. The log looks and saves in one go.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { readHistory, type RunHistory } from "./history.ts";
import type { RunEvent } from "./run-events.ts";
import { RunLog } from "./run-log.ts";
import type { RunInput } from "./runs.ts";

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

/**
 * Saves what a move decided, or that a step begins. `false` means that the drawing is not the one
 * that the move looked at any more, or that the run is over.
 */
export const saveDecided = (
  { begin, history }: Pick<Found, "begin" | "history">,
  ...events: readonly RunEvent[]
) =>
  Effect.flatMap(RunLog, (log) =>
    log.decide(begin.runId, (all) =>
      Effect.sync(() => {
        const now = readHistory(begin, all);
        return now.plan === history.plan && !now.over ? events : [];
      }),
    ),
  );
