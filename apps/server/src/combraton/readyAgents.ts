import { AgentId } from "@combraton/drawing";
import { ReadyAgents } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { checkReady } from "./stepAgents.ts";

/** Tells our server which agents of the app can work now. */
export const layerReadyAgents = Layer.effect(
  ReadyAgents,
  Effect.gen(function* () {
    const registry = yield* ProviderRegistry.ProviderRegistry;
    return ReadyAgents.of({
      // Beside each other, because looking for one that is not there can take a while.
      list: Effect.filter(
        AgentId.literals,
        (agent) =>
          checkReady(agent).pipe(
            Effect.as(true),
            Effect.orElseSucceed(() => false),
          ),
        { concurrency: "unbounded" },
      ).pipe(Effect.provideService(ProviderRegistry.ProviderRegistry, registry)),
    });
  }),
);
