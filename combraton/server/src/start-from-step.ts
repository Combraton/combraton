import type { CallInput } from "@combraton/drawing/views";
import type * as Effect from "effect/Effect";

import { notNow } from "./errors.ts";

/** Starts a new run from a step of an older one. It is built in the next change. */
export const startFromStep = (
  _input: CallInput<"startFromStep">,
): Effect.Effect<{ readonly runId: string }, ReturnType<typeof notNow>> => notNow("Not built yet.");
