import { layerNoMemory } from "@combraton/runner";
import { layerFakeStepRunner } from "@combraton/runner/testing";
import { Chats, ReadyAgents } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** What our server needs to let agents draw, for tests in which none is ready. */
export const layerNoAgents = Layer.mergeAll(
  Layer.succeed(ReadyAgents, { list: Effect.succeed([]) }),
  Layer.succeed(Chats, {
    isAtWork: Effect.fn("Chats.isAtWork")(() => Effect.succeed(false)),
    personWrote: Effect.fn("Chats.personWrote")(() => Effect.succeed(false)),
  }),
  layerFakeStepRunner(() => Effect.succeed({})),
  layerNoMemory,
);
