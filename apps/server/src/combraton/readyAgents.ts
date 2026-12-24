import { ReadyAgents } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { readyAgents } from "./agents.ts";

/** Tells our server which agents of the app can work now. */
export const layerReadyAgents = Layer.effect(
  ReadyAgents,
  Effect.gen(function* () {
    const registry = yield* ProviderRegistry.ProviderRegistry;
    return ReadyAgents.of({
      list: Effect.provideService(readyAgents, ProviderRegistry.ProviderRegistry, registry),
    });
  }),
);
