// What a test of the server gives to the two memory tools when it is not about memory.
import { layerEmpty } from "@combraton/memory";
import { type ChatPlace, ChatSteps } from "@combraton/server";
import { constant } from "effect/Function";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

const inNoStep: ChatPlace = { step: null, otherPaths: [], settledRuns: [] };

/** A memory that knows nothing and keeps nothing, and chats that belong to no step. */
export const layerEmptyMemory = Layer.merge(
  layerEmpty,
  Layer.succeed(ChatSteps, { placeOf: constant(Effect.succeed(inNoStep)) }),
);
