import { CallError } from "@combraton/drawing/views";
import * as Schema from "effect/Schema";

const isCallError = Schema.is(CallError);

/** A `CallError` for anything that went wrong, so that a screen shows only one kind. */
export function asCallError(error: unknown): CallError {
  if (isCallError(error)) return error;
  return new CallError({
    reason: "failed",
    message: "Something went wrong.",
    nextAction: "Try again.",
  });
}

/** What a screen shows while the server cannot be reached. */
export const connectionLost = () =>
  new CallError({
    reason: "failed",
    message: "The connection is lost.",
    nextAction: "It connects again by itself. Until then, what you see may be old.",
  });
