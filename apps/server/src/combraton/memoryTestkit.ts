// What a test of the server gives to the two memory tools when it is not about memory.
import { layerEmpty } from "@combraton/memory";
import { type ChatPlace, ChatSteps } from "@combraton/server";
import { constant } from "effect/Function";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { layerHolding } from "./emptyProjectTestkit.ts";

const inNoStep: ChatPlace = {
  step: null,
  otherPaths: [],
  unsureSteps: [],
  settledRuns: [],
  wordsNow: () => Effect.succeed(new Map()),
};

/** A memory that knows nothing and keeps nothing, chats that belong to no step, and empty projects. */
export const layerEmptyMemory = Layer.mergeAll(
  layerEmpty,
  Layer.succeed(ChatSteps, { placeOf: constant(Effect.succeed(inNoStep)) }),
  layerHolding(false),
);
