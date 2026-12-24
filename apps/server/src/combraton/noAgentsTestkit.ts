import { layerNoMemory } from "@combraton/runner";
import { layerFakeStepRunner } from "@combraton/runner/testing";
import { ReadyAgents } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** What our server needs to let agents draw, for tests in which none is ready. */
export const layerNoAgents = Layer.mergeAll(
  Layer.succeed(ReadyAgents, { list: Effect.succeed([]) }),
  layerFakeStepRunner(() => Effect.succeed({})),
  layerNoMemory,
);
