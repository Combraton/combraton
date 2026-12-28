import type { CallInput, StartPlaces } from "@combraton/drawing/views";
import type * as Effect from "effect/Effect";

import { notNow } from "./errors.ts";

/** From which steps of a run a new one can start. It is built in the next change. */
export const startPlaces = (
  _input: CallInput<"startPlaces">,
): Effect.Effect<StartPlaces, ReturnType<typeof notNow>> => notNow("Not built yet.");
