// Who is at work in a run now, read from its events.
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";

import { type OneByOne, oneByOne } from "./one-by-one.ts";
import type { NumberedRunEvent } from "./run-events.ts";
import type { StepEnd, StepHandle } from "./slot.ts";

/** What stopped a step: a person, or the end of its run. A schedule can end a run too. */
export type StoppedBy = "person" | "endOfRun";

/**
 * The steps that this process works on, by `placeOf`. It is done when the step was stopped, also at
 * a moment when no agent is at work in it. A check has no chat, so only this stops it.
 */
export type Stops = Map<string, Deferred.Deferred<StoppedBy>>;

/** What the moves of all runs and the answers of the person share. */
export interface Shared {
  readonly stops: Stops;
  /** The agents that this process waits for, by `placeOf`. They can be stopped without the log. */
  readonly agents: Map<string, StepHandle>;
  /**
   * By run: one answer of the person after the other, until each has reached its agent and is saved.
   * An agent that asks for a command waits for it too, because that answer may allow it.
   */
  readonly answers: OneByOne;
  /**
   * By run: what the person decided is read and used in one go. Nobody may hold it while an answer
   * is on its way, so that an agent that hangs keeps the person from nothing else.
   */
  readonly decisions: OneByOne;
  /** Here a yes by the app itself goes on its way, so that nothing waits for it. */
  readonly background: Scope.Scope;
  /** When this start of the app began. What is older happened before the app was closed. */
  readonly openedAt: DateTime.Utc;
}

/** Nothing is at work and nothing is decided yet. */
export const makeShared = Effect.gen(function* () {
  const shared: Shared = {
    stops: new Map(),
    agents: new Map(),
    answers: oneByOne(),
    decisions: oneByOne(),
    background: yield* Effect.scope,
    openedAt: yield* DateTime.now,
  };
  return shared;
});

/** Names a step of a run in `Stops`. */
export const placeOf = (runId: string, stepId: string) => `${runId}/${stepId}`;

/** Lets the person stop a step from its first moment to its last. */
export const stoppable = Effect.fnUntraced(function* <A, E, R>(
  stops: Stops,
  place: string,
  work: (stopped: Deferred.Deferred<StoppedBy>) => Effect.Effect<A, E, R>,
) {
  const stopped = Deferred.makeUnsafe<StoppedBy>();
  stops.set(place, stopped);
  return yield* work(stopped).pipe(Effect.ensuring(Effect.sync(() => stops.delete(place))));
});

/** The end of an agent, with the truth about who stopped it: its runner knows only that it was. */
export const withWhoStopped = Effect.fnUntraced(function* (
  end: StepEnd,
  stopped: Deferred.Deferred<StoppedBy>,
): Effect.fn.Return<StepEnd> {
  if (end.outcome !== "stopped" || !(yield* Deferred.isDone(stopped))) return end;
  if ((yield* Deferred.await(stopped)) === "person") return end;
  const reason = "This step was stopped, because the run was ended.";
  return { ...end, why: "runEnded", reason };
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
