import { ReadyAgents } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { isModelOfAnother, modelsOf, offersModel, readyAgents } from "./agents.ts";

/** Tells our server which agents of the app can work now. */
export const layerReadyAgents = Layer.effect(
  ReadyAgents,
  Effect.gen(function* () {
    const registry = yield* ProviderRegistry.ProviderRegistry;
    const here = Effect.provideService(ProviderRegistry.ProviderRegistry, registry);
    return ReadyAgents.of({
      list: here(readyAgents),
      modelsOf: Effect.fn("ReadyAgents.modelsOf")((agent) => here(modelsOf(agent))),
      offers: Effect.fn("ReadyAgents.offers")((agent, model) => here(offersModel(agent, model))),
      isOfAnother: Effect.fn("ReadyAgents.isOfAnother")((agent, model) =>
        here(isModelOfAnother(agent, model)),
      ),
    });
  }),
);
