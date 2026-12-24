import { CallError } from "@combraton/drawing/views";
import type { RunnerError } from "@combraton/runner";
import * as Effect from "effect/Effect";

const nextActions = {
  notNow: "Look at the drawing again: it may have moved on.",
  notFound: "Pick another one on the left.",
  failed: "Try again. If it fails again, start Combraton again.",
} as const;

/** What a call answers as long as nobody has built it. */
export const notBuiltYet = () =>
  new CallError({
    reason: "notBuiltYet",
    message: "This part of Combraton is not built yet.",
    nextAction: "Use a normal chat for now.",
  });

/** Something with this id is not there. `what` is a word for the person, such as "work". */
export const notFound = (what: string) =>
  new CallError({
    reason: "notFound",
    message: `This ${what} is no longer here.`,
    nextAction: nextActions.notFound,
  });

/** It would be possible at another moment. */
export const notNow = (message: string, nextAction: string = nextActions.notNow) =>
  new CallError({ reason: "notNow", message, nextAction });

/** After a crash in the middle of a merge. A second click on Merge finds out what became of it. */
export const mayBeMerged = (path: "first" | "second") =>
  notNow(
    `The ${path} path began to go into your folder, and nobody saw the end of it.`,
    `Press Merge on the ${path} path once more. That clears it up. If that does not help, start a new run.`,
  );

/** The drawing cannot run as it is. */
export const cannotRun = (message: string, nextAction: string) =>
  new CallError({ reason: "cannotRun", message, nextAction });

/** Two at once would undo each other: an agent draws, and a person edits, runs or asks for more. */
export const isBeingDrawn = () =>
  notNow("An agent is drawing this right now.", "Wait until its drawing is there.");

/** What the page sent does not fit. */
export const wrongInput = (message: string, nextAction: string) =>
  new CallError({ reason: "wrongInput", message, nextAction });

/** Turns a refusal of the runner into one of a call. What went wrong underneath goes to the log. */
export const fromRunner = Effect.fnUntraced(function* (error: RunnerError) {
  const { why, message, cause } = error;
  if (why === "notFound" || why === "notNow") {
    return yield* new CallError({ reason: why, message, nextAction: nextActions[why] });
  }
  yield* Effect.logWarning("The runner refused a call", { why, message, cause });
  return yield* new CallError({ reason: "failed", message, nextAction: nextActions.failed });
});

/** Something of ours broke, and the person cannot know what. The cause goes to the log. */
export const broken = (message: string) => (cause: unknown) =>
  Effect.logError(message, { cause }).pipe(
    Effect.andThen(
      Effect.fail(new CallError({ reason: "failed", message, nextAction: nextActions.failed })),
    ),
  );
