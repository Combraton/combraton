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

/** The connection dropped before the answer, and the server may have done what was asked. */
export const outcomeUnknown = () =>
  new CallError({
    reason: "failed",
    message: "The connection was lost.",
    nextAction: "Look in the list on the left before you try again.",
  });

/** For the address of a server that this browser does not know, or that the person turned off. */
export const noServer = () =>
  new CallError({
    reason: "notFound",
    message: "This browser is not connected to the server of this page.",
    nextAction: "Check the address, or connect the server in the settings.",
  });

/** What a screen shows while the server cannot be reached. */
export const connectionLost = () =>
  new CallError({
    reason: "failed",
    message: "The connection is lost.",
    nextAction: "It connects again by itself. Until then, what you see may be old.",
  });
