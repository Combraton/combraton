import type { AgentId } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ReadyAgents } from "../src/index.ts";

/** Says which agents are ready, and offers every model but the one that is gone. */
export const layerReadyOf = (agents: {
  readonly ready: readonly AgentId[];
  readonly goneModel?: string;
}) =>
  Layer.succeed(ReadyAgents, {
    list: Effect.sync(() => agents.ready),
    offers: Effect.fn("ReadyAgents.offers")((_agent, model) =>
      Effect.sync(() => model !== agents.goneModel),
    ),
  });
