import type { AgentId } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ReadyAgents } from "../src/index.ts";

const efforts = ["low", "high"].map((effort) => ({ effort, name: effort }));

/** Says which agents are ready, and offers every model but the one that is gone. One belongs to Codex. */
export const layerReadyOf = (agents: {
  readonly ready: readonly AgentId[];
  readonly goneModel?: string;
  readonly mixedUpModel?: string;
}) =>
  Layer.succeed(ReadyAgents, {
    list: Effect.sync(() => agents.ready),
    modelsOf: Effect.fn("ReadyAgents.modelsOf")((agent) =>
      Effect.succeed({
        models: [
          { model: agent === "claude" ? "claude-haiku-5-5" : "gpt-6-luna", name: null, efforts },
          { model: "without-known-levels", name: null },
        ],
        isWhole: true,
      }),
    ),
    offers: Effect.fn("ReadyAgents.offers")((_agent, model) =>
      Effect.sync(() => model !== agents.goneModel),
    ),
    isOfAnother: Effect.fn("ReadyAgents.isOfAnother")((agent, model) =>
      Effect.sync(() => agent !== "codex" && model === agents.mixedUpModel),
    ),
  });
