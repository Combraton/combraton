import type { AgentId } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ReadyAgents } from "../src/index.ts";

const efforts = ["low", "high"].map((effort) => ({ effort, name: effort }));

/** Which agents a test has. It can change them at any time. */
export interface FakeReady {
  ready: readonly AgentId[];
  /** It was in the list of its agent, and is not any more. */
  goneModel?: string;
  /** It belongs to Codex. */
  mixedUpModel?: string;
  /** One more, whose levels nobody knows. So its agent gets none. */
  vagueModel?: string;
}

const usualOf = (agent: AgentId) => (agent === "claude" ? "claude-haiku-5-5" : "gpt-6-luna");

/** Says which agents are ready, and offers every model but the one that is gone. */
export const layerReadyOf = (agents: FakeReady) =>
  Layer.succeed(ReadyAgents, {
    list: Effect.sync(() => agents.ready),
    modelsOf: Effect.fn("ReadyAgents.modelsOf")((agent) =>
      Effect.succeed({
        models: [
          { model: usualOf(agent), name: null, efforts },
          ...(agents.vagueModel === undefined ? [] : [{ model: agents.vagueModel, name: null }]),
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
    worksWith: Effect.fn("ReadyAgents.worksWith")(({ agent, model = usualOf(agent), effort }) =>
      Effect.sync(() => {
        if (model === "chosen-by-itself") return {};
        const isLeftOut =
          model === usualOf(agent)
            ? !efforts.some((level) => level.effort === effort)
            : model === agents.vagueModel;
        return { model, ...(effort === undefined || isLeftOut ? {} : { effort }) };
      }),
    ),
  });
