// Who is at work in a run now, read from its events.
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import type { NumberedRunEvent } from "./run-events.ts";
import type { StepHandle } from "./slot.ts";

/**
 * The steps that this process works on, by `placeOf`. It is done when the person stopped the step,
 * also at a moment when no agent is at work in it. A check has no chat, so only this stops it.
 */
export type Stops = Map<string, Deferred.Deferred<void>>;

/** Lets only one work of its kind go on at a time. */
export type OneByOne = <A, E, R>(work: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;

/** What the moves of all runs share. */
export interface Shared {
  readonly stops: Stops;
  readonly oneByOne: OneByOne;
}

/** Names a step of a run in `Stops`. */
export const placeOf = (runId: string, stepId: string) => `${runId}/${stepId}`;

/** Lets the person stop a step from its first moment to its last. */
export const stoppable = Effect.fnUntraced(function* <A, E, R>(
  stops: Stops,
  place: string,
  work: (stopped: Deferred.Deferred<void>) => Effect.Effect<A, E, R>,
) {
  const stopped = Deferred.makeUnsafe<void>();
  stops.set(place, stopped);
  return yield* work(stopped).pipe(Effect.ensuring(Effect.sync(() => stops.delete(place))));
});

/** Names the work of one round. The second agent after a crash does new work, so it gets its own. */
export const keyOf = (runId: string, stepId: string, round: number, again: boolean) =>
  `${runId}/${stepId}/${round}${again ? "/again" : ""}`;

/** The agent that is at work in a step now, or `null`. */
export function agentAtWork(
  runId: string,
  stepId: string,
  events: readonly NumberedRunEvent[],
): StepHandle | null {
  let handle: StepHandle | null = null;
  for (const { event } of events) {
    if (!("stepId" in event) || event.stepId !== stepId) continue;
    if (event.type === "stepEnded") handle = null;
    if (event.type !== "stepStarted" && event.type !== "agentRestarted") continue;
    const { chatId, round } = event;
    const key = keyOf(runId, stepId, round, event.type === "agentRestarted");
    handle = chatId === null ? null : { key, chatId };
  }
  return handle;
}

/** The agents of a run without a known end. In a run that is over, one may have missed its stop. */
export const agentsLeftAtWork = (
  runId: string,
  events: readonly NumberedRunEvent[],
): readonly StepHandle[] =>
  stepsAtWork(events)
    .map((stepId) => agentAtWork(runId, stepId, events))
    .filter((agent) => agent !== null);

/** The steps in which an agent or a command is at work now. */
export function stepsAtWork(events: readonly NumberedRunEvent[]): readonly string[] {
  const working = new Set<string>();
  for (const { event } of events) {
    // A question waits for the person and has no files.
    if (event.type === "stepStarted" && event.filesBefore !== null) working.add(event.stepId);
    if (event.type === "stepEnded" || event.type === "checkEnded") working.delete(event.stepId);
  }
  return [...working];
}
