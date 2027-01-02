import { ReadyAgents } from "@combraton/server";
import { ProjectId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import { isModelOfAnother, modelsOf, offersModel, readyAgents } from "./agents.ts";
import { wouldWorkWith } from "./stepAgents.ts";

/** Tells our server which agents of the app can work now. */
export const layerReadyAgents = Layer.effect(
  ReadyAgents,
  Effect.gen(function* () {
    const context = yield* Effect.context<
      | ProjectService.ProjectService
      | ProviderRegistry.ProviderRegistry
      | ServerSettings.ServerSettingsService
    >();
    const here = Effect.provideContext(context);
    return ReadyAgents.of({
      list: here(readyAgents),
      modelsOf: Effect.fn("ReadyAgents.modelsOf")((agent) => here(modelsOf(agent))),
      offers: Effect.fn("ReadyAgents.offers")((agent, model) => here(offersModel(agent, model))),
      isOfAnother: Effect.fn("ReadyAgents.isOfAnother")((agent, model) =>
        here(isModelOfAnother(agent, model)),
      ),
      worksWith: Effect.fn("ReadyAgents.worksWith")((asked) =>
        wouldWorkWith({ ...asked, projectId: ProjectId.make(asked.projectId) }).pipe(
          // It is for a hint, and a drawing shows without one.
          Effect.catch((error) =>
            Effect.logWarning("What a step would work with is not known", error).pipe(
              Effect.as(null),
            ),
          ),
          here,
        ),
      ),
    });
  }),
);
