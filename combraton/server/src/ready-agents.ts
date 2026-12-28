import type { AgentId, ModelsOfAgent } from "@combraton/drawing";
import type { WorksWith } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** Who shall do a step of a project, as its drawing says it. */
export interface Asked {
  readonly projectId: string;
  readonly agent: AgentId;
  readonly model?: string | undefined;
  readonly effort?: string | undefined;
}

/** The agents that can work right now: installed, switched on and signed in. The app's server provides it. */
export class ReadyAgents extends Context.Service<
  ReadyAgents,
  {
    /** In the order in which a person sees them. */
    readonly list: Effect.Effect<readonly AgentId[]>;
    /** The models of an agent, the person's own ones first. */
    readonly modelsOf: (agent: AgentId) => Effect.Effect<ModelsOfAgent>;
    /** Whether an agent still has this model in its list. Also when its list is not known yet. */
    readonly offers: (agent: AgentId, model: string) => Effect.Effect<boolean>;
    /** Whether an agent does not have this model, but another one does: somebody mixed them up. */
    readonly isOfAnother: (agent: AgentId, model: string) => Effect.Effect<boolean>;
    /** What an agent would really be started with now. `null` when nobody knows. */
    readonly worksWith: (asked: Asked) => Effect.Effect<WorksWith | null>;
  }
>()("@combraton/server/ready-agents/ReadyAgents") {}
